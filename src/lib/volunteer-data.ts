import type { Volunteer } from "@/generated/prisma/client";
import type { SameDayShift } from "@satisfy/core/api";
import { db } from "./db";
import { addDays, dateToISO, durationHours, isoToDate, nzClock, todayISO } from "./dates";
import { eligibilityFor, moduleStatuses, trainingSummary, type ModuleStatus } from "./training";
import { inductionFor } from "./induction-data";
import { decorateShift, gapsBetween, shiftInclude, shiftName, type ShiftView } from "./roster";
import { shiftAction, type ShiftContext, type ShiftMoment } from "./mobile-api/shifts";

/** The volunteer's training and induction: what the booking gate and the
 *  training pages read. */
export async function trainingContext(volunteer: Volunteer, today = todayISO()) {
  const [modules, records, induction] = await Promise.all([
    db.trainingModule.findMany({ orderBy: { order: "asc" } }),
    db.trainingRecord.findMany({ where: { volunteerId: volunteer.id } }),
    inductionFor(volunteer, today),
  ]);
  const statuses: ModuleStatus[] = moduleStatuses(volunteer, modules, records, today);
  return { modules, records, statuses, summary: trainingSummary(statuses), induction };
}

/** Open gaps in the next four weeks, as the Cover tab lists them: every gap
 *  except those the volunteer's own absence caused, including any locked to
 *  them by role or training. */
export async function coverGaps(volunteerId: string, today = todayISO()): Promise<ShiftView[]> {
  const gaps = await gapsBetween(today, addDays(today, 28));
  return gaps.filter((g) => !g.released.some((r) => r.volunteerId === volunteerId));
}

/** The gaps the volunteer could take right now, where their button would say
 *  "I can cover this". The Cover badge and the home cover card count these,
 *  so neither nags about shifts that are locked to them or on a day they
 *  are already on. */
export function coverableGaps(gaps: ShiftView[], ctx: ShiftContext): ShiftView[] {
  return gaps.filter((g) => {
    const action = shiftAction(g, ctx.me.id, eligibilityFor(ctx.me, g.kind, ctx.statuses, ctx.induction), ctx);
    return action.kind === "BOOK" && !action.sameDay;
  });
}

/** A place someone still holds on a shift: booked, or signed in on the day
 *  and not yet signed out (`onSite` in attendance.ts). A coordinator's
 *  "attended" tick sets no sign-in time, so that place is done. */
const holding = (volunteerId: string) => ({ volunteerId, OR: [{ status: "CONFIRMED" as const }, { status: "ATTENDED" as const, signedInAt: { not: null }, signedOutAt: null }] });

/** Booked shifts from today, including one they have been signed in to and
 *  not yet out of, so a harvest stays on Home while they are on site. */
export async function myUpcomingShifts(volunteerId: string, today = todayISO(), days = 60): Promise<ShiftView[]> {
  const shifts = await db.shift.findMany({
    where: {
      date: { gte: isoToDate(today), lte: isoToDate(addDays(today, days)) },
      status: "SCHEDULED",
      assignments: { some: holding(volunteerId) },
    },
    include: shiftInclude,
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
  return shifts.map(decorateShift);
}

/** Published harvests from today on, soonest first. */
export async function upcomingHarvests(today = todayISO()): Promise<ShiftView[]> {
  const shifts = await db.shift.findMany({
    where: { date: { gte: isoToDate(today) }, status: "SCHEDULED", template: { kind: "HARVEST" } },
    include: shiftInclude,
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
  return shifts.map(decorateShift);
}

export async function myRegularSlots(volunteerId: string) {
  return db.regularSlot.findMany({
    where: { volunteerId },
    include: { template: { include: { route: true } } },
    orderBy: [{ weekday: "asc" }],
  });
}

export async function myAbsences(volunteerId: string, today = todayISO()) {
  return db.absence.findMany({
    where: { volunteerId, endDate: { gte: isoToDate(addDays(today, -1)) } },
    include: { releasedAssignments: { include: { shift: { include: { template: true } } } } },
    orderBy: { startDate: "asc" },
  });
}

/** What the volunteer has given over the past year, from marked attendance:
 *  the recognition panel on the home screen. */
export async function myYear(volunteerId: string, today = todayISO()) {
  const attended = await db.assignment.findMany({
    where: { volunteerId, status: "ATTENDED", shift: { date: { gte: isoToDate(addDays(today, -365)), lt: isoToDate(today) } } },
    include: { shift: { select: { startTime: true, endTime: true } } },
  });
  return {
    shifts: attended.length,
    hours: Math.round(attended.reduce((n, a) => n + durationHours(a.shift.startTime, a.shift.endTime), 0)),
  };
}

/** The volunteer's own shifts from today, one per day (the booking rules
 *  allow one a day), to say which one a shift would clash with. */
export type MyDays = ReadonlyMap<string, SameDayShift>;

export async function myShiftDays(volunteerId: string, today: string): Promise<MyDays> {
  const rows = await db.assignment.findMany({
    where: { volunteerId, status: { in: ["CONFIRMED", "ATTENDED"] }, shift: { date: { gte: isoToDate(today) }, status: "SCHEDULED" } },
    select: { shift: { select: { id: true, date: true, title: true, template: { select: { name: true } } } } },
    orderBy: { shift: { startTime: "asc" } },
  });
  const days = new Map<string, SameDayShift>();
  for (const { shift } of rows) {
    const iso = dateToISO(shift.date);
    if (!days.has(iso)) days.set(iso, { id: shift.id, name: shiftName(shift) });
  }
  return days;
}

/** Now, for working out shift actions: the NZ wall clock on `today` and the
 *  volunteer's own shifts by day. */
export async function shiftMoment(volunteerId: string, today: string): Promise<ShiftMoment> {
  return { today, clock: nzClock(new Date()), myDays: await myShiftDays(volunteerId, today) };
}
