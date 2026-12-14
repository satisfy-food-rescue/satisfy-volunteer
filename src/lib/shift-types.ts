import "server-only";
// Editing a shift type (Admin > Shift types): its name, route, times, crew,
// alerts and the days it runs. The server action in src/app/admin/actions.ts
// checks requireAdmin().
import { z } from "zod";
import { db } from "./db";
import { dateToISO, formatWeekdays, isoToDate, todayISO, weekdayOf, WEEKDAY_LONG } from "./dates";
import { fullName, isAdHocKind, isRoadKind } from "./domain";
import { notStarted } from "./regulars";
import type { ActionResult } from "./volunteer-actions";

export const shiftTypeSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(2).max(80),
  /** Route kinds only; ignored for the rest. */
  routeId: z.string().min(1).nullable().optional(),
  workingWith: z.string().trim().max(80),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  capacity: z.number().int().min(1).max(40),
  needed: z.number().int().min(1).max(40),
  /** ISO weekdays it runs on; none for ad hoc kinds (harvests). */
  weekdays: z.array(z.number().int().min(1).max(5)),
  lastMinuteHours: z.number().int().min(0).max(168),
  escalateHours: z.number().int().min(0).max(168),
});
export type ShiftTypeInput = z.infer<typeof shiftTypeSchema>;

/** Changes apply to shifts scheduled from now on; existing shifts keep their
 *  day, times and crew sizes so nobody's booking moves under them. A day
 *  someone has a regular slot on cannot go until the slot does, and a day
 *  that goes takes its usual driver or supervisor with it. */
export async function updateShiftType(input: ShiftTypeInput): Promise<ActionResult> {
  const parsed = shiftTypeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the shift type settings." };
  const { id, workingWith, routeId, ...d } = parsed.data;
  if (d.endTime <= d.startTime) return { ok: false, error: "End time must be after the start time." };
  if (d.needed > d.capacity) return { ok: false, error: "Minimum crew cannot be more than the maximum." };
  const template = await db.shiftTemplate.findUnique({ where: { id }, select: { name: true, kind: true, weekdays: true } });
  if (!template) return { ok: false, error: "That shift type no longer exists.", notFound: true };
  const adHoc = isAdHocKind(template.kind);
  const route = isRoadKind(template.kind) && routeId !== undefined ? { routeId } : {};
  if (routeId && !(await db.route.findUnique({ where: { id: routeId }, select: { id: true } }))) return { ok: false, error: "That route no longer exists." };
  // Harvests have no last-minute notification to come after.
  if (!adHoc && d.lastMinuteHours > 0 && d.escalateHours > d.lastMinuteHours) return { ok: false, error: "The coordinator alert should come after the last-minute notification: use fewer hours before the start." };

  const weekdays = adHoc ? [] : [...new Set(d.weekdays)].sort((a, b) => a - b);
  if (!adHoc && weekdays.length === 0) return { ok: false, error: "Pick the days it runs on." };
  const dropped = template.weekdays.filter((w) => !weekdays.includes(w));
  const added = weekdays.filter((w) => !template.weekdays.includes(w));
  if (dropped.length > 0) {
    const slots = await db.regularSlot.findMany({ where: { templateId: id, weekday: { in: dropped } }, include: { volunteer: { select: { firstName: true, lastName: true } } }, orderBy: [{ weekday: "asc" }, { volunteer: { firstName: "asc" } }] });
    if (slots.length > 0) {
      const who = slots.slice(0, 3).map((s) => `${fullName(s.volunteer)} (${WEEKDAY_LONG[s.weekday]})`).join(", ");
      const more = slots.length > 3 ? ` and ${slots.length - 3} more` : "";
      return { ok: false, error: `${who}${more} ${slots.length === 1 ? "has a regular slot" : "have regular slots"} on a day you are taking off. End ${slots.length === 1 ? "it" : "them"} from the volunteer's page first.` };
    }
  }
  const stranded = dropped.length === 0 ? 0 : (
    await db.shift.findMany({ where: { templateId: id, status: { not: "CANCELLED" }, date: { gte: isoToDate(todayISO()) } }, select: { date: true, startTime: true } })
  ).filter((s) => dropped.includes(weekdayOf(dateToISO(s.date))) && notStarted(s)).length;

  await db.$transaction([
    db.shiftTemplate.update({ where: { id }, data: { ...d, ...route, weekdays, workingWith: workingWith || null } }),
    db.staffSlot.deleteMany({ where: { templateId: id, weekday: { in: dropped } } }),
  ]);
  const left = stranded === 0 ? "" : ` ${stranded} ${stranded === 1 ? "shift is" : "shifts are"} still on the roster for ${formatWeekdays(dropped)}: cancel any that are not going ahead.`;
  const next = added.length === 0 ? "" : ` Add the ${formatWeekdays(added)} shifts from the roster's bulk scheduler.`;
  return { ok: true, message: `Shift type saved.${left}${next}` };
}
