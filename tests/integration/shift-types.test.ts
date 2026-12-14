import { beforeEach, describe, expect, it } from "vitest";
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { addDays, isoToDate, todayISO, weekdayOf } from "@/lib/dates";
import { updateShiftType, type ShiftTypeInput } from "@/lib/shift-types";
import { setStaffSlot } from "@/lib/staff";
import { shiftById } from "@/lib/roster";
import { makeVolunteer, resetDb } from "./helpers";

let admin: Volunteer;
beforeEach(async () => {
  await resetDb();
  admin = await makeVolunteer({ firstName: "Phillipa", role: "ADMIN" });
});

/** The next date, from tomorrow, on an ISO weekday. */
function next(weekday: number): string {
  let d = addDays(todayISO(), 1);
  while (weekdayOf(d) !== weekday) d = addDays(d, 1);
  return d;
}

const employee = (firstName: string) => db.volunteer.create({ data: { firstName, lastName: "Staff", email: `${firstName.toLowerCase()}@staff.example.org`, role: "STAFF", roles: ["STAFF"] } });

/** Driver help on Hurunui, a route driven by a volunteer, on Tue and Thu. */
async function hurunui() {
  const route = await db.route.create({ data: { name: "Hurunui", area: "Hurunui", isVolunteerDriven: true } });
  const t = await db.shiftTemplate.create({ data: { kind: "DRIVERS_ASSISTANT", name: "Driver help: Hurunui", routeId: route.id, startTime: "08:00", endTime: "12:30", capacity: 1, needed: 1, weekdays: [2, 4], workingWith: "the volunteer driver on the day", lastMinuteHours: 72, escalateHours: 36 } });
  const form: ShiftTypeInput = { id: t.id, name: t.name, routeId: t.routeId, workingWith: t.workingWith!, startTime: t.startTime, endTime: t.endTime, capacity: 1, needed: 1, weekdays: t.weekdays, lastMinuteHours: 72, escalateHours: 36 };
  const shiftOn = (iso: string) => db.shift.create({ data: { templateId: t.id, date: isoToDate(iso), startTime: t.startTime, endTime: t.endTime, capacity: 1, needed: 1, publishedAt: new Date() } });
  return { t, form, shiftOn };
}

describe("the days a shift type runs", () => {
  it("adds and drops days, with the usual driver of a day that goes", async () => {
    const { t, form, shiftOn } = await hurunui();
    const [dave, sam] = [await employee("Dave"), await employee("Sam")];
    await setStaffSlot(admin, t.id, 2, dave.id);
    await setStaffSlot(admin, t.id, 4, sam.id);
    const thursday = await shiftOn(next(4));

    const r = await updateShiftType({ ...form, weekdays: [5, 2] });
    expect(r).toEqual({ ok: true, message: "Shift type saved. 1 shift is still on the roster for Thu: cancel any that are not going ahead. Add the Fri shifts from the roster's bulk scheduler." });
    expect((await db.shiftTemplate.findUniqueOrThrow({ where: { id: t.id } })).weekdays).toEqual([2, 5]);
    expect(await db.staffSlot.findMany({ where: { templateId: t.id }, select: { weekday: true, staffId: true } })).toEqual([{ weekday: 2, staffId: dave.id }]);
    expect((await db.shift.findUniqueOrThrow({ where: { id: thursday.id } })).status).toBe("SCHEDULED");
    // The new day takes a usual driver of its own.
    expect(await setStaffSlot(admin, t.id, 5, sam.id)).toMatchObject({ ok: true });
  });

  it("keeps a day someone has a regular slot on", async () => {
    const { t, form } = await hurunui();
    const margaret = await makeVolunteer({ firstName: "Margaret", roles: ["DRIVERS_ASSISTANT"] });
    await db.regularSlot.create({ data: { volunteerId: margaret.id, templateId: t.id, weekday: 4 } });
    expect(await updateShiftType({ ...form, weekdays: [2] })).toMatchObject({ ok: false, error: expect.stringMatching(/^Margaret.*\(Thursday\) has a regular slot on a day you are taking off\./) });
    expect((await db.shiftTemplate.findUniqueOrThrow({ where: { id: t.id } })).weekdays).toEqual([2, 4]);
    expect(await updateShiftType({ ...form, weekdays: [1, 4] })).toMatchObject({ ok: true });
  });

  it("needs a day, except for harvests", async () => {
    const { form } = await hurunui();
    expect(await updateShiftType({ ...form, weekdays: [] })).toEqual({ ok: false, error: "Pick the days it runs on." });
    const h = await db.shiftTemplate.create({ data: { kind: "HARVEST", name: "Harvest", startTime: "09:00", endTime: "12:00", capacity: 8, needed: 5, weekdays: [] } });
    expect(await updateShiftType({ ...form, id: h.id, name: "Harvest", weekdays: [1] })).toMatchObject({ ok: true });
    expect((await db.shiftTemplate.findUniqueOrThrow({ where: { id: h.id } })).weekdays).toEqual([]);
  });
});

describe("a driver on a volunteer-driven route", () => {
  it("is shown when picked, and not missed when not", async () => {
    const { t, shiftOn } = await hurunui();
    const [tue, thu] = [await shiftOn(next(2)), await shiftOn(next(4))];
    const dave = await employee("Dave");
    expect(await setStaffSlot(admin, t.id, 2, dave.id)).toMatchObject({ ok: true, message: expect.stringContaining("1 upcoming shift updated") });
    expect(await shiftById(tue.id)).toMatchObject({ workingWith: "Dave Staff (driver)", staffMissing: false });
    expect(await shiftById(thu.id)).toMatchObject({ workingWith: "the volunteer driver on the day", staffMissing: false });
  });
});
