// Coordinator mutations shared by the website's server actions
// (src/app/admin/actions.ts) and the native app's /api/mobile/admin routes,
// so a shift filled or a volunteer marked away from a phone behaves exactly
// as it does in the admin. Callers check the coordinator first
// (requireAdmin() or adminHandler) and pass them in; the server actions
// revalidate the pages afterwards.
import { z } from "zod";
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "./db";
import { addMonths, formatDay, formatTimeRange, isoToDate, todayISO } from "./dates";
import { ABSENCE_REASON_LABEL, ROLE_LABEL, fullName, sortRoles } from "./domain";
import { changeRoles } from "./roles";
import { approveSignUp } from "./applications";
import { shiftById } from "./roster";
import { sendShiftCallout } from "./callouts";
import { LEAD_CANDIDATES, tellLead } from "./harvest-admin";
import { announcementSchema, audienceSchema, resolveAudience, sendAnnouncement } from "./announcements";
import { moduleStatuses } from "./training";
import { afterShiftReleased } from "./cover";
import { rosterRegulars } from "./regulars";
import { queueCoordinatorEmail, queueEmail, queueEmailAndPush } from "./emails";
import * as T from "./email-templates";
import type { ActionResult } from "./volunteer-actions";

type Admin = Pick<Volunteer, "id" | "firstName" | "lastName">;

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// --- Shifts -------------------------------------------------------------------

export const attendanceStatusSchema = z.enum(["ATTENDED", "NO_SHOW", "CONFIRMED"]);

export async function setAttendance(_admin: Admin, assignmentId: string, status: z.infer<typeof attendanceStatusSchema>): Promise<ActionResult> {
  const { count } = await db.assignment.updateMany({ where: { id: assignmentId, status: { in: ["CONFIRMED", "ATTENDED", "NO_SHOW"] } }, data: status === "ATTENDED" ? { status } : { status, signedInAt: null, signedOutAt: null } });
  if (count === 0) return { ok: false, error: "That person is no longer on this shift.", notFound: true };
  return { ok: true, message: status === "ATTENDED" ? "Marked attended." : status === "NO_SHOW" ? "Marked as no-show." : "Attendance cleared." };
}

export async function removeFromShift(_admin: Admin, assignmentId: string): Promise<ActionResult> {
  const a = await db.assignment.findUnique({ where: { id: assignmentId } });
  if (!a || a.status !== "CONFIRMED") return { ok: false, error: "That person is no longer on this shift.", notFound: true };
  await db.assignment.update({ where: { id: assignmentId }, data: { status: "CANCELLED" } });
  await afterShiftReleased(a.shiftId, null);
  return { ok: true, message: "Removed from shift." };
}

/** The volunteer gets an email and a push, so a booking made over the phone
 *  is in writing and on their phone. */
export async function addToShift(admin: Admin, shiftId: string, volunteerId: string): Promise<ActionResult> {
  const [view, volunteer] = await Promise.all([shiftById(shiftId), db.volunteer.findUnique({ where: { id: volunteerId } })]);
  if (!view || !volunteer) return { ok: false, error: "Not found.", notFound: true };
  if (view.shift.status !== "SCHEDULED") return { ok: false, error: "That shift is cancelled." };
  if (view.confirmed.some((a) => a.volunteerId === volunteerId)) return { ok: false, error: "Already on this shift." };
  const covering = view.isGap;
  const a = await db.assignment.create({ data: { shiftId, volunteerId, source: covering ? "COVER" : "ADMIN", status: "CONFIRMED" } });
  const p = { firstName: volunteer.firstName, shiftName: view.name, dateISO: view.iso, start: view.shift.startTime, end: view.shift.endTime, location: view.location, shiftId, addedBy: admin.firstName, covering };
  const told = await queueEmailAndPush(volunteer, T.shiftAdded(p), T.shiftAddedPush(p), `added:${a.id}`);
  return { ok: true, message: `${volunteer.firstName} added${covering ? " and the gap is covered" : ""}. ${told ? "They have been emailed, and sent a push notification if they use the app." : "No message was sent: this one is turned off for their roles in Emails and import."}` };
}

export function regularsNote(n: number): string {
  return n === 0 ? "" : ` ${n} ${n === 1 ? "regular is" : "regulars are"} on it from their weekly slot.`;
}

/** Publishes a draft as it stands, from the shift page. */
export async function publishShift(_admin: Admin, shiftId: string, callout: boolean): Promise<ActionResult> {
  const view = await shiftById(shiftId, { drafts: true });
  if (!view) return { ok: false, error: "That shift no longer exists.", notFound: true };
  if (!view.isDraft) return { ok: false, error: "That shift is already published." };
  if (view.iso < todayISO()) return { ok: false, error: "That date has passed. Edit the draft to move it first." };
  const { count } = await db.shift.updateMany({ where: { id: shiftId, status: "DRAFT" }, data: { status: "SCHEDULED", publishedAt: new Date() } });
  if (count === 0) return { ok: false, error: "That shift is already published." };
  const regulars = (await db.$transaction((tx) => rosterRegulars(tx, shiftId))).added;
  let told = 0;
  const published = await shiftById(shiftId);
  if (published) {
    if (callout) told = await sendShiftCallout(published);
    await tellLead(published);
  }
  return { ok: true, message: callout ? `Published.${regularsNote(regulars)} ${told} ${told === 1 ? "volunteer has" : "volunteers have"} been emailed, with a push notification for anyone using the app.` : `Published.${regularsNote(regulars)} Volunteers can now see and book it.` };
}

/** Picks who leads a harvest on site: anyone in the harvest pool, or a
 *  coordinator. They are told, and can mark attendance from their phone on
 *  the day. Null takes the lead off. */
export async function setHarvestLead(_admin: Admin, shiftId: string, volunteerId: string | null): Promise<ActionResult> {
  const view = await shiftById(shiftId, { drafts: true });
  if (!view || view.kind !== "HARVEST") return { ok: false, error: "That harvest no longer exists.", notFound: true };
  if (view.shift.status === "CANCELLED") return { ok: false, error: "That harvest is cancelled." };
  if (volunteerId === view.shift.leadId) return { ok: true, message: "No change." };
  if (volunteerId) {
    const lead = await db.volunteer.findFirst({ where: { id: volunteerId, ...LEAD_CANDIDATES }, select: { firstName: true } });
    if (!lead) return { ok: false, error: "Only someone in the harvest pool, or a coordinator, can lead a harvest." };
  }
  await db.shift.update({ where: { id: shiftId }, data: { leadId: volunteerId } });
  const after = volunteerId ? await shiftById(shiftId, { drafts: true }) : null;
  const told = after ? await tellLead(after) : false;
  if (!after?.shift.lead) return { ok: true, message: "Lead removed." };
  const name = after.shift.lead.firstName;
  return { ok: true, message: told ? `${name} is leading this harvest and has been told.` : view.isDraft ? `${name} will lead this harvest, and is told when it is published.` : `${name} is leading this harvest again.` };
}

export const cancelReasonSchema = z.string().trim().max(200, "Keep the reason under 200 characters.");

/** Everyone still booked on the shift gets an email (reaches volunteers
 *  without the app and carries the reason) and a push to their phone, since
 *  the shift may be hours away. Each is logged on their contact timeline. */
export async function cancelShift(admin: Admin, shiftId: string, rawReason: string): Promise<ActionResult> {
  const parsedReason = cancelReasonSchema.safeParse(rawReason);
  if (!parsedReason.success) return { ok: false, error: "Keep the reason under 200 characters." };
  const reason = parsedReason.data || undefined;
  const view = await shiftById(shiftId, { drafts: true });
  if (!view) return { ok: false, error: "Shift not found.", notFound: true };
  if (view.isDraft) return { ok: false, error: "Drafts are deleted, not cancelled." };
  if (view.iso < todayISO()) return { ok: false, error: "That shift has already happened." };
  // Conditional so two coordinators cancelling at once notify volunteers once.
  const { count } = await db.shift.updateMany({ where: { id: shiftId, status: "SCHEDULED" }, data: { status: "CANCELLED" } });
  if (count === 0) return { ok: false, error: "That shift is already cancelled." };

  const already = new Set(
    (await db.email.findMany({ where: { ref: { startsWith: `shift-cancelled:${shiftId}:` } }, select: { ref: true } })).map((e) => e.ref),
  );
  const booked = view.shift.assignments.filter((a) => a.status === "CONFIRMED");
  const when = `${formatDay(view.iso)}, ${formatTimeRange(view.shift.startTime, view.shift.endTime)}`;
  for (const a of booked) {
    const ref = `shift-cancelled:${shiftId}:${a.volunteerId}`;
    if (already.has(ref)) continue;
    const p = { firstName: a.volunteer.firstName, shiftName: view.name, dateISO: view.iso, start: view.shift.startTime, end: view.shift.endTime, shiftId, regular: a.source === "REGULAR", cancelledBy: admin.firstName, reason };
    await queueEmailAndPush(a.volunteer, T.shiftCancelled(p), T.shiftCancelledPush(p), ref);
    await db.contactLog.create({ data: { volunteerId: a.volunteerId, authorId: admin.id, kind: "SHIFT_CANCELLED", summary: `${view.name}, ${when}.${reason ? ` Reason: ${T.sentence(reason)}` : ""}` } });
  }
  const n = booked.length;
  return { ok: true, message: n === 0 ? "Shift cancelled. Nobody was booked on it." : `Shift cancelled. ${n} ${n === 1 ? "volunteer has" : "volunteers have"} been emailed, with a push notification for anyone using the app.` };
}

// --- Absences on behalf of a volunteer ------------------------------------------

export const absenceSchema = z.object({
  volunteerId: z.string(),
  startDate: iso,
  endDate: iso,
  reason: z.enum(["HOLIDAY", "SICK", "OTHER"]),
  note: z.string().trim().max(200).optional(),
});

export async function recordAbsence(_admin: Admin, input: unknown): Promise<ActionResult> {
  const parsed = absenceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the form." };
  const { volunteerId, startDate, endDate, reason, note } = parsed.data;
  if (endDate < startDate) return { ok: false, error: "End date must be on or after the start." };
  const volunteer = await db.volunteer.findUnique({ where: { id: volunteerId } });
  if (!volunteer) return { ok: false, error: "Volunteer not found.", notFound: true };
  const absence = await db.absence.create({ data: { volunteerId, startDate: isoToDate(startDate), endDate: isoToDate(endDate), reason, note: note || null } });
  const affected = await db.assignment.findMany({ where: { volunteerId, status: "CONFIRMED", shift: { date: { gte: isoToDate(startDate), lte: isoToDate(endDate) }, status: "SCHEDULED" } }, select: { id: true, shiftId: true } });
  await db.assignment.updateMany({ where: { id: { in: affected.map((a) => a.id) } }, data: { status: "RELEASED", absenceId: absence.id } });
  for (const a of affected) await afterShiftReleased(a.shiftId, null);
  await queueEmail(volunteer, T.absenceConfirmed({ firstName: volunteer.firstName, startISO: startDate, endISO: endDate, reasonLabel: ABSENCE_REASON_LABEL[reason], releasedCount: affected.length }));
  return { ok: true, message: `${volunteer.firstName} marked away. ${affected.length} ${affected.length === 1 ? "shift" : "shifts"} released.` };
}

// --- Training -------------------------------------------------------------------

/** The name of the module that must come before this one, when the
 *  volunteer has not done it. Stages run in order. */
export async function prerequisiteMissing(volunteerId: string, moduleId: string): Promise<string | null> {
  const mod = await db.trainingModule.findUnique({ where: { id: moduleId }, include: { prerequisite: true } });
  if (!mod?.prerequisite) return null;
  const done = await db.trainingRecord.count({ where: { volunteerId, moduleId: mod.prerequisite.id } });
  return done > 0 ? null : mod.prerequisite.name;
}

export async function markSessionAttendance(_admin: Admin, rsvpId: string, attended: boolean): Promise<ActionResult> {
  const rsvp = await db.sessionRsvp.findUnique({ where: { id: rsvpId }, include: { session: { include: { module: true } }, volunteer: true } });
  if (!rsvp) return { ok: false, error: "RSVP not found.", notFound: true };
  const sessionISO = todayISO(rsvp.session.startsAt);
  if (attended) {
    if (rsvp.attendedAt) return { ok: true, message: `${rsvp.volunteer.firstName} is already marked attended.` };
    const first = await prerequisiteMissing(rsvp.volunteerId, rsvp.session.moduleId);
    if (first) return { ok: false, error: `${rsvp.volunteer.firstName} has not done ${first} yet, and it comes first. Record that, then mark this.` };
    await db.sessionRsvp.update({ where: { id: rsvpId }, data: { attendedAt: new Date() } });
    const expiresISO = rsvp.session.module.validityMonths ? addMonths(sessionISO, rsvp.session.module.validityMonths) : null;
    await db.trainingRecord.create({ data: { volunteerId: rsvp.volunteerId, moduleId: rsvp.session.moduleId, completedAt: isoToDate(sessionISO), expiresAt: expiresISO ? isoToDate(expiresISO) : null, method: "SESSION", sessionId: rsvp.sessionId } });
    await queueEmail(rsvp.volunteer, T.trainingCompleted({ firstName: rsvp.volunteer.firstName, moduleName: rsvp.session.module.name, expiresISO }));
    return { ok: true, message: `${rsvp.volunteer.firstName} marked attended. Record set${expiresISO ? `, next due ${formatDay(expiresISO)}` : ""}.` };
  }
  await db.sessionRsvp.update({ where: { id: rsvpId }, data: { attendedAt: null } });
  await db.trainingRecord.deleteMany({ where: { volunteerId: rsvp.volunteerId, sessionId: rsvp.sessionId } });
  return { ok: true, message: "Attendance cleared." };
}

export const commentSchema = z.string().trim().max(500, "Please keep the comment under 500 characters.");

export const completionSchema = z.object({
  volunteerId: z.string(),
  moduleId: z.string(),
  completedISO: iso,
  comment: commentSchema.optional(),
});

/** The supervisor marks an in-person stage done on the day it happened, which
 *  is not always today. Expiry runs from that date. */
export async function recordCoordinatorCompletion(_admin: Admin, input: unknown): Promise<ActionResult> {
  const parsed = completionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.path[0] === "comment" ? parsed.error.issues[0].message : "Please pick a date." };
  const { volunteerId, moduleId, completedISO, comment } = parsed.data;
  const today = todayISO();
  if (completedISO > today) return { ok: false, error: "The completion date cannot be in the future." };
  const [volunteer, mod] = await Promise.all([db.volunteer.findUnique({ where: { id: volunteerId } }), db.trainingModule.findUnique({ where: { id: moduleId } })]);
  if (!volunteer || !mod) return { ok: false, error: "Not found.", notFound: true };
  if (mod.inDevelopment) return { ok: false, error: `${mod.name} is still in development. Publish it from Training first.` };
  const first = await prerequisiteMissing(volunteerId, moduleId);
  if (first) return { ok: false, error: `${volunteer.firstName} has not done ${first} yet, and it comes first. Record that, then this.` };
  const expiresISO = mod.validityMonths ? addMonths(completedISO, mod.validityMonths) : null;
  await db.trainingRecord.create({ data: { volunteerId, moduleId, completedAt: isoToDate(completedISO), expiresAt: expiresISO ? isoToDate(expiresISO) : null, method: "COORDINATOR", comment: comment || null } });
  await queueEmail(volunteer, T.trainingCompleted({ firstName: volunteer.firstName, moduleName: mod.name, completedISO: completedISO === today ? undefined : completedISO, expiresISO }));
  return { ok: true, message: `${mod.name} recorded for ${volunteer.firstName}${completedISO === today ? "" : `, as of ${formatDay(completedISO)}`}.` };
}

// --- Applications -----------------------------------------------------------------

export async function approveApplication(admin: Admin, id: string): Promise<ActionResult> {
  return approveSignUp(admin, id);
}

export async function declineApplication(_admin: Admin, id: string, note: string): Promise<ActionResult> {
  const { count } = await db.application.updateMany({ where: { id, status: "PENDING" }, data: { status: "DECLINED", reviewedAt: new Date(), reviewNote: note.trim().slice(0, 500) || null } });
  if (count === 0) return { ok: false, error: "That application has already been reviewed.", notFound: true };
  return { ok: true, message: "Application declined." };
}

// --- Volunteer profile (edited by the coordinator, often while on the phone) -------

export async function saveVolunteerNotes(_admin: Admin, volunteerId: string, notes: string): Promise<ActionResult> {
  const { count } = await db.volunteer.updateMany({ where: { id: volunteerId }, data: { notes: notes.trim().slice(0, 5000) || null } });
  if (count === 0) return { ok: false, error: "Volunteer not found.", notFound: true };
  return { ok: true, message: "Notes saved." };
}

export async function setVolunteerRoles(admin: Admin, volunteerId: string, roles: readonly string[]): Promise<ActionResult> {
  const next = sortRoles(roles);
  if (next.length === 0) return { ok: false, error: "Pick at least one role." };
  const [volunteer, modules] = await Promise.all([
    db.volunteer.findUnique({ where: { id: volunteerId }, include: { trainingRecords: true } }),
    db.trainingModule.findMany(),
  ]);
  if (!volunteer) return { ok: false, error: "Volunteer not found.", notFound: true };
  const { added, removed } = await changeRoles(volunteerId, volunteer.roles, next);
  if (added.length + removed.length === 0) return { ok: true, message: "Roles unchanged." };
  // Training that the new roles bring in and the volunteer does not hold yet.
  const statuses = moduleStatuses({ roles: next, joinedAt: volunteer.joinedAt }, modules, volunteer.trainingRecords, todayISO());
  const trainingNeeded = statuses
    .filter((s) => (s.status === "NOT_STARTED" || s.status === "OVERDUE") && s.module.requiredRoles.some((r) => added.includes(r)) && !s.module.requiredRoles.some((r) => volunteer.roles.includes(r)))
    .map((s) => s.module.name);
  const name = fullName(volunteer);
  const summary = [added.length && `Added ${added.map((r) => ROLE_LABEL[r]).join(", ")}`, removed.length && `Removed ${removed.map((r) => ROLE_LABEL[r]).join(", ")}`].filter(Boolean).join(". ");
  await db.contactLog.create({ data: { volunteerId, authorId: admin.id, kind: "ROLES_CHANGED", summary: `${summary}.${trainingNeeded.length ? ` Training needed: ${trainingNeeded.join(", ")}.` : ""}` } });
  await queueCoordinatorEmail({ roles: [...added, ...removed] }, T.rolesChanged({ volunteerName: name, volunteerId, changedBy: fullName(admin), added: added.map((r) => ROLE_LABEL[r]), removed: removed.map((r) => ROLE_LABEL[r]), trainingNeeded }));
  return { ok: true, message: `Roles updated. The coordinators have been emailed${trainingNeeded.length ? `; ${trainingNeeded.length} training ${trainingNeeded.length === 1 ? "module is" : "modules are"} now needed` : ""}.` };
}

export const contactSchema = z.object({
  volunteerId: z.string(),
  kind: z.enum(["CALL", "NOTE"]),
  summary: z.string().trim().min(2).max(1000),
});

export async function logContact(admin: Admin, input: unknown): Promise<ActionResult> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Add a short summary first." };
  const exists = await db.volunteer.count({ where: { id: parsed.data.volunteerId } });
  if (!exists) return { ok: false, error: "Volunteer not found.", notFound: true };
  await db.contactLog.create({ data: { ...parsed.data, authorId: admin.id } });
  return { ok: true, message: parsed.data.kind === "CALL" ? "Call logged." : "Note added." };
}

// --- Announcements --------------------------------------------------------------------

export type AudiencePreviewResult = { ok: true; label: string; count: number; names: string[] } | { ok: false; error: string };

export async function previewAudience(_admin: Admin, target: unknown): Promise<AudiencePreviewResult> {
  const parsed = audienceSchema.safeParse(target);
  if (!parsed.success) return { ok: false, error: "Pick who it goes to." };
  const r = await resolveAudience(parsed.data);
  if (!r) return { ok: false, error: "That shift no longer exists." };
  return { ok: true, label: r.label, count: r.recipients.length, names: r.recipients.slice(0, 8).map((v) => fullName(v)) };
}

export async function announce(admin: Volunteer, input: unknown): Promise<ActionResult> {
  const parsed = announcementSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Add a subject and a message of at least a sentence." };
  const r = await sendAnnouncement(admin, parsed.data);
  if (!r.ok) return r;
  return { ok: true, message: `Sent to ${r.count} ${r.count === 1 ? "volunteer" : "volunteers"}${parsed.data.push ? ", by email and push notification" : " by email"}.` };
}
