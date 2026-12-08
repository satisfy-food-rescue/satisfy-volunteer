import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { addDays, isoToDate, todayISO, weekdayOf } from "@/lib/dates";
import { approveSignUp, submitSignUp } from "@/lib/applications";
import { declineApplication, recordAbsence, setFirstAid, waitlistApplication } from "@/lib/admin-actions";
import { createEmployee, releaseStaff, setEmployeeActive, setSessionTrainer, setShiftStaff, setStaffSlot, staffOptions, usualStaff } from "@/lib/staff";
import { saveSiteForm, siteFormFor } from "@/lib/site-forms";
import { makeVolunteer, resetDb } from "./helpers";

let admin: Volunteer;

beforeEach(async () => {
  await resetDb();
  vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
  admin = await makeVolunteer({ firstName: "Phillipa", role: "ADMIN" });
});
afterEach(() => vi.restoreAllMocks());

const emailsOf = (kind: string) => db.email.findMany({ where: { kind: kind as never } });

/** The next date, from `from` days ahead, that falls on a weekday. */
function weekdayFrom(from: number): string {
  let d = addDays(todayISO(), from);
  while (weekdayOf(d) > 5) d = addDays(d, 1);
  return d;
}

async function makeEmployee(firstName: string) {
  return db.volunteer.create({ data: { firstName, lastName: "Staff", email: `${firstName.toLowerCase()}@staff.example.org`, role: "STAFF", roles: ["STAFF"] } });
}

async function route(days: number[]) {
  const template = await db.shiftTemplate.create({ data: { kind: "DRIVERS_ASSISTANT", name: "Driver help: Rangiora", startTime: "08:30", endTime: "12:00", capacity: 1, needed: 1, weekdays: days } });
  const shiftOn = (iso: string, staffId: string | null = null) =>
    db.shift.create({ data: { templateId: template.id, date: isoToDate(iso), startTime: "08:30", endTime: "12:00", capacity: 1, needed: 1, publishedAt: new Date(), staffId } });
  return { template, shiftOn };
}

describe("signing up", () => {
  it("puts someone who only wants harvests straight into the harvest pool", async () => {
    const r = await submitSignUp(
      { firstName: "Kiri", lastName: "Tawhiri", email: "kiri@example.org", phone: "021 555 0101", suburb: "Rangiora", birthYear: 1990, interests: ["HARVEST"], availability: "Saturdays", emergencyName: "Hemi", emergencyPhone: "027 555 0102", message: "", privacy: true },
      "WEBSITE",
      "10.1.0.1",
    );
    expect(r).toMatchObject({ ok: true, message: "Thanks, Kiri. We have your application and will be in touch soon." });
    const kiri = await db.volunteer.findUniqueOrThrow({ where: { email: "kiri@example.org" } });
    expect(kiri).toMatchObject({ role: "VOLUNTEER", roles: ["HARVEST"], status: "ACTIVE" });
    expect(await db.application.findFirstOrThrow()).toMatchObject({ status: "APPROVED", volunteerId: kiri.id });
    expect(await db.authToken.count({ where: { volunteerId: kiri.id, purpose: "INVITE" } })).toBe(1);
    expect(await emailsOf("HARVEST_SIGNUP")).toHaveLength(1);
    // Not left for review.
    expect(await emailsOf("APPLICATION_NEW")).toHaveLength(0);
  });

  it("sends a harvest-only sign-up from a deactivated account to review instead of reactivating it", async () => {
    const old = await makeVolunteer({ firstName: "Old", email: "old@example.org" });
    await db.volunteer.update({ where: { id: old.id }, data: { status: "INACTIVE" } });
    const r = await submitSignUp(
      { firstName: "Imposter", lastName: "Name", email: "old@example.org", phone: "021 555 0101", suburb: "Rangiora", birthYear: 1990, interests: ["HARVEST"], availability: "Saturdays", emergencyName: "Hemi", emergencyPhone: "027 555 0102", message: "", privacy: true },
      "WEBSITE",
      "10.1.0.2",
    );
    expect(r).toMatchObject({ ok: true, message: "Thanks, Imposter. We have your application and will be in touch soon." });
    expect(await db.volunteer.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({ firstName: "Old", status: "INACTIVE" });
    expect(await db.application.findFirstOrThrow({ where: { email: "old@example.org" } })).toMatchObject({ status: "PENDING" });
    expect(await emailsOf("APPLICATION_NEW")).toHaveLength(1);
  });

  it("leaves a regular role for review, where it can wait on the waitlist", async () => {
    const app = await db.application.create({ data: { firstName: "Hannah", lastName: "Brooks", email: "hannah@example.org", interests: ["WAREHOUSE"], availability: "Wednesdays", source: "WEBSITE" } });
    expect(await waitlistApplication(admin, app.id, { message: "Wednesdays are full until February." })).toMatchObject({ ok: true });
    expect(await db.application.findUniqueOrThrow({ where: { id: app.id } })).toMatchObject({ status: "WAITLISTED" });
    const [told] = await emailsOf("APPLICATION_WAITLISTED");
    expect(told?.body).toContain("Wednesdays are full until February.");
    expect(await waitlistApplication(admin, app.id, {})).toMatchObject({ ok: false });

    // A room comes up: approved from the waitlist.
    expect(await approveSignUp(admin, app.id)).toMatchObject({ ok: true });
    expect(await db.volunteer.findUniqueOrThrow({ where: { email: "hannah@example.org" } })).toMatchObject({ roles: ["TRAINING"] });
  });

  it("only tells a declined applicant when the coordinator chooses to", async () => {
    const quiet = await db.application.create({ data: { firstName: "A", lastName: "One", email: "a@example.org", interests: ["WAREHOUSE"], availability: "Any", source: "WEBSITE" } });
    const told = await db.application.create({ data: { firstName: "B", lastName: "Two", email: "b@example.org", interests: ["WAREHOUSE"], availability: "Any", source: "WEBSITE", status: "WAITLISTED" } });
    expect(await declineApplication(admin, quiet.id, { note: "Duplicate" })).toEqual({ ok: true, message: "Application declined." });
    expect(await declineApplication(admin, told.id, { note: "", email: true, message: "Thanks for thinking of us." })).toMatchObject({ ok: true, message: expect.stringContaining("emailed") });
    expect(await db.application.findUniqueOrThrow({ where: { id: quiet.id } })).toMatchObject({ status: "DECLINED", reviewNote: "Duplicate" });
    const emails = await emailsOf("APPLICATION_DECLINED");
    expect(emails.map((e) => e.toEmail)).toEqual(["b@example.org"]);
  });
});

describe("employees", () => {
  it("are added with the Employee role and kept out of duplicate emails", async () => {
    const r = await createEmployee(admin, { firstName: "Dave", lastName: "Hollis", email: "Dave@Satisfy.example.org", phone: "", sendInvite: true });
    expect(r).toMatchObject({ ok: true });
    const dave = await db.volunteer.findUniqueOrThrow({ where: { email: "dave@satisfy.example.org" } });
    expect(dave).toMatchObject({ role: "STAFF", roles: ["STAFF"], status: "ACTIVE" });
    expect(await db.authToken.count({ where: { volunteerId: dave.id, purpose: "INVITE" } })).toBe(1);
    expect(await db.rolePeriod.findMany({ where: { volunteerId: dave.id } })).toMatchObject([{ role: "STAFF", endedOn: null }]);
    expect(await createEmployee(admin, { firstName: "Dave", lastName: "", email: "dave@satisfy.example.org", phone: "", sendInvite: false })).toMatchObject({ ok: false, field: "email" });
    expect(await createEmployee(admin, { firstName: "", lastName: "", email: "x@example.org", phone: "", sendInvite: false })).toMatchObject({ ok: false, field: "firstName" });
    // Picked as staff alongside coordinators; volunteers are not.
    await makeVolunteer({ firstName: "Margaret" });
    expect((await staffOptions()).map((o) => o.name).sort()).toEqual(["Dave Hollis", "Phillipa Test"]);
  });

  it("come off their usual days, shifts and sessions when deactivated, and are signed out", async () => {
    const dave = await makeEmployee("Dave");
    const { template, shiftOn } = await route([1, 2, 3, 4, 5]);
    const day = weekdayFrom(2);
    await db.staffSlot.create({ data: { templateId: template.id, weekday: weekdayOf(day), staffId: dave.id } });
    const shift = await shiftOn(day, dave.id);
    const mh = await db.trainingModule.create({ data: { code: "MH", name: "Manual Handling", description: "", requiredRoles: ["WAREHOUSE"], delivery: "IN_PERSON", order: 1 } });
    const session = await db.trainingSession.create({ data: { moduleId: mh.id, startsAt: new Date(Date.now() + 3 * 86_400_000), endsAt: new Date(Date.now() + 3 * 86_400_000 + 3_600_000), location: "Warehouse", capacity: 8, trainerId: dave.id } });
    await db.session.create({ data: { tokenHash: "x", volunteerId: dave.id, client: "WEB", expiresAt: new Date(Date.now() + 3_600_000) } });

    expect(await setEmployeeActive(admin, dave.id, false)).toMatchObject({ ok: true, message: "Dave deactivated. 2 upcoming shifts and sessions need someone else." });
    expect(await db.volunteer.findUniqueOrThrow({ where: { id: dave.id } })).toMatchObject({ status: "INACTIVE" });
    expect(await db.staffSlot.count()).toBe(0);
    expect((await db.shift.findUniqueOrThrow({ where: { id: shift.id } })).staffId).toBeNull();
    expect((await db.trainingSession.findUniqueOrThrow({ where: { id: session.id } })).trainerId).toBeNull();
    expect(await db.session.count({ where: { volunteerId: dave.id } })).toBe(0);
    expect(await setEmployeeActive(admin, dave.id, true)).toMatchObject({ ok: true });
    // Only employees: a volunteer's account is not changed here.
    const vol = await makeVolunteer();
    expect(await setEmployeeActive(admin, vol.id, false)).toMatchObject({ ok: false });
  });
});

describe("staff on shifts", () => {
  it("start as the shift type's usual person for the weekday", async () => {
    const dave = await makeEmployee("Dave");
    const { template } = await route([1, 2, 3, 4, 5]);
    const day = weekdayFrom(3);
    expect(await setStaffSlot(admin, template.id, weekdayOf(day), dave.id)).toMatchObject({ ok: true });
    expect(await usualStaff(template.id, day)).toBe(dave.id);
    expect(await usualStaff(template.id, addDays(day, 1))).toBeNull();
    await db.volunteer.update({ where: { id: dave.id }, data: { status: "INACTIVE" } });
    expect(await usualStaff(template.id, day)).toBeNull();
  });

  it("move with the usual person, except days changed by hand", async () => {
    const [dave, sam] = [await makeEmployee("Dave"), await makeEmployee("Sam")];
    const { template, shiftOn } = await route([1, 2, 3, 4, 5]);
    const day = weekdayFrom(2);
    const wd = weekdayOf(day);
    await setStaffSlot(admin, template.id, wd, dave.id);
    const usual = await shiftOn(day, dave.id);
    const empty = await shiftOn(addDays(day, 7));
    const swapped = await shiftOn(addDays(day, 14), admin.id);
    const past = await shiftOn(addDays(day, -21), dave.id);

    expect(await setStaffSlot(admin, template.id, wd, sam.id)).toMatchObject({ ok: true, message: expect.stringContaining("2 upcoming shifts updated") });
    const staffOf = async (id: string) => (await db.shift.findUniqueOrThrow({ where: { id } })).staffId;
    expect(await staffOf(usual.id)).toBe(sam.id);
    expect(await staffOf(empty.id)).toBe(sam.id);
    expect(await staffOf(swapped.id)).toBe(admin.id);
    expect(await staffOf(past.id)).toBe(dave.id);
    // Only on days the shift type runs, and only staff or coordinators.
    expect(await setStaffSlot(admin, (await route([2])).template.id, 1, sam.id)).toMatchObject({ ok: false });
    expect(await setStaffSlot(admin, template.id, wd, (await makeVolunteer()).id)).toMatchObject({ ok: false });
    expect(await setStaffSlot(admin, template.id, wd, null)).toMatchObject({ ok: true });
    expect(await db.staffSlot.count()).toBe(0);
  });

  it("change for one day, and the crew are told who they are with", async () => {
    const [dave, sam] = [await makeEmployee("Dave"), await makeEmployee("Sam")];
    const { shiftOn } = await route([1, 2, 3, 4, 5]);
    const shift = await shiftOn(weekdayFrom(2), dave.id);
    const tony = await makeVolunteer({ firstName: "Tony", roles: ["DRIVERS_ASSISTANT"] });
    await db.assignment.create({ data: { shiftId: shift.id, volunteerId: tony.id, source: "REGULAR" } });

    expect(await setShiftStaff(admin, shift.id, sam.id)).toMatchObject({ ok: true, message: "Sam is the driver on this shift and has been told. 1 volunteer on it has been told." });
    expect((await db.shift.findUniqueOrThrow({ where: { id: shift.id } })).staffId).toBe(sam.id);
    const changed = await emailsOf("STAFF_CHANGED");
    expect(changed.map((e) => e.toEmail)).toEqual([tony.email]);
    expect(changed[0]?.body).toContain("Sam Staff");
    expect((await emailsOf("STAFF_ASSIGNED")).map((e) => e.toEmail)).toEqual([sam.email]);
    expect(await setShiftStaff(admin, shift.id, sam.id)).toEqual({ ok: true, message: "No change." });
    expect(await setShiftStaff(admin, shift.id, tony.id)).toMatchObject({ ok: false });
    expect(await setShiftStaff(admin, shift.id, null)).toMatchObject({ ok: true, message: expect.stringContaining("Nobody is down as the driver") });
  });

  it("come off their days when marked away", async () => {
    const dave = await makeEmployee("Dave");
    const { shiftOn } = await route([1, 2, 3, 4, 5]);
    const day = weekdayFrom(2);
    const away = await shiftOn(day, dave.id);
    const later = await shiftOn(addDays(day, 7), dave.id);
    const r = await recordAbsence(admin, { volunteerId: dave.id, startDate: day, endDate: day, reason: "SICK" });
    expect(r).toMatchObject({ ok: true, message: expect.stringContaining("Also taken off as staff") });
    expect((await db.shift.findUniqueOrThrow({ where: { id: away.id } })).staffId).toBeNull();
    expect((await db.shift.findUniqueOrThrow({ where: { id: later.id } })).staffId).toBe(dave.id);
    // Nothing in the past changes.
    expect(await releaseStaff(dave.id, addDays(todayISO(), -30), addDays(todayISO(), -1))).toEqual([]);
  });
});

describe("first aid and trainers", () => {
  it("records a first aid certificate, and checks the dates", async () => {
    const v = await makeVolunteer();
    const today = todayISO();
    expect(await setFirstAid(admin, v.id, { onISO: addDays(today, -30), expiresISO: addDays(today, 700) })).toEqual({ ok: true, message: "First aid certificate saved." });
    expect(await db.volunteer.findUniqueOrThrow({ where: { id: v.id } })).toMatchObject({ firstAidOn: isoToDate(addDays(today, -30)), firstAidExpiresOn: isoToDate(addDays(today, 700)) });
    expect(await setFirstAid(admin, v.id, { onISO: addDays(today, 1), expiresISO: null })).toMatchObject({ ok: false });
    expect(await setFirstAid(admin, v.id, { onISO: today, expiresISO: addDays(today, -1) })).toEqual({ ok: false, error: "The expiry must be after the date it was gained." });
    expect(await setFirstAid(admin, v.id, { onISO: null, expiresISO: null })).toEqual({ ok: true, message: "First aid certificate removed." });
    expect(await db.contactLog.count({ where: { volunteerId: v.id } })).toBe(2);
  });

  it("tells a session's trainer once", async () => {
    const kim = await makeEmployee("Kim");
    const mh = await db.trainingModule.create({ data: { code: "MH", name: "Manual Handling", description: "", requiredRoles: ["WAREHOUSE"], delivery: "IN_PERSON", order: 1 } });
    const session = await db.trainingSession.create({ data: { moduleId: mh.id, startsAt: new Date(Date.now() + 86_400_000), endsAt: new Date(Date.now() + 90_000_000), location: "Warehouse", capacity: 8 } });
    expect(await setSessionTrainer(admin, session.id, kim.id)).toEqual({ ok: true, message: "Kim is running this session and has been told." });
    expect(await setSessionTrainer(admin, session.id, null)).toEqual({ ok: true, message: "Trainer removed." });
    expect(await setSessionTrainer(admin, session.id, kim.id)).toEqual({ ok: true, message: "Kim is running this session." });
    expect(await emailsOf("SESSION_TRAINER")).toHaveLength(1);
    expect(await setSessionTrainer(admin, session.id, (await makeVolunteer()).id)).toMatchObject({ ok: false });
  });
});

describe("a harvest's site form", () => {
  async function harvest(days: number) {
    const t = await db.shiftTemplate.create({ data: { kind: "HARVEST", name: "Harvest", startTime: "09:00", endTime: "12:00", capacity: 8, needed: 2, weekdays: [] } });
    return db.shift.create({ data: { templateId: t.id, date: isoToDate(addDays(todayISO(), days)), startTime: "09:00", endTime: "12:00", capacity: 8, needed: 2, title: "Apple picking", location: "Loburn orchard", publishedAt: new Date() } });
  }
  const values = (over: Record<string, unknown> = {}) => ({
    status: "DRAFT",
    siteName: "Loburn orchard",
    visitedOn: todayISO(),
    completedBy: "Phillipa",
    reviewedBy: "",
    answers: { parking: { value: "By the gate.", check: "COMPLETED" }, knownHazards: { value: "A ditch.", check: "COMPLETED" } },
    contacts: [{ name: "Rob", role: "Owner", contact: "021 555 0142", location: "", description: "" }, { name: "", role: "", contact: "", location: "", description: "" }],
    glossary: [],
    ...over,
  });

  it("starts empty, saves, and drops blank contacts", async () => {
    const shift = await harvest(5);
    expect(await siteFormFor(shift.id, admin)).toMatchObject({ status: null, siteName: "Loburn orchard", completedBy: "Phillipa Test" });
    expect(await saveSiteForm(admin, shift.id, values())).toEqual({ ok: true, message: "Site form saved." });
    const form = await siteFormFor(shift.id, admin);
    expect(form).toMatchObject({ status: "DRAFT", contacts: [{ name: "Rob" }] });
    expect(form?.answers.parking).toEqual({ value: "By the gate.", check: "COMPLETED" });
    expect(await saveSiteForm(admin, shift.id, values({ answers: { notAQuestion: { value: "x", check: "COMPLETED" } } }))).toMatchObject({ ok: false });
  });

  it("can become the harvest's site induction while it is still to come", async () => {
    const shift = await harvest(5);
    expect(await saveSiteForm(admin, shift.id, values({ useForInduction: true }))).toEqual({ ok: true, message: "Site form saved and used for the site induction." });
    const induction = (await db.shift.findUniqueOrThrow({ where: { id: shift.id } })).siteInduction;
    expect(induction).toContain("Rob (Owner)");
    expect(induction).toContain("Parking: By the gate.");
    expect(await saveSiteForm(admin, shift.id, values({ useForInduction: true }))).toEqual({ ok: true, message: "Site form saved. The site induction already matches it." });
    const past = await harvest(-3);
    expect(await saveSiteForm(admin, past.id, values({ useForInduction: true }))).toMatchObject({ ok: true, message: expect.stringContaining("has passed") });
    expect((await db.shift.findUniqueOrThrow({ where: { id: past.id } })).siteInduction).toBeNull();
  });
});
