import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { addDays, isoToDate, todayISO, weekdayOf } from "@/lib/dates";
import { rosterRegulars } from "@/lib/regulars";
import { makeVolunteer, resetDb } from "./helpers";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// The admin actions check for a signed-in coordinator first.
const signedIn: { admin: Volunteer | null } = { admin: null };
vi.mock("@/lib/session", () => ({ requireAdmin: async () => signedIn.admin }));

const { addRegularSlot, removeRegularSlot, saveShift } = await import("@/app/admin/actions");

/** The next date on this ISO weekday, at least a day away. */
function next(weekday: number) {
  let d = addDays(todayISO(), 1);
  while (weekdayOf(d) !== weekday) d = addDays(d, 1);
  return d;
}

describe("regular slots", () => {
  beforeEach(async () => {
    await resetDb();
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    signedIn.admin = await makeVolunteer({ firstName: "Phillipa", role: "ADMIN" });
  });
  afterEach(() => vi.restoreAllMocks());

  const warehouse = () => db.shiftTemplate.create({ data: { kind: "WAREHOUSE", name: "Warehouse sorting (AM)", startTime: "09:00", endTime: "12:00", capacity: 2, needed: 2, weekdays: [1, 2, 3, 4, 5] } });

  it("puts slot holders on a weekly shift, unless they are away, busy that day, or it is full", async () => {
    const t = await warehouse();
    const wednesday = next(3);
    const [ann, ben, cat, dan] = await Promise.all(["Ann", "Ben", "Cat", "Dan"].map((firstName) => makeVolunteer({ firstName })));
    for (const v of [ann, ben, cat, dan]) await db.regularSlot.create({ data: { volunteerId: v.id, templateId: t.id, weekday: 3 } });
    await db.absence.create({ data: { volunteerId: ben.id, startDate: isoToDate(wednesday), endDate: isoToDate(wednesday), reason: "HOLIDAY" } });
    const other = await db.shift.create({ data: { templateId: (await warehouse()).id, date: isoToDate(wednesday), startTime: "13:00", endTime: "15:00", capacity: 4, needed: 1 } });
    await db.assignment.create({ data: { shiftId: other.id, volunteerId: cat.id, source: "BOOKED" } });
    const shift = await db.shift.create({ data: { templateId: t.id, date: isoToDate(wednesday), startTime: "09:00", endTime: "12:00", capacity: 1, needed: 1 } });

    const r = await db.$transaction((tx) => rosterRegulars(tx, shift.id));
    expect(r.added).toBe(1);
    expect(r.skipped.sort()).toEqual(["away", "busy", "full"]);
    expect((await db.assignment.findMany({ where: { shiftId: shift.id } })).map((a) => [a.volunteerId, a.source])).toEqual([[ann.id, "REGULAR"]]);
  });

  it("adds the regulars when a weekly shift is added by hand and published, never to a draft", async () => {
    const t = await warehouse();
    const tuesday = next(2);
    const ann = await makeVolunteer({ firstName: "Ann" });
    await db.regularSlot.create({ data: { volunteerId: ann.id, templateId: t.id, weekday: 2 } });
    const form = { templateId: t.id, date: tuesday, startTime: "09:00", endTime: "12:00", title: "", location: "", notes: "", siteInduction: "", siteInductionUrl: "", capacity: 4, needed: 2, callout: false };

    const draft = await saveShift({ ...form, publish: false });
    expect(await db.assignment.count({ where: { shiftId: draft.id } })).toBe(0);
    const published = await saveShift({ ...form, id: draft.id, publish: true });
    expect(published).toMatchObject({ ok: true, message: expect.stringContaining("1 regular is on it") });
    expect(await db.assignment.findFirst({ where: { shiftId: draft.id } })).toMatchObject({ volunteerId: ann.id, source: "REGULAR", status: "CONFIRMED" });
  });

  it("puts a new slot on the upcoming shifts, and takes them off when it ends", async () => {
    const t = await warehouse();
    const thursdays = [next(4), addDays(next(4), 7)];
    const shifts = await Promise.all(thursdays.map((iso) => db.shift.create({ data: { templateId: t.id, date: isoToDate(iso), startTime: "09:00", endTime: "12:00", capacity: 2, needed: 1 } })));
    const friday = await db.shift.create({ data: { templateId: t.id, date: isoToDate(next(5)), startTime: "09:00", endTime: "12:00", capacity: 2, needed: 1 } });
    const harvester = await makeVolunteer({ firstName: "Hana", roles: ["HARVEST"] });
    expect(await addRegularSlot({ volunteerId: harvester.id, templateId: t.id, weekday: 4 })).toMatchObject({ ok: false, error: "Give Hana the warehouse sorting role first." });

    const tony = await makeVolunteer({ firstName: "Tony" });
    expect(await addRegularSlot({ volunteerId: tony.id, templateId: t.id, weekday: 6 })).toMatchObject({ ok: false });
    expect(await addRegularSlot({ volunteerId: tony.id, templateId: t.id, weekday: 4 })).toMatchObject({ ok: true, message: expect.stringContaining("Tony is on the 2 Thursday shifts") });
    expect(await db.assignment.count({ where: { volunteerId: tony.id, source: "REGULAR", status: "CONFIRMED", shiftId: { in: shifts.map((s) => s.id) } } })).toBe(2);
    expect(await db.assignment.count({ where: { shiftId: friday.id } })).toBe(0);
    expect((await db.volunteer.findUniqueOrThrow({ where: { id: tony.id } })).isRegular).toBe(true);

    const slot = await db.regularSlot.findFirstOrThrow({ where: { volunteerId: tony.id } });
    expect(await removeRegularSlot(slot.id)).toMatchObject({ ok: true, message: expect.stringContaining("off 2 upcoming shifts") });
    expect(await db.assignment.count({ where: { volunteerId: tony.id, status: "CONFIRMED" } })).toBe(0);
    expect((await db.volunteer.findUniqueOrThrow({ where: { id: tony.id } })).isRegular).toBe(false);
    expect(await db.contactLog.count({ where: { volunteerId: tony.id, kind: "PROFILE_UPDATED" } })).toBe(2);
  });
});
