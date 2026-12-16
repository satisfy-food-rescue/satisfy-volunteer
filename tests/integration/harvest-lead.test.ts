import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { addDays, isoToDate, todayISO } from "@/lib/dates";
import { shiftById } from "@/lib/roster";
import { attendanceShifts, offersAttendance } from "@/lib/attendance";
import { inductionSources } from "@/lib/harvest-admin";
import { SITE_INDUCTION_REQUIRED, siteInductionStatus } from "@/lib/site-induction";
import { shiftDetail } from "@/lib/mobile-api/shifts";
import { NO_INDUCTION } from "@/lib/induction";
import { acceptSiteInduction, bookShift, markAttendance } from "@/lib/volunteer-actions";
import { myUpcomingShifts } from "@/lib/volunteer-data";
import { makeVolunteer, resetDb } from "./helpers";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const signedIn: { admin: Volunteer | null } = { admin: null };
vi.mock("@/lib/session", () => ({ requireAdmin: async () => signedIn.admin }));

const { saveShift, setAttendance, setHarvestLead } = await import("@/app/admin/actions");

const INDUCTION = "Ladders on firm, level ground only.";

async function harvestIn(days: number, over: { siteInduction?: string; leadId?: string } = {}) {
  const t = await db.shiftTemplate.create({ data: { kind: "HARVEST", name: "Harvest", startTime: "09:00", endTime: "12:00", capacity: 8, needed: 2, weekdays: [] } });
  return db.shift.create({
    data: { templateId: t.id, date: isoToDate(addDays(todayISO(), days)), startTime: "09:00", endTime: "12:00", capacity: 8, needed: 2, title: "Apple picking", location: "Loburn orchard", publishedAt: new Date(), siteInduction: over.siteInduction ?? null, siteInductionUpdatedAt: over.siteInduction ? new Date(Date.now() - 60_000) : null, leadId: over.leadId ?? null },
  });
}

function form(shift: Awaited<ReturnType<typeof harvestIn>>, siteInduction: string) {
  return { id: shift.id, templateId: shift.templateId, date: addDays(todayISO(), 5), startTime: "09:00", endTime: "12:00", title: "Apple picking", location: "Loburn orchard", notes: "", siteInduction, siteInductionUrl: "", capacity: 8, needed: 2, publish: true, callout: false };
}

beforeEach(async () => {
  await resetDb();
  vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
  signedIn.admin = await makeVolunteer({ firstName: "Phillipa", role: "ADMIN" });
});
afterEach(() => vi.restoreAllMocks());

describe("a harvest's site induction", () => {
  it("must be ticked to sign up, and is kept as accepted", async () => {
    const emma = await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] });
    const harvest = await harvestIn(5, { siteInduction: INDUCTION });

    expect(await bookShift(emma, harvest.id)).toEqual({ ok: false, error: SITE_INDUCTION_REQUIRED });
    expect(await bookShift(emma, harvest.id, { acceptSiteInduction: true })).toMatchObject({ ok: true });
    const view = (await shiftById(harvest.id))!;
    expect(siteInductionStatus(view.shift, emma.id)).toMatchObject({ current: true });

    // The app sees it, accepted, to look back over.
    const detail = shiftDetail(view, { me: emma, statuses: [], induction: NO_INDUCTION, today: todayISO(), clock: "00:00", myDays: new Map() }, []);
    expect(detail.siteInduction).toMatchObject({ paragraphs: [INDUCTION], current: true });
    expect(detail.action).toMatchObject({ kind: "MINE" });
  });

  it("asks everyone signed up to read it again when it changes, and they stay on", async () => {
    const [emma, josh] = [await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] }), await makeVolunteer({ firstName: "Josh", roles: ["HARVEST"] })];
    const harvest = await harvestIn(5, { siteInduction: INDUCTION });
    await bookShift(emma, harvest.id, { acceptSiteInduction: true });
    await bookShift(josh, harvest.id, { acceptSiteInduction: true });

    expect(await saveShift(form(harvest, `${INDUCTION}\n\nThe ram is in the top paddock.`))).toMatchObject({ ok: true, message: expect.stringContaining("2 people signed up have been asked to read the site induction again") });
    const emails = await db.email.findMany({ where: { kind: "SITE_INDUCTION_UPDATED", channel: "EMAIL" } });
    expect(emails.map((e) => e.toEmail).sort()).toEqual([emma.email, josh.email].sort());
    let view = (await shiftById(harvest.id))!;
    expect(siteInductionStatus(view.shift, emma.id)).toMatchObject({ current: false });
    expect(view.confirmedCount).toBe(2);

    expect(await acceptSiteInduction(emma, harvest.id)).toMatchObject({ ok: true });
    view = (await shiftById(harvest.id))!;
    expect(siteInductionStatus(view.shift, emma.id)).toMatchObject({ current: true });
    // Saving without changing it asks nobody again.
    expect(await saveShift(form(harvest, `${INDUCTION}\n\nThe ram is in the top paddock.`))).toMatchObject({ ok: true, message: expect.not.stringContaining("read the site induction") });
  });

  it("can start from an earlier harvest's, and only harvests keep one", async () => {
    const earlier = await harvestIn(-20, { siteInduction: INDUCTION });
    expect((await inductionSources()).map((s) => [s.id, s.siteInduction])).toEqual([[earlier.id, INDUCTION]]);

    const t = await db.shiftTemplate.create({ data: { kind: "WAREHOUSE", name: "Warehouse sorting", startTime: "09:00", endTime: "12:00", capacity: 4, needed: 2, weekdays: [1, 2, 3, 4, 5] } });
    const r = await saveShift({ templateId: t.id, date: addDays(todayISO(), 3), startTime: "09:00", endTime: "12:00", title: "", location: "", notes: "", siteInduction: INDUCTION, siteInductionUrl: "", capacity: 4, needed: 2, publish: false, callout: false });
    expect((await db.shift.findUnique({ where: { id: r.id } }))?.siteInduction).toBeNull();
  });
});

describe("harvest leads and attendance", () => {
  it("only the harvest pool or a coordinator can lead, and the lead is told once", async () => {
    const [emma, margaret] = [await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] }), await makeVolunteer({ firstName: "Margaret", roles: ["WAREHOUSE"] })];
    const harvest = await harvestIn(3);

    expect(await setHarvestLead(harvest.id, margaret.id)).toMatchObject({ ok: false });
    expect(await setHarvestLead(harvest.id, emma.id)).toMatchObject({ ok: true, message: "Emma is leading this harvest and has been told." });
    expect(await db.email.findMany({ where: { kind: "HARVEST_LEAD" } })).toMatchObject([{ toEmail: emma.email, ctaHref: expect.stringContaining(`/app/attendance/${harvest.id}`) }]);
    await setHarvestLead(harvest.id, null);
    await setHarvestLead(harvest.id, emma.id);
    expect(await db.email.count({ where: { kind: "HARVEST_LEAD", channel: "EMAIL" } })).toBe(1);
    expect(await offersAttendance(emma, todayISO())).toBe(true);
    expect(await offersAttendance(margaret, todayISO())).toBe(false);
  });

  it("the lead marks attendance from the day of the harvest for a week; coordinators any harvest", async () => {
    const [emma, josh, ravi] = await Promise.all(["Emma", "Josh", "Ravi"].map((firstName) => makeVolunteer({ firstName, roles: ["HARVEST"] })));
    const today = await harvestIn(0, { leadId: emma.id });
    const ahead = await harvestIn(2, { leadId: emma.id });
    const old = await harvestIn(-8, { leadId: emma.id });
    const [onToday, onAhead, onOld] = await Promise.all([today, ahead, old].map((h) => db.assignment.create({ data: { shiftId: h.id, volunteerId: josh.id, source: "BOOKED" } })));

    expect(await markAttendance(ravi, { assignmentId: onToday.id, status: "ATTENDED" })).toMatchObject({ ok: false });
    expect(await markAttendance(emma, { assignmentId: onAhead.id, status: "ATTENDED" })).toEqual({ ok: false, error: "Attendance opens on the day of the harvest." });
    expect(await markAttendance(emma, { assignmentId: onOld.id, status: "ATTENDED" })).toMatchObject({ ok: false });
    expect(await markAttendance(emma, { assignmentId: onToday.id, status: "NO_SHOW" })).toEqual({ ok: true, message: "Josh marked as a no-show." });
    expect(await markAttendance(signedIn.admin!, { assignmentId: onToday.id, status: "ATTENDED" })).toMatchObject({ ok: true });
    expect((await db.assignment.findUnique({ where: { id: onToday.id } }))?.status).toBe("ATTENDED");

    // Her list holds what she leads within the window; a coordinator's, every harvest.
    expect((await attendanceShifts(emma, todayISO())).map((v) => v.shift.id)).toEqual([today.id, ahead.id]);
    await harvestIn(1);
    expect(await attendanceShifts(signedIn.admin!, todayISO())).toHaveLength(3);
  });

  it("a shift stays upcoming while they are signed in, not once a coordinator ticks them attended", async () => {
    const [emma, josh] = await Promise.all(["Emma", "Josh"].map((firstName) => makeVolunteer({ firstName, roles: ["HARVEST"] })));
    const [onSite, signedOut, ticked] = await Promise.all([0, 0, 0].map(() => harvestIn(0, { leadId: emma.id })));
    const [a, b, c] = await Promise.all([onSite, signedOut, ticked].map((h) => db.assignment.create({ data: { shiftId: h.id, volunteerId: josh.id, source: "BOOKED" } })));

    await markAttendance(emma, { assignmentId: a.id, status: "ATTENDED" });
    await markAttendance(emma, { assignmentId: b.id, status: "ATTENDED" });
    await markAttendance(emma, { assignmentId: b.id, status: "SIGNED_OUT" });
    expect(await setAttendance(c.id, "ATTENDED")).toMatchObject({ ok: true });

    expect((await myUpcomingShifts(josh.id)).map((v) => v.shift.id)).toEqual([onSite.id]);
  });
});
