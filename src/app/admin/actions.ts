"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { moduleParagraphs } from "@satisfy/core/training";
import { requireAdmin } from "@/lib/session";
import { addDays, dateToISO, isoToDate, isWeekday, nzInstant, todayISO, weekdayOf, formatDay, formatDate, formatInstant, addMonths, WEEKDAY_LONG } from "@/lib/dates";
import { INITIAL_VISIT_CODE, REGULAR_FREQUENCIES, isRoadKind, STAFF_ROLE, TRAINING_ROLE, ROLE_LABEL, SHIFT_KINDS, VOLUNTEER_ROLES, fullName, isAdHocKind, normaliseEmail, sortRoles, type CoordinatorType, type VolunteerRole } from "@/lib/domain";
import { GRACE_MONTHS } from "@/lib/training";
import { openRolePeriods } from "@/lib/roles";
import { sendSignInLink } from "@/lib/auth";
import { grantAdminAccess, revokeAdminAccess, setCoordinatorType, setCoordinatorVolunteering, type GrantAdminResult, type NewAdminInput, type VolunteeringResult } from "@/lib/admin-access";
import { type AnnouncementInput, type AudienceInput } from "@/lib/announcements";
import { runMojReminders, runReminders, runShiftReminders } from "@/lib/reminders";
import { afterShiftReleased, runCoverChecks } from "@/lib/cover";
import { joinUpcomingShifts, notStarted, patternOf, rosterRegulars, skippedShifts } from "@/lib/regulars";
import { queueEmail } from "@/lib/emails";
import * as T from "@/lib/email-templates";
import type { ActionResult } from "@/lib/volunteer-actions";
import * as A from "@/lib/admin-actions";
import { commentSchema } from "@/lib/admin-actions";
import { STAFF_CANDIDATES, tellTrainer } from "@/lib/staff";
import * as S from "@/lib/staff";
import { copiedSiteForm, saveSiteForm as saveSiteFormFor, type SiteFormData, type SiteFormValues } from "@/lib/site-forms";
import { slotLabel, slotOccurs } from "@satisfy/core/slots";

function revalidateAll() {
  revalidatePath("/app", "layout");
  revalidatePath("/admin", "layout");
}

/** Refreshes the pages after a change that landed. */
function landed<R extends { ok: boolean }>(r: R): R {
  if (r.ok) revalidateAll();
  return r;
}

// --- Bulk scheduling (mirrors the Fair Food pattern: dry run, then commit) ---
const bulkSchema = z.object({
  templateIds: z.array(z.string()).min(1),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weekdays: z.array(z.number().int().min(1).max(5)).min(1),
  assignRegulars: z.boolean(),
  dryRun: z.boolean(),
});

export type BulkPreviewRow = { templateId: string; templateName: string; iso: string; exists: boolean; regulars: number };
export type BulkResult =
  | { ok: true; committed: false; rows: BulkPreviewRow[]; toCreate: number; skipped: number; assignments: number }
  | { ok: true; committed: true; created: number; assignments: number }
  | { ok: false; error: string };

export async function bulkSchedule(input: z.infer<typeof bulkSchema>): Promise<BulkResult> {
  await requireAdmin();
  const parsed = bulkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the form." };
  const { templateIds, startDate, endDate, weekdays, assignRegulars, dryRun } = parsed.data;
  if (endDate < startDate) return { ok: false, error: "End date must be after the start date." };
  if (isoToDate(endDate).getTime() - isoToDate(startDate).getTime() > 120 * 86_400_000) return { ok: false, error: "Schedule at most four months at a time." };
  // Ad hoc kinds (harvests) are created one at a time, never in bulk.
  const templates = (await db.shiftTemplate.findMany({ where: { id: { in: templateIds }, active: true }, include: { regularSlots: true, staffSlots: true } })).filter((t) => !isAdHocKind(t.kind));
  if (templates.length === 0) return { ok: false, error: "Pick at least one weekly shift type." };
  const existing = await db.shift.findMany({
    where: { templateId: { in: templateIds }, date: { gte: isoToDate(startDate), lte: isoToDate(endDate) } },
    select: { templateId: true, date: true },
  });
  const existsKey = new Set(existing.map((e) => `${e.templateId}:${dateToISO(e.date)}`));
  const rows: BulkPreviewRow[] = [];
  for (let d = startDate; d <= endDate; d = addDays(d, 1)) {
    if (!isWeekday(d)) continue;
    const wd = weekdayOf(d);
    if (!weekdays.includes(wd)) continue;
    for (const t of templates) {
      rows.push({ templateId: t.id, templateName: t.name, iso: d, exists: existsKey.has(`${t.id}:${d}`), regulars: assignRegulars ? t.regularSlots.filter((s) => slotOccurs(patternOf(s), d)).length : 0 });
    }
  }
  const toCreate = rows.filter((r) => !r.exists);
  const assignments = toCreate.reduce((n, r) => n + r.regulars, 0);
  if (dryRun) return { ok: true, committed: false, rows, toCreate: toCreate.length, skipped: rows.length - toCreate.length, assignments };

  let created = 0;
  let createdAssignments = 0;
  for (const r of toCreate) {
    const t = templates.find((x) => x.id === r.templateId)!;
    createdAssignments += await db.$transaction(async (tx) => {
      // Each day starts with the shift type's usual staff member for that weekday.
      const staffId = t.staffSlots.find((s) => s.weekday === weekdayOf(r.iso))?.staffId ?? null;
      const shift = await tx.shift.create({ data: { templateId: t.id, date: isoToDate(r.iso), startTime: t.startTime, endTime: t.endTime, capacity: t.capacity, needed: t.needed, staffId, publishedAt: new Date() } });
      return assignRegulars ? (await rosterRegulars(tx, shift.id)).added : 0;
    });
    created++;
  }
  revalidateAll();
  return { ok: true, committed: true, created, assignments: createdAssignments };
}

// --- Shift management (shared with the native app: src/lib/admin-actions.ts) ---
export async function setAttendance(assignmentId: string, status: "ATTENDED" | "NO_SHOW" | "CONFIRMED"): Promise<ActionResult> {
  return landed(await A.setAttendance(await requireAdmin(), assignmentId, status));
}

export async function removeFromShift(assignmentId: string): Promise<ActionResult> {
  return landed(await A.removeFromShift(await requireAdmin(), assignmentId));
}

export async function addToShift(shiftId: string, volunteerId: string): Promise<ActionResult> {
  return landed(await A.addToShift(await requireAdmin(), shiftId, volunteerId));
}

// --- One-off shifts: harvests, extra sorting mornings (shared with the app) ---
export type ShiftFormInput = A.ShiftFormInput;
export type ShiftFormResult = A.ShiftFormResult;

export async function saveShift(input: ShiftFormInput): Promise<ShiftFormResult> {
  return landed(await A.saveShift(await requireAdmin(), input));
}

export async function publishShift(shiftId: string, callout: boolean): Promise<ActionResult> {
  return landed(await A.publishShift(await requireAdmin(), shiftId, callout));
}

export async function setShiftStaff(shiftId: string, staffId: string | null): Promise<ActionResult> {
  return landed(await S.setShiftStaff(await requireAdmin(), shiftId, staffId));
}

export async function setStaffSlot(templateId: string, weekday: number, staffId: string | null): Promise<ActionResult> {
  return landed(await S.setStaffSlot(await requireAdmin(), templateId, weekday, staffId));
}

export async function saveSiteForm(shiftId: string, input: SiteFormValues): Promise<ActionResult> {
  return landed(await saveSiteFormFor(await requireAdmin(), shiftId, input));
}

/** An earlier harvest's form to start from; nothing is saved. */
export async function copySiteForm(fromShiftId: string): Promise<{ ok: true; form: SiteFormData } | { ok: false; error: string }> {
  const form = await copiedSiteForm(fromShiftId, await requireAdmin());
  return form ? { ok: true, form } : { ok: false, error: "That form no longer exists." };
}

export async function setHarvestLead(shiftId: string, volunteerId: string | null): Promise<ActionResult> {
  return landed(await A.setHarvestLead(await requireAdmin(), shiftId, volunteerId));
}

export async function deleteDraftShift(shiftId: string): Promise<ActionResult> {
  await requireAdmin();
  const { count } = await db.shift.deleteMany({ where: { id: shiftId, status: "DRAFT" } });
  if (count === 0) return { ok: false, error: "Only drafts can be deleted. Cancel a published shift instead." };
  revalidateAll();
  return { ok: true, message: "Draft deleted." };
}

// --- Announcements ---
export async function previewAudience(target: AudienceInput): Promise<A.AudiencePreviewResult> {
  return A.previewAudience(await requireAdmin(), target);
}

export async function sendAnnouncementAction(input: AnnouncementInput): Promise<ActionResult> {
  return landed(await A.announce(await requireAdmin(), input));
}

export async function cancelShift(input: { shiftId: string; reason: string }): Promise<ActionResult> {
  return landed(await A.cancelShift(await requireAdmin(), input.shiftId, input.reason));
}

// --- Absences on behalf of a volunteer ---
export async function recordAbsence(input: z.infer<typeof A.absenceSchema>): Promise<ActionResult> {
  return landed(await A.recordAbsence(await requireAdmin(), input));
}

// --- Training ---

export async function markSessionAttendance(rsvpId: string, attended: boolean): Promise<ActionResult> {
  return landed(await A.markSessionAttendance(await requireAdmin(), rsvpId, attended));
}

const sessionSchema = z.object({
  moduleId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  location: z.string().trim().min(2).max(120),
  capacity: z.number().int().min(1).max(60),
  notes: z.string().trim().max(300).optional(),
  /** The employee or coordinator running it, if picked yet. */
  trainerId: z.string().nullable().default(null),
});

/** A trainer must be an active employee or coordinator. */
async function trainerProblem(trainerId: string | null): Promise<string | null> {
  if (!trainerId) return null;
  return (await db.volunteer.count({ where: { id: trainerId, ...STAFF_CANDIDATES } })) ? null : "Only an active employee or coordinator can run a session.";
}

export async function createSession(input: z.input<typeof sessionSchema>): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = sessionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the session details." };
  const d = parsed.data;
  if (d.endTime <= d.startTime) return { ok: false, error: "End time must be after the start time." };
  const problem = await trainerProblem(d.trainerId);
  if (problem) return { ok: false, error: problem };
  const session = await db.trainingSession.create({ data: { moduleId: d.moduleId, startsAt: nzInstant(d.date, d.startTime), endsAt: nzInstant(d.date, d.endTime), location: d.location, capacity: d.capacity, notes: d.notes || null, trainerId: d.trainerId } });
  const told = await tellTrainer(admin, session.id);
  revalidateAll();
  return { ok: true, message: told ? "Session scheduled. The trainer has been told." : "Session scheduled." };
}

const sessionEditSchema = sessionSchema.omit({ moduleId: true });

/** Changes an upcoming session. Anyone booked is emailed when the time or
 *  place moves; their booking stands. */
export async function updateSession(id: string, input: z.input<typeof sessionEditSchema>): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = sessionEditSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the session details." };
  const d = parsed.data;
  if (d.endTime <= d.startTime) return { ok: false, error: "End time must be after the start time." };
  const session = await db.trainingSession.findUnique({ where: { id }, include: { module: true, rsvps: { where: { status: "GOING" }, include: { volunteer: true } } } });
  if (!session) return { ok: false, error: "That session no longer exists.", notFound: true };
  if (session.startsAt <= new Date()) return { ok: false, error: "This session has already started, so it can no longer be changed." };
  const problem = await trainerProblem(d.trainerId);
  if (problem) return { ok: false, error: problem };
  const startsAt = nzInstant(d.date, d.startTime);
  if (startsAt <= new Date()) return { ok: false, error: "Pick a time that is still to come." };
  const going = session.rsvps.filter((r) => r.volunteer.status === "ACTIVE");
  if (d.capacity < session.rsvps.length) return { ok: false, error: `${session.rsvps.length} people are booked in, so the capacity cannot go below that.` };
  const moved = startsAt.getTime() !== session.startsAt.getTime() || d.location !== session.location;
  await db.trainingSession.update({ where: { id }, data: { startsAt, endsAt: nzInstant(d.date, d.endTime), location: d.location, capacity: d.capacity, notes: d.notes || null, trainerId: d.trainerId } });
  const trainerTold = d.trainerId !== session.trainerId && (await tellTrainer(admin, id));
  if (moved) {
    for (const r of going) {
      await queueEmail(r.volunteer, T.sessionChanged({ firstName: r.volunteer.firstName, moduleName: session.module.name, startsAt, location: d.location, changedBy: admin.firstName }), `session-changed:${id}:${startsAt.toISOString()}:${r.volunteerId}`);
    }
  }
  revalidateAll();
  const trainerNote = trainerTold ? " The trainer has been told." : "";
  if (!moved || going.length === 0) return { ok: true, message: `Session saved.${trainerNote}` };
  return { ok: true, message: `Session saved. ${going.length} ${going.length === 1 ? "person booked in has" : "people booked in have"} been emailed the new details.${trainerNote}` };
}

const cancelSessionSchema = z.object({ reason: z.string().trim().max(300) });

/** Cancels an upcoming session: everyone booked is emailed, then it goes, with
 *  its bookings. A session that has started is part of the record and stays. */
export async function cancelSession(id: string, input: z.infer<typeof cancelSessionSchema>): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = cancelSessionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please keep the note under 300 characters." };
  const session = await db.trainingSession.findUnique({ where: { id }, include: { module: true, rsvps: { where: { status: "GOING" }, include: { volunteer: true } } } });
  if (!session) return { ok: false, error: "That session has already been cancelled.", notFound: true };
  if (session.startsAt <= new Date()) return { ok: false, error: "This session has already started, so it cannot be cancelled." };
  // Conditional, so two coordinators cancelling at once email people once.
  const { count } = await db.trainingSession.deleteMany({ where: { id } });
  if (count === 0) return { ok: false, error: "That session has already been cancelled." };
  const going = session.rsvps.filter((r) => r.volunteer.status === "ACTIVE");
  for (const r of going) {
    await queueEmail(r.volunteer, T.sessionCancelled({ firstName: r.volunteer.firstName, moduleName: session.module.name, startsAt: session.startsAt, cancelledBy: admin.firstName, reason: parsed.data.reason || null }), `session-cancelled:${id}:${r.volunteerId}`);
  }
  revalidateAll();
  return { ok: true, message: going.length === 0 ? "Session cancelled. Nobody was booked in." : `Session cancelled. ${going.length} ${going.length === 1 ? "person has" : "people have"} been emailed.` };
}

const linkSchema = z.object({
  label: z.string().trim().min(2).max(100),
  url: z.url({ protocol: /^https$/, error: "Links must start with https://" }).max(500),
});

const moduleSchema = z.object({
  /** Null creates a new module. */
  id: z.string().nullable(),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(300),
  validityMonths: z.number().int().min(1).max(60).nullable(),
  requiredRoles: z.array(z.enum(VOLUNTEER_ROLES)).min(1),
  mandatoryBeforeFirstShift: z.boolean(),
  delivery: z.enum(["IN_PERSON", "ONLINE_CONFIRM"]),
  /** Paragraphs separated by a blank line. Online modules only. */
  content: z.string().trim().max(10000),
  links: z.array(linkSchema).max(10),
  /** Must be completed first. */
  prerequisiteId: z.string().min(1).nullable(),
  /** Coming soon: shown to volunteers, not required, cannot be completed. */
  inDevelopment: z.boolean(),
  /** For roles that newly need it: give current volunteers two months. */
  giveGrace: z.boolean(),
});
export type ModuleInput = z.infer<typeof moduleSchema>;

/** A new grace period, keeping any roles still in an earlier one. */
function graceWindow(existing: { graceRoles: VolunteerRole[]; graceFrom: Date | null; graceUntil: Date | null } | null, roles: VolunteerRole[], today: string) {
  const running = existing?.graceFrom && existing.graceUntil && dateToISO(existing.graceUntil) >= today ? existing : null;
  return {
    graceRoles: sortRoles([...(running?.graceRoles ?? []), ...roles]),
    graceFrom: running?.graceFrom ?? isoToDate(today),
    graceUntil: isoToDate(addMonths(today, GRACE_MONTHS)),
  };
}

function moduleCode(name: string) {
  return name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "MODULE";
}

/** Content and links are what volunteers read and watch before they can tick
 *  an online module off, so they are edited here as the SOPs change. */
export async function saveModule(input: ModuleInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = moduleSchema.safeParse(input);
  if (!parsed.success) {
    const linkIssue = parsed.error.issues.find((i) => i.path[0] === "links");
    return { ok: false, error: linkIssue ? `Check the links: each needs a label and an https:// address.` : "Please check the module settings." };
  }
  const d = parsed.data;
  const online = d.delivery === "ONLINE_CONFIRM";
  if (online && !d.inDevelopment && moduleParagraphs(d.content).length === 0) return { ok: false, error: "Online modules need some content to read." };
  if (d.prerequisiteId) {
    // Follow the chain from the chosen module back: it must exist and must
    // not lead back to this one.
    const all = await db.trainingModule.findMany({ select: { id: true, prerequisiteId: true } });
    const byId = new Map(all.map((m) => [m.id, m]));
    if (!byId.has(d.prerequisiteId)) return { ok: false, error: "The module that comes first no longer exists." };
    for (let at: string | null = d.prerequisiteId, steps = 0; at; at = byId.get(at)?.prerequisiteId ?? null, steps++) {
      if (at === d.id || steps > all.length) return { ok: false, error: "That would put the modules in a loop. Pick one that comes earlier." };
    }
  }
  const data = {
    name: d.name,
    description: d.description,
    validityMonths: d.validityMonths,
    requiredRoles: sortRoles(d.requiredRoles),
    mandatoryBeforeFirstShift: d.mandatoryBeforeFirstShift,
    delivery: d.delivery,
    content: online ? d.content : null,
    prerequisiteId: d.prerequisiteId,
    inDevelopment: d.inDevelopment,
  };
  const links = online ? d.links.map((l, order) => ({ label: l.label, url: l.url, order })) : [];
  const existing = d.id ? await db.trainingModule.findUnique({ where: { id: d.id } }) : null;
  // The roles that need it from now and did not before. Taking a module out
  // of development makes it new to all of them.
  const before = existing && !existing.inDevelopment ? existing.requiredRoles : [];
  const newlyRequired = d.inDevelopment ? [] : data.requiredRoles.filter((r) => r !== TRAINING_ROLE && !before.includes(r));
  const grace = d.giveGrace && newlyRequired.length > 0 ? graceWindow(existing, newlyRequired, todayISO()) : null;
  if (d.id) {
    await db.$transaction([
      db.trainingModule.update({ where: { id: d.id }, data: { ...data, ...grace } }),
      db.trainingLink.deleteMany({ where: { moduleId: d.id } }),
      db.trainingLink.createMany({ data: links.map((l) => ({ ...l, moduleId: d.id! })) }),
    ]);
  } else {
    const base = moduleCode(d.name);
    let code = base;
    for (let n = 2; await db.trainingModule.findUnique({ where: { code } }); n++) code = `${base}_${n}`;
    const last = await db.trainingModule.findFirst({ orderBy: { order: "desc" }, select: { order: true } });
    await db.trainingModule.create({ data: { ...data, ...grace, code, order: (last?.order ?? 0) + 1, links: { create: links } } });
  }
  revalidateAll();
  const note = grace ? ` Current volunteers have until ${formatDate(dateToISO(grace.graceUntil))} to complete it before it stops new bookings.` : "";
  return { ok: true, message: `${d.id ? "Module saved." : "Module added. Volunteers with those roles now see it on their training list."}${note}` };
}

export async function recordCoordinatorCompletion(input: z.infer<typeof A.completionSchema>): Promise<ActionResult> {
  return landed(await A.recordCoordinatorCompletion(await requireAdmin(), input));
}

const notApplicableSchema = z.object({
  volunteerId: z.string(),
  moduleId: z.string(),
  comment: commentSchema.optional(),
});

/** A stage this volunteer does not need, e.g. T3 for someone who has done it
 *  elsewhere. It counts as done, never expires, and opens the next stage. */
export async function markNotApplicable(input: z.infer<typeof notApplicableSchema>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = notApplicableSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.path[0] === "comment" ? parsed.error.issues[0].message : "Please check the form." };
  const { volunteerId, moduleId, comment } = parsed.data;
  const [volunteer, mod] = await Promise.all([db.volunteer.findUnique({ where: { id: volunteerId } }), db.trainingModule.findUnique({ where: { id: moduleId } })]);
  if (!volunteer || !mod) return { ok: false, error: "Not found." };
  const today = todayISO();
  await db.trainingRecord.create({ data: { volunteerId, moduleId, completedAt: isoToDate(today), expiresAt: null, method: "NOT_APPLICABLE", comment: comment || null } });
  revalidateAll();
  return { ok: true, message: `${mod.name} marked not applicable for ${volunteer.firstName}.` };
}

/** Takes back a "not applicable", so the module is needed again. */
export async function undoNotApplicable(recordId: string): Promise<ActionResult> {
  await requireAdmin();
  const record = await db.trainingRecord.findUnique({ where: { id: recordId }, include: { module: { select: { name: true } } } });
  if (!record || record.method !== "NOT_APPLICABLE") return { ok: false, error: "That record has already changed. Reload the page.", notFound: true };
  await db.trainingRecord.delete({ where: { id: recordId } });
  revalidateAll();
  return { ok: true, message: `${record.module.name} is needed again.` };
}

const roleStartSchema = z.object({ periodId: z.string(), startedISO: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

/** Corrects when someone started a role, e.g. a volunteer imported from the
 *  spreadsheet who has been sorting for years. */
export async function setRoleStartDate(input: z.infer<typeof roleStartSchema>): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = roleStartSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please pick a date." };
  const { periodId, startedISO } = parsed.data;
  if (startedISO > todayISO()) return { ok: false, error: "The start date cannot be in the future." };
  const period = await db.rolePeriod.findUnique({ where: { id: periodId } });
  if (!period) return { ok: false, error: "That role has changed. Reload the page.", notFound: true };
  if (period.endedOn && startedISO > dateToISO(period.endedOn)) return { ok: false, error: "The start date has to be before the role ended." };
  if (dateToISO(period.startedOn) === startedISO) return { ok: true, message: "Start date unchanged." };
  await db.rolePeriod.update({ where: { id: periodId }, data: { startedOn: isoToDate(startedISO) } });
  await db.contactLog.create({ data: { volunteerId: period.volunteerId, authorId: admin.id, kind: "ROLES_CHANGED", summary: `${ROLE_LABEL[period.role]} start date set to ${formatDay(startedISO)}.` } });
  revalidateAll();
  return { ok: true, message: "Start date saved." };
}

/** Adds, changes or clears the coordinator's comment on a training record,
 *  for a session attendance or an earlier completion. */
export async function saveTrainingComment(recordId: string, comment: string): Promise<ActionResult> {
  await requireAdmin();
  const parsed = commentSchema.safeParse(comment);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const { count } = await db.trainingRecord.updateMany({ where: { id: recordId }, data: { comment: parsed.data || null } });
  if (count === 0) return { ok: false, error: "That training record no longer exists. Reload the page.", notFound: true };
  revalidateAll();
  return { ok: true, message: parsed.data ? "Comment saved." : "Comment removed." };
}

export async function runRemindersNow(): Promise<ActionResult> {
  await requireAdmin();
  const r = await runReminders(todayISO());
  const m = await runMojReminders(todayISO());
  const s = await runShiftReminders();
  const c = await runCoverChecks();
  revalidateAll();
  const parts = [
    r.dueSoon + r.overdue > 0 && `${r.dueSoon} due-soon and ${r.overdue} overdue reminders`,
    r.coordinator > 0 && `${r.coordinator} overdue ${r.coordinator === 1 ? "notice" : "notices"} to you`,
    m.due + m.expired > 0 && `${m.due + m.expired} Ministry of Justice check ${m.due + m.expired === 1 ? "renewal" : "renewals"}`,
    s.sent > 0 && `${s.sent} shift ${s.sent === 1 ? "reminder" : "reminders"} for tomorrow`,
    c.pushes > 0 && `${c.pushes} last-minute ${c.pushes === 1 ? "notification" : "notifications"}`,
    c.escalations > 0 && `${c.escalations} uncovered shift ${c.escalations === 1 ? "alert" : "alerts"}`,
  ].filter(Boolean);
  return { ok: true, message: parts.length === 0 ? `Checked ${r.checked} training records and upcoming gaps. Nothing new to send.` : `Queued ${parts.join(", ")}.` };
}

// --- Applications ---
export async function approveApplication(id: string): Promise<ActionResult> {
  return landed(await A.approveApplication(await requireAdmin(), id));
}

export async function declineApplication(id: string, input: z.input<typeof A.declineSchema>): Promise<ActionResult> {
  return landed(await A.declineApplication(await requireAdmin(), id, input));
}

export async function waitlistApplication(id: string, input: z.input<typeof A.waitlistSchema>): Promise<ActionResult> {
  return landed(await A.waitlistApplication(await requireAdmin(), id, input));
}

// --- Volunteer profile (edited by the coordinator, often while on the phone) ---
export async function setFirstAid(volunteerId: string, input: { onISO: string | null; expiresISO: string | null }): Promise<ActionResult> {
  return landed(await A.setFirstAid(await requireAdmin(), volunteerId, input));
}

export async function saveVolunteerNotes(volunteerId: string, notes: string): Promise<ActionResult> {
  return landed(await A.saveVolunteerNotes(await requireAdmin(), volunteerId, notes));
}

const profileSchema = z.object({
  volunteerId: z.string(),
  phone: z.string().trim().max(30),
  suburb: z.string().trim().max(60),
  emergencyName: z.string().trim().max(80),
  emergencyPhone: z.string().trim().max(30),
  availabilityNote: z.string().trim().max(300),
  lastMinuteOk: z.boolean(),
  photoConsent: z.boolean().nullable(),
  videoConsent: z.boolean().nullable(),
});

const PROFILE_FIELD_LABEL = {
  phone: "phone",
  suburb: "suburb",
  emergencyName: "emergency contact",
  emergencyPhone: "emergency contact phone",
  availabilityNote: "availability",
  lastMinuteOk: "last-minute cover",
  photoConsent: "photo consent",
  videoConsent: "video consent",
} as const;

export async function updateVolunteerProfile(input: z.infer<typeof profileSchema>): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the form." };
  const { volunteerId, ...d } = parsed.data;
  const before = await db.volunteer.findUnique({ where: { id: volunteerId } });
  if (!before) return { ok: false, error: "Volunteer not found." };
  const data = {
    phone: d.phone || null,
    suburb: d.suburb || null,
    emergencyName: d.emergencyName || null,
    emergencyPhone: d.emergencyPhone || null,
    availabilityNote: d.availabilityNote || null,
    lastMinuteOk: d.lastMinuteOk,
    photoConsent: d.photoConsent,
    videoConsent: d.videoConsent,
  };
  const changed = (Object.keys(data) as (keyof typeof data)[]).filter((k) => before[k] !== data[k]);
  if (changed.length === 0) return { ok: true, message: "Nothing changed." };
  const consentChanged = changed.includes("photoConsent") || changed.includes("videoConsent");
  await db.volunteer.update({ where: { id: volunteerId }, data: { ...data, ...(consentChanged ? { consentAt: new Date() } : {}) } });
  // emergencyName and emergencyPhone read as one change.
  const labels = [...new Set(changed.map((k) => PROFILE_FIELD_LABEL[k].replace(" phone", "")))];
  await db.contactLog.create({ data: { volunteerId, authorId: admin.id, kind: "PROFILE_UPDATED", summary: `Updated ${labels.join(", ")}.` } });
  revalidateAll();
  return { ok: true, message: "Profile saved." };
}

export async function setVolunteerRoles(volunteerId: string, roles: string[]): Promise<ActionResult> {
  return landed(await A.setVolunteerRoles(await requireAdmin(), volunteerId, roles));
}

export async function logContact(input: z.infer<typeof A.contactSchema>): Promise<ActionResult> {
  return landed(await A.logContact(await requireAdmin(), input));
}

// --- Initial visit: booked by the coordinator for a volunteer ---
const visitSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("existing"), volunteerId: z.string(), sessionId: z.string() }),
  z.object({
    mode: z.literal("new"),
    volunteerId: z.string(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    location: z.string().trim().min(2).max(120),
  }),
]);

export async function bookInitialVisit(input: z.infer<typeof visitSchema>): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = visitSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the visit details." };
  const d = parsed.data;
  const [volunteer, mod] = await Promise.all([
    db.volunteer.findUnique({ where: { id: d.volunteerId } }),
    db.trainingModule.findUnique({ where: { code: INITIAL_VISIT_CODE } }),
  ]);
  if (!volunteer || !mod) return { ok: false, error: "Not found." };

  let session;
  if (d.mode === "existing") {
    session = await db.trainingSession.findUnique({ where: { id: d.sessionId }, include: { rsvps: { where: { status: "GOING" } } } });
    if (!session || session.moduleId !== mod.id) return { ok: false, error: "That visit time no longer exists." };
    if (session.startsAt < new Date()) return { ok: false, error: "That visit time has passed." };
    if (session.rsvps.filter((r) => r.volunteerId !== volunteer.id).length >= session.capacity) return { ok: false, error: "That time is full. Pick another or set a new time." };
  } else {
    if (d.endTime <= d.startTime) return { ok: false, error: "End time must be after the start time." };
    const startsAt = nzInstant(d.date, d.startTime);
    if (startsAt < new Date()) return { ok: false, error: "The visit must be in the future." };
    // Visits are arranged one-to-one, so a new time holds one place.
    session = await db.trainingSession.create({ data: { moduleId: mod.id, startsAt, endsAt: nzInstant(d.date, d.endTime), location: d.location, capacity: 1, notes: `Arranged with ${volunteer.firstName} by ${admin.firstName}.` } });
  }

  // One upcoming initial visit at a time: moving it releases the old place.
  await db.sessionRsvp.updateMany({
    where: { volunteerId: volunteer.id, status: "GOING", sessionId: { not: session.id }, session: { moduleId: mod.id, startsAt: { gte: new Date() } } },
    data: { status: "DECLINED" },
  });
  await db.sessionRsvp.upsert({
    where: { sessionId_volunteerId: { sessionId: session.id, volunteerId: volunteer.id } },
    create: { sessionId: session.id, volunteerId: volunteer.id, status: "GOING" },
    update: { status: "GOING" },
  });
  await db.contactLog.create({ data: { volunteerId: volunteer.id, authorId: admin.id, kind: "VISIT_BOOKED", summary: `${formatInstant(session.startsAt)} at ${session.location}.` } });
  await queueEmail(volunteer, T.initialVisitBooked({ firstName: volunteer.firstName, startsAt: session.startsAt, location: session.location, bookedBy: admin.firstName }));
  revalidateAll();
  return { ok: true, message: `Initial visit booked for ${formatInstant(session.startsAt)}. ${volunteer.firstName} has been emailed.` };
}

// --- Shift types ---
const shiftTypeSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(2).max(80),
  /** Route kinds only; ignored for the rest. */
  routeId: z.string().min(1).nullable().optional(),
  workingWith: z.string().trim().max(80),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  capacity: z.number().int().min(1).max(40),
  needed: z.number().int().min(1).max(40),
  lastMinuteHours: z.number().int().min(0).max(168),
  escalateHours: z.number().int().min(0).max(168),
});

/** Changes apply to shifts scheduled from now on; existing shifts keep their
 *  times and crew sizes so nobody's booking moves under them. */
export async function updateShiftType(input: z.infer<typeof shiftTypeSchema>): Promise<ActionResult> {
  await requireAdmin();
  const parsed = shiftTypeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the shift type settings." };
  const { id, workingWith, routeId, ...d } = parsed.data;
  if (d.endTime <= d.startTime) return { ok: false, error: "End time must be after the start time." };
  if (d.needed > d.capacity) return { ok: false, error: "Minimum crew cannot be more than the maximum." };
  const template = await db.shiftTemplate.findUnique({ where: { id }, select: { kind: true } });
  if (!template) return { ok: false, error: "That shift type no longer exists." };
  const route = isRoadKind(template.kind) && routeId !== undefined ? { routeId } : {};
  if (routeId && !(await db.route.findUnique({ where: { id: routeId }, select: { id: true } }))) return { ok: false, error: "That route no longer exists." };
  // Harvests have no last-minute notification to come after.
  if (!isAdHocKind(template.kind) && d.lastMinuteHours > 0 && d.escalateHours > d.lastMinuteHours) return { ok: false, error: "The coordinator alert should come after the last-minute notification: use fewer hours before the start." };
  await db.shiftTemplate.update({ where: { id }, data: { ...d, ...route, workingWith: workingWith || null } });
  revalidateAll();
  return { ok: true, message: "Shift type saved." };
}

const newShiftTypeSchema = shiftTypeSchema.omit({ id: true }).extend({
  kind: z.enum(SHIFT_KINDS),
  routeId: z.string().min(1).nullable(),
  /** ISO weekdays it runs on; none for ad hoc kinds (harvests). */
  weekdays: z.array(z.number().int().min(1).max(5)),
});
export type NewShiftTypeInput = z.infer<typeof newShiftTypeSchema>;

/** A new kind of shift, such as a harvest for a corporate group or an extra
 *  sorting session, set up by a coordinator. */
export async function createShiftType(input: NewShiftTypeInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = newShiftTypeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the shift type settings." };
  const { workingWith, routeId, weekdays, ...d } = parsed.data;
  if (d.endTime <= d.startTime) return { ok: false, error: "End time must be after the start time." };
  if (d.needed > d.capacity) return { ok: false, error: "Minimum crew cannot be more than the maximum." };
  const adHoc = isAdHocKind(d.kind);
  if (!adHoc && d.lastMinuteHours > 0 && d.escalateHours > d.lastMinuteHours) return { ok: false, error: "The coordinator alert should come after the last-minute notification: use fewer hours before the start." };
  if (!adHoc && weekdays.length === 0) return { ok: false, error: "Pick the days it runs on." };
  if (routeId && !(await db.route.findUnique({ where: { id: routeId }, select: { id: true } }))) return { ok: false, error: "That route no longer exists." };
  if (await db.shiftTemplate.findFirst({ where: { name: { equals: d.name, mode: "insensitive" }, active: true }, select: { id: true } })) return { ok: false, error: "There is already a shift type with that name." };
  const last = await db.shiftTemplate.findFirst({ orderBy: { order: "desc" }, select: { order: true } });
  await db.shiftTemplate.create({
    data: { ...d, workingWith: workingWith || null, routeId, weekdays: adHoc ? [] : [...new Set(weekdays)].sort(), order: (last?.order ?? 0) + 1 },
  });
  revalidateAll();
  return { ok: true, message: adHoc ? "Shift type added. Plan one from Harvests or the roster." : "Shift type added. Schedule it from the roster's bulk scheduler." };
}

/** Retired shift types are hidden from planning and scheduling. Shifts
 *  already on the roster carry on. */
export async function setShiftTypeActive(id: string, active: boolean): Promise<ActionResult> {
  await requireAdmin();
  const template = await db.shiftTemplate.findUnique({ where: { id: z.string().parse(id) }, include: { _count: { select: { regularSlots: true } } } });
  if (!template) return { ok: false, error: "That shift type no longer exists." };
  if (!active && template._count.regularSlots > 0) {
    const n = template._count.regularSlots;
    return { ok: false, error: `${n} ${n === 1 ? "volunteer has a regular slot" : "volunteers have regular slots"} on it. Move them to another shift type first.` };
  }
  await db.shiftTemplate.update({ where: { id: template.id }, data: { active } });
  revalidateAll();
  return { ok: true, message: active ? `${template.name} is back.` : `${template.name} retired. Shifts already on the roster carry on.` };
}

// --- Accounts ---
const newVolunteerSchema = z.object({
  firstName: z.string().trim().min(1, "Add a first name.").max(60),
  lastName: z.string().trim().max(60),
  email: z.email("Check the email address."),
  phone: z.string().trim().max(30),
  roles: z.array(z.enum(VOLUNTEER_ROLES)).min(1, "Pick at least one role.").refine((r) => !r.includes(STAFF_ROLE), "Add employees from Employees."),
  sendInvite: z.boolean(),
});

type NewVolunteerField = "firstName" | "lastName" | "email" | "phone" | "roles";
/** Errors about one field name it, so the form can show them beside it. */
export type CreateVolunteerResult = { ok: true; message: string; id: string } | { ok: false; error: string; field?: NewVolunteerField };
const isNewVolunteerField = (k: unknown): k is NewVolunteerField => typeof k === "string" && k in newVolunteerSchema.shape;

/** Adds someone directly, e.g. an existing volunteer who never came through
 *  an application. Optionally emails them a link to set a password. */
export async function createVolunteer(input: z.infer<typeof newVolunteerSchema>): Promise<CreateVolunteerResult> {
  const admin = await requireAdmin();
  const parsed = newVolunteerSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const key = issue?.path[0];
    return { ok: false, error: issue?.message ?? "Please check the form.", field: isNewVolunteerField(key) ? key : undefined };
  }
  const d = parsed.data;
  const email = normaliseEmail(d.email);
  if (await db.volunteer.findUnique({ where: { email }, select: { id: true } })) {
    return { ok: false, error: "Someone with that email is already on the system.", field: "email" };
  }
  const volunteer = await db.$transaction(async (tx) => {
    const created = await tx.volunteer.create({
      data: { firstName: d.firstName, lastName: d.lastName || null, email, phone: d.phone || null, roles: sortRoles(d.roles) },
    });
    await openRolePeriods(tx, created.id, created.roles);
    return created;
  });
  await db.contactLog.create({ data: { volunteerId: volunteer.id, authorId: admin.id, kind: "ACCOUNT_CREATED", summary: `Added by ${admin.firstName}.` } });
  const invited = d.sendInvite ? await sendSignInLink(volunteer, "INVITE") : false;
  revalidateAll();
  const tail = !d.sendInvite ? "" : invited ? ` ${volunteer.firstName} has been emailed a link to set up their account.` : " The invite email could not be sent; try again from their profile.";
  return { ok: true, id: volunteer.id, message: `${fullName(volunteer)} added.${tail}` };
}

/** Emails a fresh link to set a password. Works for first-timers and for
 *  anyone who is locked out. */
export async function sendVolunteerInvite(volunteerId: string): Promise<ActionResult> {
  await requireAdmin();
  const volunteer = await db.volunteer.findUnique({ where: { id: volunteerId } });
  if (!volunteer) return { ok: false, error: "Volunteer not found." };
  if (volunteer.status !== "ACTIVE") return { ok: false, error: "Reactivate the account first." };
  const sent = await sendSignInLink(volunteer, volunteer.passwordHash || volunteer.lastSignInAt ? "PASSWORD_RESET" : "INVITE");
  revalidateAll();
  return sent
    ? { ok: true, message: `Sign-in link sent to ${volunteer.email}.` }
    : { ok: false, error: "The email could not be sent. Check the Outbox, then try again." };
}

/** Deactivating signs the person out, takes them off their regular slots and
 *  upcoming shifts (which then show as gaps) and blocks sign-in. History and
 *  training records are kept, so reactivating picks up where they left off. */
export async function setVolunteerStatus(volunteerId: string, active: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (volunteerId === admin.id) return { ok: false, error: "You cannot deactivate your own account." };
  const volunteer = await db.volunteer.findUnique({ where: { id: volunteerId } });
  if (!volunteer) return { ok: false, error: "Volunteer not found." };
  // Employees also come off the days they drive, supervise or train.
  if (volunteer.role === "STAFF") return setEmployeeActive(volunteer.id, active);
  if ((volunteer.status === "ACTIVE") === active) return { ok: true, message: "No change." };
  if (active) {
    await db.$transaction([
      db.volunteer.update({ where: { id: volunteerId }, data: { status: "ACTIVE" } }),
      db.contactLog.create({ data: { volunteerId, authorId: admin.id, kind: "STATUS_CHANGED", summary: "Reactivated." } }),
    ]);
    revalidateAll();
    return { ok: true, message: `${volunteer.firstName} is active again. Add a regular slot or invite them to book shifts.` };
  }
  const upcoming = await db.assignment.findMany({
    where: { volunteerId, status: "CONFIRMED", shift: { date: { gte: isoToDate(todayISO()) } } },
    select: { id: true, shiftId: true },
  });
  const slots = await db.regularSlot.count({ where: { volunteerId } });
  await db.$transaction([
    db.volunteer.update({ where: { id: volunteerId }, data: { status: "INACTIVE", isRegular: false } }),
    db.assignment.updateMany({ where: { id: { in: upcoming.map((a) => a.id) } }, data: { status: "CANCELLED" } }),
    db.regularSlot.deleteMany({ where: { volunteerId } }),
    db.session.deleteMany({ where: { volunteerId } }),
    db.authToken.deleteMany({ where: { volunteerId, usedAt: null } }),
    db.contactLog.create({
      data: { volunteerId, authorId: admin.id, kind: "STATUS_CHANGED", summary: `Deactivated. Removed from ${slots} regular ${slots === 1 ? "slot" : "slots"} and ${upcoming.length} upcoming ${upcoming.length === 1 ? "shift" : "shifts"}.` },
    }),
  ]);
  let gaps = 0;
  for (const shiftId of new Set(upcoming.map((a) => a.shiftId))) if (await afterShiftReleased(shiftId, null)) gaps++;
  revalidateAll();
  return { ok: true, message: `${volunteer.firstName} deactivated.${gaps ? ` ${gaps} upcoming ${gaps === 1 ? "shift now needs" : "shifts now need"} cover.` : ""}` };
}

// --- Employees: paid staff who read the roster and do training. The rules
// live in src/lib/staff.ts ---
export type CreateEmployeeResult = S.CreateEmployeeResult;

export async function createEmployee(input: S.NewEmployeeInput): Promise<S.CreateEmployeeResult> {
  const admin = await requireAdmin();
  const r = await S.createEmployee(admin, input);
  if (r.ok) revalidateAll();
  return r;
}

export async function setEmployeeActive(employeeId: string, active: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  const r = await S.setEmployeeActive(admin, z.string().min(1).parse(employeeId), z.boolean().parse(active));
  if (r.ok) revalidateAll();
  return r;
}

export async function setEmployeeVolunteering(input: z.input<typeof S.employeeVolunteeringSchema>): Promise<ActionResult> {
  const admin = await requireAdmin();
  const r = await S.setEmployeeVolunteering(admin, input);
  if (r.ok) revalidateAll();
  return r;
}

// --- Coordinators (admin access). The rules live in src/lib/admin-access.ts ---
export async function addAdmin(input: NewAdminInput): Promise<GrantAdminResult> {
  const admin = await requireAdmin();
  const r = await grantAdminAccess(admin, input);
  if (r.ok) revalidateAll();
  return r;
}

export async function setAdminVolunteering(volunteerId: string, on: boolean, releaseConfirmed: boolean): Promise<VolunteeringResult> {
  const admin = await requireAdmin();
  const r = await setCoordinatorVolunteering(admin, z.string().min(1).parse(volunteerId), z.boolean().parse(on), z.boolean().parse(releaseConfirmed));
  if (r.ok) revalidateAll();
  return r;
}

export async function removeAdmin(volunteerId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const r = await revokeAdminAccess(admin, volunteerId);
  if (r.ok) revalidateAll();
  return r;
}

export async function setAdminType(volunteerId: string, type: CoordinatorType): Promise<ActionResult> {
  const admin = await requireAdmin();
  const result = await setCoordinatorType(admin, z.string().parse(volunteerId), type);
  revalidateAll();
  return result;
}

// --- Regular slots ---
const slotSchema = z
  .object({
    volunteerId: z.string().min(1),
    templateId: z.string().min(1),
    weekday: z.number().int().min(1).max(7),
    frequency: z.enum(REGULAR_FREQUENCIES).default("WEEKLY"),
    /** Fortnightly: a date it falls on, which sets which weeks. */
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
    /** Monthly: 1 to 4 for the first to fourth, 5 for the last. */
    weekOfMonth: z.number().int().min(1).max(5).nullable().default(null),
  })
  .refine((s) => s.frequency !== "FORTNIGHTLY" || (s.startsOn !== null && weekdayOf(s.startsOn) === s.weekday), { message: "Pick which weeks." })
  .refine((s) => s.frequency !== "MONTHLY" || s.weekOfMonth !== null, { message: "Pick which week of the month." });

/** Gives a volunteer a standing place (weekly, fortnightly or monthly), and
 *  puts them on that shift type's upcoming shifts on the days it falls on,
 *  where they can be. */
export async function addRegularSlot(input: z.input<typeof slotSchema>): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = slotSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.find((i) => i.message.startsWith("Pick which"))?.message ?? "Pick a shift type and a day." };
  const { volunteerId, templateId, weekday, frequency } = parsed.data;
  const pattern = { weekday, frequency, startsOn: frequency === "FORTNIGHTLY" ? parsed.data.startsOn : null, weekOfMonth: frequency === "MONTHLY" ? parsed.data.weekOfMonth : null };
  const [volunteer, template] = await Promise.all([db.volunteer.findUnique({ where: { id: volunteerId } }), db.shiftTemplate.findUnique({ where: { id: templateId } })]);
  if (!volunteer || volunteer.status !== "ACTIVE") return { ok: false, error: "Only active volunteers can hold a regular slot." };
  if (!template || !template.active || isAdHocKind(template.kind)) return { ok: false, error: "That shift type has no weekly shifts." };
  if (!template.weekdays.includes(weekday)) return { ok: false, error: `${template.name} does not run on ${WEEKDAY_LONG[weekday]}s.` };
  if (!volunteer.roles.includes(template.kind)) return { ok: false, error: `Give ${volunteer.firstName} the ${ROLE_LABEL[template.kind].toLowerCase()} role first.` };
  const existing = await db.regularSlot.findUnique({ where: { volunteerId_templateId_weekday: { volunteerId, templateId, weekday } } });
  if (existing) return { ok: false, error: `${volunteer.firstName} already has a ${WEEKDAY_LONG[weekday]} slot on ${template.name}. Remove it first to change how often.` };
  await db.$transaction([
    db.regularSlot.create({ data: { volunteerId, templateId, weekday, frequency, startsOn: pattern.startsOn ? isoToDate(pattern.startsOn) : null, weekOfMonth: pattern.weekOfMonth } }),
    db.volunteer.update({ where: { id: volunteerId }, data: { isRegular: true } }),
  ]);
  const { added, skipped } = await joinUpcomingShifts(volunteerId, templateId, pattern);
  const when = slotLabel(pattern);
  await db.contactLog.create({ data: { volunteerId, authorId: admin.id, kind: "PROFILE_UPDATED", summary: `Regular slot added: ${when}, ${template.name}.` } });
  revalidateAll();
  const day = WEEKDAY_LONG[weekday];
  const on = added === 0 ? "" : ` ${volunteer.firstName} is on the ${added === 1 ? `${day} shift` : `${added} ${day} shifts`} already on the roster that it falls on.`;
  const left = skipped.length === 0 ? "" : ` Of the others, ${skippedShifts(skipped)}.`;
  return { ok: true, message: `Slot added: ${when}.${on}${left} New shifts it falls on include ${volunteer.firstName} from now on.` };
}

/** Ends a regular slot. Their upcoming shifts from it are released, so the
 *  usual last-minute cover applies. */
export async function removeRegularSlot(slotId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const slot = await db.regularSlot.findUnique({ where: { id: z.string().parse(slotId) }, include: { template: true, volunteer: true } });
  if (!slot) return { ok: false, error: "That slot has already gone." };
  const upcoming = (
    await db.assignment.findMany({
      where: { volunteerId: slot.volunteerId, source: "REGULAR", status: "CONFIRMED", shift: { templateId: slot.templateId, status: "SCHEDULED", date: { gte: isoToDate(todayISO()) } } },
      include: { shift: { select: { id: true, date: true, startTime: true } } },
    })
  ).filter((a) => weekdayOf(dateToISO(a.shift.date)) === slot.weekday && notStarted(a.shift));
  const remaining = await db.$transaction(async (tx) => {
    await tx.regularSlot.delete({ where: { id: slot.id } });
    await tx.assignment.updateMany({ where: { id: { in: upcoming.map((a) => a.id) } }, data: { status: "CANCELLED" } });
    const left = await tx.regularSlot.count({ where: { volunteerId: slot.volunteerId } });
    await tx.volunteer.update({ where: { id: slot.volunteerId }, data: { isRegular: left > 0 } });
    await tx.contactLog.create({ data: { volunteerId: slot.volunteerId, authorId: admin.id, kind: "PROFILE_UPDATED", summary: `Regular slot ended: ${WEEKDAY_LONG[slot.weekday]}s, ${slot.template.name}.` } });
    return left;
  });
  let gaps = 0;
  for (const a of upcoming) if (await afterShiftReleased(a.shift.id, null)) gaps++;
  revalidateAll();
  const off = upcoming.length === 0 ? "" : ` ${slot.volunteer.firstName} is off ${upcoming.length} upcoming ${upcoming.length === 1 ? "shift" : "shifts"} from it${gaps > 0 ? `, and ${gaps} now ${gaps === 1 ? "needs" : "need"} cover` : ""}.`;
  return { ok: true, message: `Slot ended.${off}${remaining === 0 ? ` ${slot.volunteer.firstName} has no regular slot now.` : ""}` };
}
