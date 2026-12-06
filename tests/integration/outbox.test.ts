import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { deliverEmail, queueCoordinatorEmail, queueEmail, sweepOutbox, withCapturedEmails } from "@/lib/emails";
import * as T from "@/lib/email-templates";
import { makeVolunteer, resetDb } from "./helpers";

const draft = (firstName: string) => T.coverConfirmed({ firstName, shiftName: "Warehouse sorting (AM)", dateISO: "2026-10-07", start: "09:00", end: "12:00", shiftId: "s1" });

describe("the outbox", () => {
  beforeEach(resetDb);
  afterEach(() => vi.restoreAllMocks());

  it("records a message, then delivers it once", async () => {
    const send = vi.spyOn(mailer, "sendEmail").mockResolvedValue("re_123");
    const v = await makeVolunteer({ firstName: "Tony" });
    const row = await queueEmail(v, draft("Tony"));
    // Outside a request, delivery runs straight away instead of after().
    await vi.waitFor(async () => expect((await db.email.findUniqueOrThrow({ where: { id: row!.id } })).status).toBe("SENT"));
    const sent = await db.email.findUniqueOrThrow({ where: { id: row!.id } });
    expect(sent).toMatchObject({ providerId: "re_123", attempts: 1, toEmail: v.email });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ idempotencyKey: `email-${row!.id}`, audience: "volunteer" });
    // A second delivery attempt is a no-op.
    expect(await deliverEmail(row!.id)).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  const gap = (shiftName: string) => T.gapAlert({ shiftName, dateISO: "2026-10-07", start: "09:00", end: "12:00", cause: "Brian away", shiftId: "s1" });

  it("sends coordinator alerts to the shared address while no coordinator covers them", async () => {
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re_1");
    await makeVolunteer({ role: "ADMIN", coordinatorType: "HARVEST" });
    const rows = await queueCoordinatorEmail({ roles: ["WAREHOUSE"] }, gap("Warehouse"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ toEmail: "coordinator@example.org", toName: "Volunteer coordinator", volunteerId: null });
  });

  it("sends each coordinator the alerts for their type, and global coordinators everything", async () => {
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re_1");
    const global = await makeVolunteer({ firstName: "Phillipa", role: "ADMIN", coordinatorType: "GLOBAL" });
    const harvest = await makeVolunteer({ firstName: "Hana", role: "ADMIN", coordinatorType: "HARVEST" });
    const volunteer = await makeVolunteer({ firstName: "Kylie", role: "ADMIN", coordinatorType: "VOLUNTEER" });
    await db.volunteer.create({ data: { firstName: "Gone", email: "gone@example.org", role: "ADMIN", coordinatorType: "GLOBAL", status: "INACTIVE" } });
    const to = async (roles: Parameters<typeof queueCoordinatorEmail>[0]["roles"]) => (await queueCoordinatorEmail({ roles }, gap("Shift"))).map((r) => r.toEmail).sort();

    expect(await to(["HARVEST"])).toEqual([global.email, harvest.email].sort());
    expect(await to(["WAREHOUSE"])).toEqual([global.email, volunteer.email].sort());
    expect(await to(["TRAINING", "HARVEST"])).toEqual([global.email, harvest.email, volunteer.email].sort());
    expect(await to([])).toEqual([global.email, harvest.email, volunteer.email].sort());
    const row = await db.email.findFirstOrThrow({ where: { toEmail: harvest.email } });
    expect(row).toMatchObject({ toName: "Hana Test", volunteerId: null, applicationId: null });
  });

  it("marks failures and retries them on the sweep", async () => {
    const send = vi.spyOn(mailer, "sendEmail").mockRejectedValueOnce(new Error("Resend: rate_limit_exceeded")).mockResolvedValue("re_2");
    const v = await makeVolunteer();
    const row = await queueEmail(v, draft(v.firstName));
    await vi.waitFor(async () => expect((await db.email.findUniqueOrThrow({ where: { id: row!.id } })).status).toBe("FAILED"));
    expect((await db.email.findUniqueOrThrow({ where: { id: row!.id } })).lastError).toContain("rate_limit_exceeded");

    // Too fresh for the sweep: it may still be in flight.
    expect((await sweepOutbox()).retried).toBe(0);
    const later = new Date(Date.now() + 5 * 60_000);
    expect(await sweepOutbox(later)).toEqual({ retried: 1, sent: 1 });
    expect(await db.email.findUniqueOrThrow({ where: { id: row!.id } })).toMatchObject({ status: "SENT", attempts: 2, lastError: null });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("gives up after five attempts", async () => {
    vi.spyOn(mailer, "sendEmail").mockRejectedValue(new Error("down"));
    const v = await makeVolunteer();
    const row = await queueEmail(v, draft(v.firstName));
    await vi.waitFor(async () => expect((await db.email.findUniqueOrThrow({ where: { id: row!.id } })).status).toBe("FAILED"));
    const later = new Date(Date.now() + 5 * 60_000);
    for (let i = 0; i < 6; i++) await sweepOutbox(later);
    expect((await db.email.findUniqueOrThrow({ where: { id: row!.id } })).attempts).toBe(5);
  });

  it("sends push drafts as email until web push exists", async () => {
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re_3");
    const v = await makeVolunteer({ firstName: "Moana" });
    const row = await queueEmail(v, T.lastMinuteCallout({ shiftName: "Driver help", dateISO: "2026-10-03", start: "08:00", end: "11:30", shiftId: "s9" }));
    expect(row!.channel).toBe("EMAIL");
    expect(row!.body).toMatch(/^Kia ora Moana,/);
    expect(row!.body).toContain("Ngā mihi nui");
    await vi.waitFor(async () => expect((await db.email.findUniqueOrThrow({ where: { id: row!.id } })).status).toBe("SENT"));
  });

  it("captures without sending inside withCapturedEmails", async () => {
    const send = vi.spyOn(mailer, "sendEmail");
    const v = await makeVolunteer();
    const row = await withCapturedEmails(() => queueEmail(v, draft(v.firstName)));
    expect(row!.status).toBe("CAPTURED");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("choosing who gets a message", () => {
  beforeEach(resetDb);

  it("skips volunteers with none of the chosen roles, and sends the rest", async () => {
    await db.emailAudience.create({ data: { key: "cover-confirmed", volunteerRoles: ["HARVEST"] } });
    const sorter = await makeVolunteer({ firstName: "Tony", roles: ["WAREHOUSE"] });
    const picker = await makeVolunteer({ firstName: "Emma", roles: ["WAREHOUSE", "HARVEST"] });
    expect(await withCapturedEmails(() => queueEmail(sorter, draft("Tony")))).toBeNull();
    expect(await withCapturedEmails(() => queueEmail(picker, draft("Emma")))).not.toBeNull();
    expect(await db.email.count()).toBe(1);
  });
});
