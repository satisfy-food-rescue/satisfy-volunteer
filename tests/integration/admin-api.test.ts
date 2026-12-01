import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminAbsences, AdminApplications, AdminSessionDetail, AdminShiftDetail, AdminToday, AdminVolunteerDetail, AdminWeek, ApiFailure, AudiencePreview, MobileSession, MutationOk } from "@satisfy/core/api";
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { addDays, isoToDate, nzInstant, todayISO, weekMonday } from "@/lib/dates";
import { createMobileSession } from "@/lib/mobile-auth";
import { GET as getSession } from "@/app/api/mobile/session/route";
import { GET as getToday } from "@/app/api/mobile/admin/route";
import { GET as getRoster } from "@/app/api/mobile/admin/roster/route";
import { GET as getShift } from "@/app/api/mobile/admin/shifts/[id]/route";
import { POST as addCrew } from "@/app/api/mobile/admin/shifts/[id]/crew/route";
import { POST as publish } from "@/app/api/mobile/admin/shifts/[id]/publish/route";
import { POST as cancel } from "@/app/api/mobile/admin/shifts/[id]/cancel/route";
import { PUT as setLead } from "@/app/api/mobile/admin/shifts/[id]/lead/route";
import { DELETE as removeCrew } from "@/app/api/mobile/admin/assignments/[id]/route";
import { POST as markAttendance } from "@/app/api/mobile/admin/assignments/[id]/attendance/route";
import { GET as getVolunteer } from "@/app/api/mobile/admin/volunteers/[id]/route";
import { PUT as setRoles } from "@/app/api/mobile/admin/volunteers/[id]/roles/route";
import { POST as markAway } from "@/app/api/mobile/admin/volunteers/[id]/absences/route";
import { POST as logContact } from "@/app/api/mobile/admin/volunteers/[id]/contact/route";
import { GET as getAbsences } from "@/app/api/mobile/admin/absences/route";
import { GET as getApplications } from "@/app/api/mobile/admin/applications/route";
import { POST as decline } from "@/app/api/mobile/admin/applications/[id]/decline/route";
import { GET as getSessionDetail } from "@/app/api/mobile/admin/training/sessions/[id]/route";
import { POST as markSession } from "@/app/api/mobile/admin/training/rsvps/[id]/attendance/route";
import { POST as previewAudience } from "@/app/api/mobile/admin/announcements/audience/route";
import { POST as announce } from "@/app/api/mobile/admin/announcements/route";
import { makeVolunteer, resetDb } from "./helpers";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ORIGIN = "https://volunteers.example.org";
// Method syntax, so a route with its own params type fits.
type Handler = { route(request: NextRequest, ctx: { params: Promise<Record<string, string>> }): Promise<Response> }["route"];

/** Calls a route as the app would, signed in as `who`. */
async function call<T>(who: Volunteer, handler: Handler, path: string, opts: { method?: string; body?: unknown; params?: Record<string, string> } = {}) {
  const token = await createMobileSession(who.id, "test");
  const request = new NextRequest(`${ORIGIN}/api/mobile${path}`, {
    method: opts.method ?? "GET",
    headers: { authorization: `Bearer ${token}`, ...(opts.body === undefined ? {} : { "content-type": "application/json" }) },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const res = await handler(request, { params: Promise.resolve(opts.params ?? {}) });
  return { status: res.status, body: (await res.json()) as T };
}

async function shiftIn(days: number, over: { kind?: "WAREHOUSE" | "HARVEST"; needed?: number; status?: "DRAFT" | "SCHEDULED" } = {}) {
  const kind = over.kind ?? "WAREHOUSE";
  const needed = over.needed ?? 1;
  const t = await db.shiftTemplate.create({ data: { kind, name: kind === "HARVEST" ? "Harvest" : "Warehouse sorting", startTime: "09:00", endTime: "12:00", capacity: 4, needed, weekdays: kind === "HARVEST" ? [] : [1, 2, 3, 4, 5] } });
  return db.shift.create({
    data: { templateId: t.id, date: isoToDate(addDays(todayISO(), days)), startTime: "09:00", endTime: "12:00", capacity: 4, needed, status: over.status ?? "SCHEDULED", publishedAt: over.status === "DRAFT" ? null : new Date(), title: kind === "HARVEST" ? "Apple picking" : null },
  });
}

let phillipa: Volunteer;

beforeEach(async () => {
  await resetDb();
  vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
  phillipa = await makeVolunteer({ firstName: "Phillipa", role: "ADMIN" });
});
afterEach(() => vi.restoreAllMocks());

describe("the coordinator API", () => {
  it("is for coordinators only, and the session says who is one", async () => {
    const margaret = await makeVolunteer({ firstName: "Margaret" });
    await db.application.create({ data: { firstName: "Ana", lastName: "Ngata", email: "ana@example.org", availability: "Mornings", interests: ["WAREHOUSE"], source: "APP" } });

    expect(await call<ApiFailure>(margaret, getToday, "/admin")).toEqual({ status: 403, body: { error: "Only coordinators can do that." } });
    expect((await call<MobileSession>(margaret, getSession, "/session")).body.coordinator).toBeNull();

    expect((await call<AdminToday>(phillipa, getToday, "/admin")).status).toBe(200);
    expect((await call<MobileSession>(phillipa, getSession, "/session")).body.coordinator).toEqual({ alsoVolunteers: false, applications: 1 });
  });

  it("shows today, the gaps and the week's roster, drafts included", async () => {
    const today = await shiftIn(0, { needed: 2 });
    const draft = await shiftIn(1, { status: "DRAFT" });
    const margaret = await makeVolunteer({ firstName: "Margaret" });
    await db.assignment.create({ data: { shiftId: today.id, volunteerId: margaret.id, source: "REGULAR" } });

    const { body } = await call<AdminToday>(phillipa, getToday, "/admin");
    expect(body.shifts.map((s) => [s.id, s.confirmedCount, s.isGap, s.toMark])).toEqual([[today.id, 1, true, 1]]);
    expect(body.gaps.map((s) => s.id)).toEqual([today.id]);

    const week = (await call<AdminWeek>(phillipa, getRoster, `/admin/roster?week=${addDays(todayISO(), 1)}`)).body;
    expect(week.monday).toBe(weekMonday(addDays(todayISO(), 1)));
    expect(week.days).toHaveLength(7);
    expect(week.days.flatMap((d) => d.shifts).find((s) => s.id === draft.id)?.status).toBe("DRAFT");
  });

  it("fills a gap with someone who can do it, and marks attendance on the day", async () => {
    const shift = await shiftIn(0, { needed: 1 });
    const margaret = await makeVolunteer({ firstName: "Margaret", phone: "021 555 0101" });
    const params = { id: shift.id };

    let detail = (await call<AdminShiftDetail>(phillipa, getShift, `/admin/shifts/${shift.id}`, { params })).body;
    expect(detail).toMatchObject({ isGap: true, canChangeCrew: true, canMark: true, canCancel: true, publish: null });
    expect(detail.candidates.map((c) => c.id)).toEqual([margaret.id]);

    expect(await call<MutationOk>(phillipa, addCrew, `/admin/shifts/${shift.id}/crew`, { method: "POST", body: { volunteerId: margaret.id }, params })).toMatchObject({ status: 200, body: { message: expect.stringContaining("Margaret added and the gap is covered") } });
    detail = (await call<AdminShiftDetail>(phillipa, getShift, `/admin/shifts/${shift.id}`, { params })).body;
    const [member] = detail.crew;
    expect(member).toMatchObject({ firstName: "Margaret", phone: "021 555 0101", source: "COVER", status: "CONFIRMED" });
    expect(await db.email.count({ where: { volunteerId: margaret.id, kind: "COVER_CONFIRMED", channel: "EMAIL" } })).toBe(1);

    expect((await call<MutationOk>(phillipa, markAttendance, `/admin/assignments/${member.assignmentId}/attendance`, { method: "POST", body: { status: "ATTENDED" }, params: { id: member.assignmentId } })).body.message).toBe("Marked attended.");
    expect((await db.assignment.findUniqueOrThrow({ where: { id: member.assignmentId } })).status).toBe("ATTENDED");
  });

  it("takes someone off a shift still to come, once", async () => {
    const shift = await shiftIn(3);
    const margaret = await makeVolunteer({ firstName: "Margaret" });
    const a = await db.assignment.create({ data: { shiftId: shift.id, volunteerId: margaret.id, source: "BOOKED" } });

    expect((await call<MutationOk>(phillipa, removeCrew, `/admin/assignments/${a.id}`, { method: "DELETE", params: { id: a.id } })).status).toBe(200);
    expect(await call<ApiFailure>(phillipa, removeCrew, `/admin/assignments/${a.id}`, { method: "DELETE", params: { id: a.id } })).toEqual({ status: 404, body: { error: "That person is no longer on this shift." } });
  });

  it("publishes a draft harvest, picks its lead and cancels it, telling those booked", async () => {
    const harvest = await shiftIn(4, { kind: "HARVEST", status: "DRAFT" });
    const emma = await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] });
    const params = { id: harvest.id };

    let detail = (await call<AdminShiftDetail>(phillipa, getShift, `/admin/shifts/${harvest.id}`, { params })).body;
    expect(detail.publish).toEqual({ holders: 1, roleLabel: "Harvest" });
    expect(detail.leadOptions?.map((o) => o.name).sort()).toEqual(["Emma Test", "Phillipa Test"]);

    expect((await call<MutationOk>(phillipa, setLead, `/admin/shifts/${harvest.id}/lead`, { method: "PUT", body: { volunteerId: emma.id }, params })).body.message).toBe("Emma will lead this harvest, and is told when it is published.");
    expect((await call<MutationOk>(phillipa, publish, `/admin/shifts/${harvest.id}/publish`, { method: "POST", body: { callout: false }, params })).body.message).toBe("Published. Volunteers can now see and book it.");
    detail = (await call<AdminShiftDetail>(phillipa, getShift, `/admin/shifts/${harvest.id}`, { params })).body;
    expect(detail).toMatchObject({ status: "SCHEDULED", leadName: "Emma Test", publish: null });

    await db.assignment.create({ data: { shiftId: harvest.id, volunteerId: emma.id, source: "BOOKED" } });
    expect((await call<MutationOk>(phillipa, cancel, `/admin/shifts/${harvest.id}/cancel`, { method: "POST", body: { reason: "Rain forecast" }, params })).body.message).toContain("1 volunteer has been emailed");
    expect(await db.email.count({ where: { volunteerId: emma.id, kind: "SHIFT_CANCELLED", channel: "EMAIL" } })).toBe(1);
    expect((await call<AdminShiftDetail>(phillipa, getShift, `/admin/shifts/${harvest.id}`, { params })).body).toMatchObject({ status: "CANCELLED", canCancel: false, notices: [expect.stringContaining("Cancellation emailed")] });
  });

  it("shows a volunteer's profile, and changes roles, marks them away and logs a call", async () => {
    const margaret = await makeVolunteer({ firstName: "Margaret", phone: "021 555 0101" });
    const shift = await shiftIn(2);
    await db.assignment.create({ data: { shiftId: shift.id, volunteerId: margaret.id, source: "REGULAR" } });
    const params = { id: margaret.id };

    let profile = (await call<AdminVolunteerDetail>(phillipa, getVolunteer, `/admin/volunteers/${margaret.id}`, { params })).body;
    expect(profile).toMatchObject({ firstName: "Margaret", roles: ["WAREHOUSE"], upcoming: [{ shiftId: shift.id }] });

    expect((await call<MutationOk>(phillipa, setRoles, `/admin/volunteers/${margaret.id}/roles`, { method: "PUT", body: { roles: ["WAREHOUSE", "HARVEST"] }, params })).body.message).toContain("Roles updated");
    const away = addDays(todayISO(), 2);
    expect((await call<MutationOk>(phillipa, markAway, `/admin/volunteers/${margaret.id}/absences`, { method: "POST", body: { startDate: away, endDate: away, reason: "SICK" }, params })).body.message).toBe("Margaret marked away. 1 shift released.");
    expect(await call<ApiFailure>(phillipa, logContact, `/admin/volunteers/${margaret.id}/contact`, { method: "POST", body: { kind: "CALL", summary: "" }, params })).toEqual({ status: 422, body: { error: "Add a short summary first." } });
    expect((await call<MutationOk>(phillipa, logContact, `/admin/volunteers/${margaret.id}/contact`, { method: "POST", body: { kind: "CALL", summary: "Back next week." }, params })).body.message).toBe("Call logged.");

    profile = (await call<AdminVolunteerDetail>(phillipa, getVolunteer, `/admin/volunteers/${margaret.id}`, { params })).body;
    expect(profile.roles).toEqual(["WAREHOUSE", "HARVEST"]);
    expect(profile.upcoming).toEqual([]);
    expect(profile.absences).toMatchObject([{ startISO: away, reason: "SICK" }]);
    expect(profile.contact[0]).toMatchObject({ kind: "Phone call", summary: "Back next week.", author: "Phillipa" });

    const { absences } = (await call<AdminAbsences>(phillipa, getAbsences, "/admin/absences")).body;
    expect(absences).toMatchObject([{ volunteerId: margaret.id, released: [{ shiftId: shift.id, covered: false }] }]);
  });

  it("lists applications waiting and declines one once", async () => {
    const app = await db.application.create({ data: { firstName: "Ana", lastName: "Ngata", email: "ana@example.org", availability: "Mornings", interests: ["HARVEST"], source: "WEBSITE" } });
    const { pending } = (await call<AdminApplications>(phillipa, getApplications, "/admin/applications")).body;
    expect(pending).toMatchObject([{ id: app.id, sourceLabel: "Website sign-up", startingRoles: ["HARVEST"], existing: null }]);

    expect((await call<MutationOk>(phillipa, decline, `/admin/applications/${app.id}/decline`, { method: "POST", body: { note: "" }, params: { id: app.id } })).status).toBe(200);
    expect((await call<ApiFailure>(phillipa, decline, `/admin/applications/${app.id}/decline`, { method: "POST", body: { note: "" }, params: { id: app.id } })).status).toBe(404);
  });

  it("marks who came to a training session, which records the module", async () => {
    const mod = await db.trainingModule.create({ data: { code: "T1", name: "T1 Warehouse basics", description: "", delivery: "IN_PERSON", requiredRoles: ["WAREHOUSE"], order: 1, validityMonths: 24 } });
    const margaret = await makeVolunteer({ firstName: "Margaret" });
    const session = await db.trainingSession.create({ data: { moduleId: mod.id, startsAt: nzInstant(todayISO(), "00:00"), endsAt: nzInstant(todayISO(), "00:30"), location: "Warehouse", capacity: 6 } });
    const rsvp = await db.sessionRsvp.create({ data: { sessionId: session.id, volunteerId: margaret.id } });

    let detail = (await call<AdminSessionDetail>(phillipa, getSessionDetail, `/admin/training/sessions/${session.id}`, { params: { id: session.id } })).body;
    expect(detail).toMatchObject({ started: true, going: 1, toMark: 1, people: [{ rsvpId: rsvp.id, attended: false }] });

    expect((await call<MutationOk>(phillipa, markSession, `/admin/training/rsvps/${rsvp.id}/attendance`, { method: "POST", body: { attended: true }, params: { id: rsvp.id } })).body.message).toContain("Margaret marked attended");
    // Marking twice records the module once.
    await call<MutationOk>(phillipa, markSession, `/admin/training/rsvps/${rsvp.id}/attendance`, { method: "POST", body: { attended: true }, params: { id: rsvp.id } });
    expect(await db.trainingRecord.count({ where: { volunteerId: margaret.id, moduleId: mod.id } })).toBe(1);
    detail = (await call<AdminSessionDetail>(phillipa, getSessionDetail, `/admin/training/sessions/${session.id}`, { params: { id: session.id } })).body;
    expect(detail).toMatchObject({ toMark: 0, people: [{ attended: true }] });
  });

  it("previews who an announcement reaches, and sends it", async () => {
    await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] });
    await makeVolunteer({ firstName: "Margaret" });
    const target = { audience: "ROLES", roles: ["HARVEST"] };

    expect((await call<AudiencePreview>(phillipa, previewAudience, "/admin/announcements/audience", { method: "POST", body: target })).body).toEqual({ label: "Harvest pool", count: 1, names: ["Emma Test"] });
    expect(await call<ApiFailure>(phillipa, announce, "/admin/announcements", { method: "POST", body: { subject: "Hi", body: "Short", push: false, target } })).toEqual({ status: 422, body: { error: "Add a subject and a message of at least a sentence." } });
    expect((await call<MutationOk>(phillipa, announce, "/admin/announcements", { method: "POST", body: { subject: "Lemons on Saturday", body: "Bring a hat and water, please.", push: true, target } })).body.message).toBe("Sent to 1 volunteer, by email and push notification.");
  });
});
