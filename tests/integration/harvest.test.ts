import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { addDays, isoToDate, nzInstant, todayISO } from "@/lib/dates";
import { loadHarvest } from "@/lib/harvest";
import { runCoverChecks } from "@/lib/cover";
import { shiftById } from "@/lib/roster";
import { NO_INDUCTION } from "@/lib/induction";
import { shiftSummary } from "@/lib/mobile-api/shifts";
import { mobileSession } from "@/lib/mobile-api/session";
import { cancelBooking, setConsent } from "@/lib/volunteer-actions";
import { makeVolunteer, resetDb } from "./helpers";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

describe("harvest training", () => {
  beforeEach(resetDb);

  it("leaves out modules still in development, so they do not hold anyone back", async () => {
    const today = todayISO();
    const emma = await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] });
    const picking = await db.trainingModule.create({ data: { code: "HP", name: "Harvest picking", description: "", requiredRoles: ["HARVEST"], delivery: "ONLINE_CONFIRM", content: "Pick gently." } });
    await db.trainingModule.create({ data: { code: "HL", name: "Ladders", description: "", requiredRoles: ["HARVEST"], delivery: "ONLINE_CONFIRM", content: "", inDevelopment: true } });
    expect(await loadHarvest(emma, today)).toMatchObject({ trained: false, harvestTraining: [{ module: { code: "HP" } }] });

    await db.trainingRecord.create({ data: { volunteerId: emma.id, moduleId: picking.id, completedAt: isoToDate(today), method: "ONLINE" } });
    expect(await loadHarvest(emma, today)).toMatchObject({ trained: true, harvestTraining: [{ module: { code: "HP" }, status: "COMPLETE" }] });
  });
});

describe("harvests short of pickers", () => {
  beforeEach(async () => {
    await resetDb();
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
  });
  afterEach(() => vi.restoreAllMocks());

  async function harvestIn(days: number, needed: number) {
    const t = await db.shiftTemplate.create({ data: { kind: "HARVEST", name: "Harvest", startTime: "09:00", endTime: "12:00", capacity: 8, needed: 5, escalateHours: 24, weekdays: [] } });
    return db.shift.create({ data: { templateId: t.id, date: isoToDate(addDays(todayISO(), days)), startTime: "09:00", endTime: "12:00", capacity: 8, needed, title: "Apple picking", location: "Loburn orchard" } });
  }

  it("tells the harvest and global coordinators when someone drops out, never volunteers", async () => {
    const harvestLead = await makeVolunteer({ firstName: "Hana", role: "ADMIN", coordinatorType: "HARVEST" });
    const global = await makeVolunteer({ firstName: "Phillipa", role: "ADMIN", coordinatorType: "GLOBAL" });
    await makeVolunteer({ firstName: "Kylie", role: "ADMIN", coordinatorType: "VOLUNTEER" });
    const [emma, josh] = [await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] }), await makeVolunteer({ firstName: "Josh", roles: ["HARVEST"] })];
    const harvest = await harvestIn(10, 2);
    const a = await db.assignment.create({ data: { shiftId: harvest.id, volunteerId: emma.id, source: "BOOKED" } });
    await db.assignment.create({ data: { shiftId: harvest.id, volunteerId: josh.id, source: "BOOKED" } });

    expect(await cancelBooking(emma, a.id)).toMatchObject({ ok: true });
    const alerts = await db.email.findMany({ where: { kind: "GAP_ALERT" } });
    expect(alerts.map((e) => e.toEmail).sort()).toEqual([global.email, harvestLead.email].sort());
    expect(alerts[0]).toMatchObject({ subject: expect.stringContaining("Harvest short of pickers: Apple picking"), preview: "1 of 2 pickers. Emma Test cancelled." });
    expect(await db.email.count({ where: { volunteerId: { not: null }, kind: "LAST_MINUTE_CALLOUT" } })).toBe(0);
  });

  it("alerts once more when a harvest is still short at its alert threshold", async () => {
    await makeVolunteer({ role: "ADMIN", coordinatorType: "HARVEST" });
    const soon = await harvestIn(1, 3);
    await harvestIn(5, 3);
    const now = new Date(nzInstant(addDays(todayISO(), 1), "09:00").getTime() - 20 * 3_600_000);
    expect(await runCoverChecks(now)).toEqual({ pushes: 0, escalations: 1 });
    expect(await db.email.findFirstOrThrow({ where: { kind: "GAP_ESCALATION" } })).toMatchObject({ ref: `gap-escalation:${soon.id}`, preview: "0 of 3 pickers. It starts in less than 24 hours and is still short." });
    expect(await runCoverChecks(now)).toEqual({ pushes: 0, escalations: 0 });
  });

  it("keeps the crew's names from volunteers in the app", async () => {
    const [emma, josh] = [await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] }), await makeVolunteer({ firstName: "Josh", roles: ["HARVEST"] })];
    const harvest = await harvestIn(10, 2);
    for (const v of [emma, josh]) await db.assignment.create({ data: { shiftId: harvest.id, volunteerId: v.id, source: "BOOKED" } });
    const view = (await shiftById(harvest.id))!;
    const summary = shiftSummary(view, { me: emma, statuses: [], induction: NO_INDUCTION, today: todayISO(), clock: "00:00", myDays: new Map() });
    expect(summary).toMatchObject({ crewPrivate: true, confirmedCount: 2, crew: [{ volunteerId: emma.id, isMe: true }] });
    expect(JSON.stringify(summary)).not.toContain("Josh");
  });
});

describe("photo and video consent", () => {
  beforeEach(resetDb);

  it("is saved from the induction, counts as a step until answered, and never blocks anything", async () => {
    const v = await makeVolunteer({ firstName: "Grace" });
    expect((await mobileSession(v)).badges.induction).toBe(1);
    expect(await setConsent(v, { photo: true, video: false })).toMatchObject({ ok: true });
    const after = await db.volunteer.findUniqueOrThrow({ where: { id: v.id } });
    expect(after).toMatchObject({ photoConsent: true, videoConsent: false });
    expect(after.consentAt).not.toBeNull();
    expect((await mobileSession(after)).badges.induction).toBe(0);
    expect(await db.contactLog.findFirstOrThrow({ where: { volunteerId: v.id } })).toMatchObject({ summary: "Photos: yes. Video: no." });
  });
});
