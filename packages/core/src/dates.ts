// Calendar-date helpers, shared by the web app and the native app so both show
// dates the same way. Pure TypeScript with no imports. Dates are handled as
// "YYYY-MM-DD" strings or as Date objects at UTC midnight (what the DB stores).
// "Today" is read in Pacific/Auckland so the demo behaves the same wherever
// the server runs.

export const NZ_TZ = "Pacific/Auckland";
const DAY_MS = 86_400_000;

export function todayISO(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: NZ_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isoToDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function dateToISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return dateToISO(new Date(isoToDate(iso).getTime() + days * DAY_MS));
}

export function addMonths(iso: string, months: number): string {
  const d = isoToDate(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return dateToISO(d);
}

export function daysBetween(fromISO: string, toISO: string): number {
  return Math.round(
    (isoToDate(toISO).getTime() - isoToDate(fromISO).getTime()) / DAY_MS,
  );
}

/** How long from one day to another, in the largest units that read well:
 *  "2 years 3 months", "8 months", "3 weeks", "5 days", "less than a day". */
export function formatTenure(fromISO: string, toISO: string): string {
  const days = daysBetween(fromISO, toISO);
  if (days < 1) return "less than a day";
  let months = 0;
  while (addMonths(fromISO, months + 1) <= toISO) months++;
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (months >= 12) {
    const years = Math.floor(months / 12);
    const rest = months % 12;
    return rest ? `${plural(years, "year")} ${plural(rest, "month")}` : plural(years, "year");
  }
  if (months >= 1) return plural(months, "month");
  if (days >= 7) return plural(Math.floor(days / 7), "week");
  return plural(days, "day");
}

/** ISO weekday: 1 = Monday .. 7 = Sunday. */
export function weekdayOf(iso: string): number {
  const d = isoToDate(iso).getUTCDay();
  return d === 0 ? 7 : d;
}

export function isWeekday(iso: string): boolean {
  return weekdayOf(iso) <= 5;
}

/** Monday of the week containing `iso`. */
export function weekMonday(iso: string): string {
  return addDays(iso, 1 - weekdayOf(iso));
}

/** Monday..Friday for the week containing `iso`. */
export function workWeek(iso: string): string[] {
  const mon = weekMonday(iso);
  return [0, 1, 2, 3, 4].map((i) => addDays(mon, i));
}

export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function monthEnd(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return dateToISO(new Date(Date.UTC(y, m, 0)));
}

export const WEEKDAY_SHORT = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const WEEKDAY_LONG = [
  "",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const MONTH_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "Tue 6 Oct" */
export function formatDay(iso: string): string {
  const d = isoToDate(iso);
  return `${WEEKDAY_SHORT[weekdayOf(iso)]} ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
}

/** "Mon 5 Oct to Fri 9 Oct", or just "Mon 5 Oct" for a single day. */
export function formatDayRange(startISO: string, endISO: string): string {
  return startISO === endISO ? formatDay(startISO) : `${formatDay(startISO)} to ${formatDay(endISO)}`;
}

/** "Mon to Fri", "Mon to Wed, Fri", "Tue, Thu": ISO weekdays, with runs of
 *  three or more days shown as a range. */
export function formatWeekdays(weekdays: readonly number[]): string {
  const days = [...new Set(weekdays)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < days.length; ) {
    let j = i;
    while (j + 1 < days.length && days[j + 1] === days[j]! + 1) j++;
    if (j - i >= 2) parts.push(`${WEEKDAY_SHORT[days[i]!]} to ${WEEKDAY_SHORT[days[j]!]}`);
    else for (let k = i; k <= j; k++) parts.push(WEEKDAY_SHORT[days[k]!]!);
    i = j + 1;
  }
  return parts.join(", ");
}

/** The same duty on several days of one week reads once: "Mon to Fri ·
 *  8am - 11:30am · Driver help, driver" rather than five lines that differ
 *  only by the day. A duty on one day keeps its date ("Mon 7 Dec"). Groups
 *  keep the order of their first day. */
export function groupWeekDuties<T extends { iso: string; time: string; text: string }>(duties: readonly T[]): { key: string; days: string; time: string; text: string }[] {
  const groups = new Map<string, T[]>();
  for (const d of [...duties].sort((a, b) => a.iso.localeCompare(b.iso))) {
    const key = `${d.time}|${d.text}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  return [...groups.entries()].map(([key, list]) => ({
    key,
    days: list.length === 1 ? formatDay(list[0]!.iso) : formatWeekdays(list.map((d) => weekdayOf(d.iso))),
    time: list[0]!.time,
    text: list[0]!.text,
  }));
}

/** "6 Oct" */
export function formatDayShort(iso: string): string {
  const d = isoToDate(iso);
  return `${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
}

/** "Tuesday 6 October 2026" */
export function formatDayLong(iso: string): string {
  const d = isoToDate(iso);
  return `${WEEKDAY_LONG[weekdayOf(iso)]} ${d.getUTCDate()} ${MONTH_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "6 October 2026" */
export function formatDate(iso: string): string {
  const d = isoToDate(iso);
  return `${d.getUTCDate()} ${MONTH_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "October 2026" */
export function formatMonth(iso: string): string {
  const d = isoToDate(iso);
  return `${MONTH_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "Oct" */
export function formatMonthShort(iso: string): string {
  return MONTH_SHORT[isoToDate(iso).getUTCMonth()];
}

/** "9:00am" */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h < 12 ? "am" : "pm";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hour}${suffix}` : `${hour}:${String(m).padStart(2, "0")}${suffix}`;
}

/** "9am - 12pm" */
export function formatTimeRange(start: string, end: string): string {
  return `${formatTime(start)} - ${formatTime(end)}`;
}

export function durationHours(start: string, end: string): number {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return (eh * 60 + em - (sh * 60 + sm)) / 60;
}

/** Relative day label: "Today", "Tomorrow", else "Tue 6 Oct". */
export function relativeDay(iso: string, today: string): string {
  const diff = daysBetween(today, iso);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return formatDay(iso);
}

/** "in 12 days", "3 days ago", "today" */
export function relativeDays(iso: string, today: string): string {
  const diff = daysBetween(today, iso);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  if (diff > 0) return `in ${diff} days`;
  return `${-diff} days ago`;
}

/** Wall-clock time of an instant in NZ, as "HH:MM" (24-hour), for
 *  formatTime. */
export function nzClock(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-NZ", { timeZone: NZ_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("hour")}:${get("minute")}`;
}

/** Instant formatting in NZ time: "Tue 6 Oct, 10:30am", or "Tue 6 Oct, 10am"
 *  on the hour, matching shift times. */
export function formatInstant(d: Date): string {
  return `${formatDay(instantToISO(d))}, ${formatInstantTime(d)}`;
}

/** Time only in NZ time: "10:30am", or "10am" on the hour. */
export function formatInstantTime(d: Date): string {
  return formatTime(nzClock(d));
}

/** "Wed 21 Oct, 10am - 11:30am", for sessions with a start and an end. */
export function formatInstantRange(start: Date, end: Date): string {
  return `${formatDay(instantToISO(start))}, ${formatTimeRange(nzClock(start), nzClock(end))}`;
}

/** Calendar date (NZ) of an instant. */
export function instantToISO(d: Date): string {
  return todayISO(d);
}

/** Build an instant from an NZ calendar date and wall-clock time (DST-aware). */
export function nzInstant(iso: string, hhmm: string): Date {
  const [h, mi] = hhmm.split(":").map(Number);
  const guess = isoToDate(iso).getTime() + (h * 60 + mi) * 60_000;
  const offset = (at: Date) => {
    const p = new Intl.DateTimeFormat("en-US", {
      timeZone: NZ_TZ,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(at);
    const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
    return (
      Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute")) -
      at.getTime()
    );
  };
  const o1 = offset(new Date(guess));
  let result = new Date(guess - o1);
  const o2 = offset(result);
  if (o2 !== o1) result = new Date(guess - o2);
  return result;
}

/** Whether a shift on `iso` ending at `end` ("HH:MM") is over, at NZ wall
 *  clock `clock` on `today`: a day gone by, or today once its end time has
 *  passed. */
export function shiftEnded(iso: string, end: string, today: string, clock: string): boolean {
  return iso < today || (iso === today && end <= clock);
}
