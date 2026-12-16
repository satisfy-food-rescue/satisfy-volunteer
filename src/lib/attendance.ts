// Marking who turned up to a harvest from a phone. Harvests happen off site,
// away from a laptop, so the harvest's lead (picked per harvest by a
// coordinator) and the coordinators mark attendance in the volunteer app or
// the website, from the day of the harvest until ATTENDANCE_DAYS_AFTER days
// later. Coordinators can always change it in the admin.
import type { Volunteer } from "@/generated/prisma/client";
import type { MyPlace } from "@satisfy/core/api";
import { ATTENDANCE_DAYS_AFTER, LEAD_DAYS_AHEAD } from "@satisfy/core/domain";
import { addDays, daysBetween, isoToDate } from "./dates";
import { fullName } from "./domain";
import { db } from "./db";
import { decorateShift, shiftInclude, type ShiftView } from "./roster";

type Who = Pick<Volunteer, "id" | "role">;

export function leadsShift(me: Pick<Volunteer, "id">, view: ShiftView): boolean {
  return view.shift.leadId === me.id;
}

type OnTheDay = { status: string; signedInAt: Date | null; signedOutAt: Date | null };

/** Signed in on the day and not yet out. A coordinator marking someone
 *  attended sets no sign-in time, so that place is done, not on site. */
export function onSite(a: OnTheDay): boolean {
  return a.status === "ATTENDED" && a.signedInAt !== null && a.signedOutAt === null;
}

/** Where someone is with their place on a shift: only a BOOKED place can
 *  still be cancelled. */
export function placeOf(a: OnTheDay): MyPlace {
  if (a.status === "ATTENDED") return a.signedOutAt ? "SIGNED_OUT" : a.signedInAt ? "SIGNED_IN" : "ATTENDED";
  return a.status === "NO_SHOW" ? "NO_SHOW" : "BOOKED";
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

/** What can be recorded for someone on the crew. CONFIRMED clears it;
 *  SIGNED_OUT says they have left the site. */
export type AttendanceMark = "ATTENDED" | "NO_SHOW" | "CONFIRMED" | "SIGNED_OUT";

type Times = { status: string; signedInAt: Date | null; signedOutAt: Date | null };

/** The change a mark makes, or null when it cannot be made. Times are only
 *  stamped on the day of the harvest: marking afterwards records who turned
 *  up, not when. Marking someone attended again after signing them out puts
 *  them back on site. */
export function attendanceChange(mark: AttendanceMark, current: Times, onTheDay: boolean, now = new Date()) {
  if (mark === "SIGNED_OUT") {
    if (!onTheDay || current.status !== "ATTENDED") return null;
    return { status: "ATTENDED" as const, signedOutAt: current.signedOutAt ?? now };
  }
  if (mark === "ATTENDED") return { status: mark, signedInAt: current.signedInAt ?? (onTheDay ? now : null), signedOutAt: onTheDay ? null : current.signedOutAt };
  return { status: mark, signedInAt: null, signedOutAt: null };
}

/** Where the crew are on the day, for an emergency head count. */
export function headCount(view: ShiftView) {
  const attended = view.confirmed.filter((a) => a.status === "ATTENDED");
  return {
    onSite: attended.filter((a) => !a.signedOutAt).length,
    signedOut: attended.filter((a) => a.signedOutAt).length,
    toMark: unmarked(view),
  };
}

/** The harvest lead's name, for the pickers signed up. Other pickers' names
 *  stay private; the lead is who they report to. */
export function leadNameFor(view: ShiftView, volunteerId: string): string | null {
  const lead = view.shift.lead;
  if (view.kind !== "HARVEST" || !lead || lead.id === volunteerId) return null;
  return view.confirmed.some((a) => a.volunteerId === volunteerId) ? fullName(lead) : null;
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
