// Marking who turned up to a harvest from a phone. Harvests happen off site,
// away from a laptop, so the harvest's lead (picked per harvest by a
// coordinator) and the coordinators mark attendance in the volunteer app or
// the website, from the day of the harvest until ATTENDANCE_DAYS_AFTER days
// later. Coordinators can always change it in the admin.
import type { Volunteer } from "@/generated/prisma/client";
import { ATTENDANCE_DAYS_AFTER, LEAD_DAYS_AHEAD } from "@satisfy/core/domain";
import { addDays, daysBetween, isoToDate } from "./dates";
import { db } from "./db";
import { decorateShift, shiftInclude, type ShiftView } from "./roster";

type Who = Pick<Volunteer, "id" | "role">;

export function leadsShift(me: Pick<Volunteer, "id">, view: ShiftView): boolean {
  return view.shift.leadId === me.id;
}

/** "before": the crew can be seen but not marked yet. */
export type AttendanceWindow = "before" | "open" | "closed";

export function attendanceWindow(view: ShiftView, today: string): AttendanceWindow {
  if (view.iso > today) return "before";
  return daysBetween(view.iso, today) <= ATTENDANCE_DAYS_AFTER ? "open" : "closed";
}

/** The lead and the coordinators see a published harvest's crew, with phone
 *  numbers, which other volunteers never do. */
export function canSeeAttendance(me: Who, view: ShiftView): boolean {
  return view.kind === "HARVEST" && view.shift.status === "SCHEDULED" && (me.role === "ADMIN" || leadsShift(me, view));
}

export function canMarkAttendance(me: Who, view: ShiftView, today: string): boolean {
  return canSeeAttendance(me, view) && attendanceWindow(view, today) === "open";
}

/** The harvests someone can take attendance for, soonest first: for a lead,
 *  the ones they lead; for coordinators, every harvest. From
 *  ATTENDANCE_DAYS_AFTER days ago to LEAD_DAYS_AHEAD days ahead. */
export async function attendanceShifts(me: Who, today: string): Promise<ShiftView[]> {
  const shifts = await db.shift.findMany({
    where: {
      status: "SCHEDULED",
      template: { kind: "HARVEST" },
      date: { gte: isoToDate(addDays(today, -ATTENDANCE_DAYS_AFTER)), lte: isoToDate(addDays(today, LEAD_DAYS_AHEAD)) },
      ...(me.role === "ADMIN" ? {} : { leadId: me.id }),
    },
    include: shiftInclude,
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
  return shifts.map(decorateShift);
}

/** How many on the crew are still to mark. */
export function unmarked(view: ShiftView): number {
  return view.confirmed.filter((a) => a.status === "CONFIRMED").length;
}

/** Whether to offer Harvest attendance: coordinators always; a volunteer
 *  while they lead a harvest in the window. */
export async function offersAttendance(me: Who, today: string): Promise<boolean> {
  if (me.role === "ADMIN") return true;
  const led = await db.shift.count({
    where: { leadId: me.id, status: "SCHEDULED", date: { gte: isoToDate(addDays(today, -ATTENDANCE_DAYS_AFTER)), lte: isoToDate(addDays(today, LEAD_DAYS_AHEAD)) } },
  });
  return led > 0;
}

/** For a lead's home screen: a harvest they lead that is on today or still
 *  has people to mark, today's first. */
export async function harvestToMark(me: Pick<Volunteer, "id">, today: string): Promise<ShiftView | null> {
  const shifts = await db.shift.findMany({
    where: { leadId: me.id, status: "SCHEDULED", template: { kind: "HARVEST" }, date: { gte: isoToDate(addDays(today, -ATTENDANCE_DAYS_AFTER)), lte: isoToDate(today) } },
    include: shiftInclude,
    orderBy: [{ date: "desc" }, { startTime: "asc" }],
  });
  return shifts.map(decorateShift).find((v) => v.iso === today || unmarked(v) > 0) ?? null;
}
