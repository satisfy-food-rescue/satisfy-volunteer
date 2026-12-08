// Regular slots: a volunteer's standing place on a shift type's weekday,
// every week, every second week, or once a month. Shared by the server
// (which puts slot holders on shifts) and the native app (which describes
// the slot), so both agree on which days a slot falls on.
import { addDays, daysBetween, monthEnd, weekdayOf, WEEKDAY_LONG, WEEKDAY_SHORT } from "./dates";
import type { RegularFrequency } from "./domain";

export type SlotPattern = {
  /** ISO weekday, 1 (Mon) .. 5 (Fri). */
  weekday: number;
  frequency: RegularFrequency;
  /** FORTNIGHTLY: a day the slot falls on, "YYYY-MM-DD". */
  startsOn: string | null;
  /** MONTHLY: 1 to 4, or 5 for the last such weekday of the month. */
  weekOfMonth: number | null;
};

/** The weeks of the month a monthly slot can fall on. */
export const WEEK_OF_MONTH_LABEL: Record<number, string> = { 1: "First", 2: "Second", 3: "Third", 4: "Fourth", 5: "Last" };

/** Whether the slot falls on this day. */
export function slotOccurs(slot: SlotPattern, iso: string): boolean {
  if (weekdayOf(iso) !== slot.weekday) return false;
  if (slot.frequency === "FORTNIGHTLY") return slot.startsOn === null || Math.abs(daysBetween(slot.startsOn, iso)) % 14 === 0;
  if (slot.frequency === "MONTHLY") {
    const day = Number(iso.slice(8));
    if (slot.weekOfMonth === 5) return addDays(iso, 7) > monthEnd(iso);
    return Math.ceil(day / 7) === (slot.weekOfMonth ?? 1);
  }
  return true;
}

/** "Tuesdays", "Every second Tuesday", "First Tuesday of the month". */
export function slotLabel(slot: SlotPattern): string {
  const day = WEEKDAY_LONG[slot.weekday] ?? "";
  if (slot.frequency === "FORTNIGHTLY") return `Every second ${day}`;
  if (slot.frequency === "MONTHLY") return `${WEEK_OF_MONTH_LABEL[slot.weekOfMonth ?? 1]} ${day} of the month`;
  return `${day}s`;
}

const ORDINAL_SHORT: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th" };

/** A short form for lists: "Tue", "Every 2nd Tue", "1st Tue", "Last Tue". */
export function slotShortLabel(slot: SlotPattern): string {
  const day = WEEKDAY_SHORT[slot.weekday] ?? "";
  if (slot.frequency === "FORTNIGHTLY") return `Every 2nd ${day}`;
  if (slot.frequency === "MONTHLY") return `${slot.weekOfMonth === 5 ? "Last" : `${ORDINAL_SHORT[slot.weekOfMonth ?? 1]}`} ${day}`;
  return day;
}
/** The next `count` days the slot falls on, from `fromISO` (included). */
export function nextOccurrences(slot: SlotPattern, fromISO: string, count: number): string[] {
  const days: string[] = [];
  // A monthly slot comes round within five weeks, so a year covers any count
  // asked for here.
  for (let d = fromISO, i = 0; days.length < count && i < 400; d = addDays(d, 1), i++) {
    if (slotOccurs(slot, d)) days.push(d);
  }
  return days;
}

/** The two days a fortnightly slot on this weekday could start from: this
 *  week's (or the next one, once it has passed) and the week after. Every
 *  other day the slot falls on follows from the one picked. */
export function fortnightStarts(weekday: number, todayISO: string): [string, string] {
  const first = addDays(todayISO, (weekday - weekdayOf(todayISO) + 7) % 7);
  return [first, addDays(first, 7)];
}
