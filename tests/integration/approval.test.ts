import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { VolunteerRole } from "@/lib/domain";
import * as mailer from "@/lib/mailer";
import { approveSignUp } from "@/lib/applications";
import { declineApplication, waitlistApplication } from "@/lib/admin-actions";
import { makeVolunteer, resetDb } from "./helpers";

function apply(email: string, interests: VolunteerRole[] = ["WAREHOUSE"]) {
  return db.application.create({
    data: { firstName: "Aroha", lastName: "Ngata", email, interests, availability: "Mornings", source: "WEBSITE" },
  });
}

describe("approving a sign-up", () => {
  beforeEach(async () => {
    await resetDb();
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
  });
  afterEach(() => vi.restoreAllMocks());

  it("creates a volunteer account and sends an invite", async () => {
    const coordinator = await makeVolunteer({ role: "ADMIN" });
    const app = await apply("aroha@example.org");

    expect(await approveSignUp(coordinator, app.id)).toMatchObject({ ok: true });
    const volunteer = await db.volunteer.findUniqueOrThrow({ where: { email: "aroha@example.org" } });
    expect(volunteer).toMatchObject({ role: "VOLUNTEER", status: "ACTIVE", roles: ["TRAINING"] });
    expect(await db.authToken.count({ where: { volunteerId: volunteer.id, purpose: "INVITE" } })).toBe(1);
    expect(await db.rolePeriod.findMany({ where: { volunteerId: volunteer.id } })).toMatchObject([{ role: "TRAINING", endedOn: null }]);
  });

  it("puts harvest-only volunteers straight in the harvest pool, skipping training", async () => {
    const coordinator = await makeVolunteer({ role: "ADMIN" });
    const app = await apply("emma@example.org", ["HARVEST"]);

    await approveSignUp(coordinator, app.id);
    const volunteer = await db.volunteer.findUniqueOrThrow({ where: { email: "emma@example.org" } });
    expect(volunteer.roles).toEqual(["HARVEST"]);
  });

  it("brings a deactivated coordinator back as a volunteer, without coordinator access", async () => {
    const coordinator = await makeVolunteer({ role: "ADMIN" });
    const former = await makeVolunteer({ role: "ADMIN", email: "former@example.org" });
    await db.volunteer.update({ where: { id: former.id }, data: { status: "INACTIVE" } });
    const app = await apply("former@example.org");

    const r = await approveSignUp(coordinator, app.id);
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.message).toContain("as a volunteer");
    expect(await db.volunteer.findUniqueOrThrow({ where: { id: former.id } })).toMatchObject({ role: "VOLUNTEER", status: "ACTIVE" });
    const log = await db.contactLog.findFirstOrThrow({ where: { volunteerId: former.id } });
    expect(log.summary).toContain("without coordinator access");
  });

  it("refuses an application already reviewed", async () => {
    const coordinator = await makeVolunteer({ role: "ADMIN" });
    const app = await apply("aroha@example.org");
    await approveSignUp(coordinator, app.id);

    expect(await approveSignUp(coordinator, app.id)).toEqual({ ok: false, error: "Application already reviewed." });
  });

  it("adds training to a harvest volunteer's account when their volunteer application is approved", async () => {
    const coordinator = await makeVolunteer({ role: "ADMIN" });
    const emma = await makeVolunteer({ email: "emma@example.org", roles: ["HARVEST"] });
    const app = await apply(emma.email, ["DISTRIBUTION"]);

    const r = await approveSignUp(coordinator, app.id);
    expect(r).toEqual({ ok: true, message: "Aroha approved. They already had an account, so training has been added to it." });
    expect(await db.volunteer.findUniqueOrThrow({ where: { id: emma.id } })).toMatchObject({ roles: ["TRAINING", "HARVEST"], status: "ACTIVE" });
    expect(await db.application.findUniqueOrThrow({ where: { id: app.id } })).toMatchObject({ status: "APPROVED", volunteerId: emma.id });
    expect(await db.authToken.count({ where: { volunteerId: emma.id } })).toBe(0);
    expect(await db.email.findFirstOrThrow({ where: { volunteerId: emma.id } })).toMatchObject({ kind: "APPLICATION_APPROVED" });
  });

  it("still refuses someone it would give nothing new", async () => {
    const coordinator = await makeVolunteer({ role: "ADMIN" });
    const margaret = await makeVolunteer({ email: "margaret@example.org", roles: ["WAREHOUSE"] });
    const app = await apply(margaret.email, ["DISTRIBUTION"]);
    expect(await approveSignUp(coordinator, app.id)).toMatchObject({ ok: false, error: expect.stringContaining("already has an active account") });
  });

  it("offers the Harvest only form when waitlisting or declining, unless they are in the harvest pool", async () => {
    const coordinator = await makeVolunteer({ role: "ADMIN" });
    const fresh = await apply("aroha@example.org");
    await waitlistApplication(coordinator, fresh.id, {});
    await declineApplication(coordinator, fresh.id, { email: true });
    const emma = await makeVolunteer({ email: "emma@example.org", roles: ["HARVEST"] });
    const harvesting = await apply(emma.email);
    await waitlistApplication(coordinator, harvesting.id, {});

    const body = async (email: string, kind: "APPLICATION_WAITLISTED" | "APPLICATION_DECLINED") => (await db.email.findFirstOrThrow({ where: { toEmail: email, kind } })).body;
    expect(await body("aroha@example.org", "APPLICATION_WAITLISTED")).toContain("There is no waiting list for those: sign up with our Harvest only form at https://volunteers.example.org/sign-up/harvest");
    expect(await body("aroha@example.org", "APPLICATION_DECLINED")).toContain("sign up with our Harvest only form at https://volunteers.example.org/sign-up/harvest");
    expect(await body(emma.email, "APPLICATION_WAITLISTED")).not.toContain("Harvest only form");
  });
});
