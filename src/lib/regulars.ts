import "server-only";
// Regular slots: a volunteer's standing place on a shift type, which a
// coordinator sets from the volunteer's profile: every week, every second
// week, or one week of the month (see @satisfy/core/slots). Every published
// shift of that type on a day the slot falls on puts its holders on it,
// whether the shift came from the bulk scheduler or was added one at a time,
// and a slot added later joins the shifts already on the roster.
import { slotOccurs, type SlotPattern } from "@satisfy/core/slots";
import type { Prisma, RegularSlot } from "@/generated/prisma/client";
import { db } from "./db";
import { dateToISO, isoToDate, nzInstant, todayISO, weekdayOf } from "./dates";
import { isAdHocKind } from "./domain";

type Tx = Prisma.TransactionClient;

/** A stored slot as the pattern @satisfy/core/slots works with. */
export function patternOf(slot: Pick<RegularSlot, "weekday" | "frequency" | "startsOn" | "weekOfMonth">): SlotPattern {
  return { weekday: slot.weekday, frequency: slot.frequency, startsOn: slot.startsOn ? dateToISO(slot.startsOn) : null, weekOfMonth: slot.weekOfMonth };
}

/** Why a slot holder was not put on a shift. */
export type RegularSkip = "away" | "busy" | "full";

/** Puts the slot holders for this shift's type and day on it, as REGULAR
 *  assignments, up to its capacity: active volunteers who are not already on
 *  it, not away that day and not on another shift that day. Harvests have no
 *  regulars. Returns how many were added and why anyone was left off. */
export async function rosterRegulars(tx: Tx, shiftId: string): Promise<{ added: number; skipped: RegularSkip[] }> {
  const shift = await tx.shift.findUniqueOrThrow({ where: { id: shiftId }, include: { template: true, assignments: true } });
  if (shift.status !== "SCHEDULED" || isAdHocKind(shift.template.kind)) return { added: 0, skipped: [] };
  const iso = dateToISO(shift.date);
  const slots = (
    await tx.regularSlot.findMany({
      where: { templateId: shift.templateId, weekday: weekdayOf(iso), volunteer: { status: "ACTIVE" } },
      orderBy: { id: "asc" },
    })
  ).filter((slot) => slotOccurs(patternOf(slot), iso));
  let filled = shift.assignments.filter((a) => a.status === "CONFIRMED" || a.status === "ATTENDED" || a.status === "NO_SHOW").length;
  let added = 0;
  const skipped: RegularSkip[] = [];
  for (const slot of slots) {
    if (shift.assignments.some((a) => a.volunteerId === slot.volunteerId)) continue;
    const reason = await skipReason(tx, slot.volunteerId, shift.date, shift.id);
    if (reason) skipped.push(reason);
    else if (filled >= shift.capacity) skipped.push("full");
    else {
      await tx.assignment.create({ data: { shiftId: shift.id, volunteerId: slot.volunteerId, source: "REGULAR", status: "CONFIRMED" } });
      filled++;
      added++;
    }
  }
  return { added, skipped };
}

async function skipReason(tx: Tx, volunteerId: string, date: Date, shiftId: string): Promise<RegularSkip | null> {
  const away = await tx.absence.findFirst({ where: { volunteerId, startDate: { lte: date }, endDate: { gte: date } }, select: { id: true } });
  if (away) return "away";
  const busy = await tx.assignment.findFirst({
    where: { volunteerId, shiftId: { not: shiftId }, status: { in: ["CONFIRMED", "ATTENDED"] }, shift: { date, status: "SCHEDULED" } },
    select: { id: true },
  });
  return busy ? "busy" : null;
}

/** A shift that has not started yet, so a slot can still join or leave it. */
export function notStarted(shift: { date: Date; startTime: string }, now = new Date()): boolean {
  return nzInstant(dateToISO(shift.date), shift.startTime) > now;
}

/** Puts one volunteer's new slot onto the shifts already on the roster for
 *  that type, on days it falls on, that have not started yet. */
export async function joinUpcomingShifts(volunteerId: string, templateId: string, pattern: SlotPattern): Promise<{ added: number; skipped: RegularSkip[] }> {
  const shifts = (await db.shift.findMany({ where: { templateId, status: "SCHEDULED", date: { gte: isoToDate(todayISO()) } }, select: { id: true, date: true, startTime: true }, orderBy: { date: "asc" } })).filter((s) => notStarted(s));
  let added = 0;
  const skipped: RegularSkip[] = [];
  for (const s of shifts.filter((x) => slotOccurs(pattern, dateToISO(x.date)))) {
    const r = await db.$transaction(async (tx) => {
      const already = await tx.assignment.findFirst({ where: { shiftId: s.id, volunteerId }, select: { status: true } });
      if (already) return null;
      const reason = await skipReason(tx, volunteerId, s.date, s.id);
      if (reason) return reason;
      const shift = await tx.shift.findUniqueOrThrow({ where: { id: s.id }, include: { assignments: { where: { status: { in: ["CONFIRMED", "ATTENDED", "NO_SHOW"] } }, select: { id: true } } } });
      if (shift.assignments.length >= shift.capacity) return "full" as const;
      await tx.assignment.create({ data: { shiftId: s.id, volunteerId, source: "REGULAR", status: "CONFIRMED" } });
      return "added" as const;
    });
    if (r === "added") added++;
    else if (r) skipped.push(r);
  }
  return { added, skipped };
}

/** Why some upcoming shifts were left out, for the coordinator: "1 is while
 *  they are away and 2 are already full". Empty when none were. */
export function skippedShifts(skipped: readonly RegularSkip[]): string {
  const n = (k: RegularSkip) => skipped.filter((s) => s === k).length;
  const verb = (count: number) => (count === 1 ? "is" : "are");
  const parts = [
    n("away") > 0 && `${n("away")} ${verb(n("away"))} while they are away`,
    n("busy") > 0 && `${n("busy")} ${verb(n("busy"))} on a day they already have a shift`,
    n("full") > 0 && `${n("full")} ${verb(n("full"))} already full`,
  ].filter((p): p is string => Boolean(p));
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
