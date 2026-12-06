// Harvest figures for Admin > Reports: the last twelve months, month by month,
// and a spreadsheet of who was at each harvest and when.
import { toCsv } from "./csv";
import { db } from "./db";
import { addDays, addMonths, dateToISO, durationHours, formatInstantTime, isoToDate, monthStart } from "./dates";
import { fullName } from "./domain";

export const HARVEST_REPORT_MONTHS = 12;

function harvestsSince(today: string) {
  const from = addMonths(monthStart(today), 1 - HARVEST_REPORT_MONTHS);
  return db.shift.findMany({
    where: { status: "SCHEDULED", template: { kind: "HARVEST" }, date: { gte: isoToDate(from), lte: isoToDate(today) } },
    include: { template: true, lead: true, assignments: { where: { status: { in: ["CONFIRMED", "ATTENDED", "NO_SHOW"] } }, include: { volunteer: true } } },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
}

export async function harvestReport(today: string) {
  // Today's harvest counts once someone has been marked at it.
  const shifts = (await harvestsSince(today)).filter((s) => dateToISO(s.date) <= addDays(today, -1) || s.assignments.some((a) => a.status !== "CONFIRMED"));
  const first = addMonths(monthStart(today), 1 - HARVEST_REPORT_MONTHS);
  const months = Array.from({ length: HARVEST_REPORT_MONTHS }, (_, i) => {
    const m = addMonths(first, i);
    const rows = shifts.filter((s) => dateToISO(s.date).slice(0, 7) === m.slice(0, 7));
    const attended = rows.flatMap((s) => s.assignments.filter((a) => a.status === "ATTENDED").map((a) => ({ id: a.volunteerId, hours: durationHours(s.startTime, s.endTime) })));
    return { m, harvests: rows.length, attended: attended.length, hours: attended.reduce((n, a) => n + a.hours, 0), isCurrent: m.slice(0, 7) === today.slice(0, 7) };
  });
  const marks = shifts.flatMap((s) => s.assignments);
  return {
    months,
    harvests: shifts.length,
    hours: months.reduce((n, m) => n + m.hours, 0),
    pickers: new Set(marks.filter((a) => a.status === "ATTENDED").map((a) => a.volunteerId)).size,
    noShows: marks.filter((a) => a.status === "NO_SHOW").length,
    unmarked: marks.filter((a) => a.status === "CONFIRMED").length,
  };
}

const STATUS = { CONFIRMED: "Not marked", ATTENDED: "Attended", NO_SHOW: "No-show" } as const;

/** One row per person per harvest, up to today. */
export async function harvestCsv(today: string): Promise<string> {
  const shifts = await harvestsSince(today);
  return toCsv([
    ["Date", "Harvest", "Location", "Lead", "Picker", "Attendance", "Signed in", "Signed out", "Hours"],
    ...shifts.flatMap((s) =>
      s.assignments.map((a) => [
        dateToISO(s.date),
        s.title || s.template.name,
        s.location ?? "",
        s.lead ? fullName(s.lead) : "",
        fullName(a.volunteer),
        STATUS[a.status as keyof typeof STATUS],
        a.signedInAt ? formatInstantTime(a.signedInAt) : "",
        a.signedOutAt ? formatInstantTime(a.signedOutAt) : "",
        a.status === "ATTENDED" ? durationHours(s.startTime, s.endTime) : 0,
      ]),
    ),
  ]);
}
