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
import { ABSENCE_REASON_LABEL, HARVEST_ROLE, ROLE_LABEL, fullName, normaliseEmail, sortRoles } from "./domain";
import { absoluteUrl } from "./env";
import { changeRoles } from "./roles";
import { approveSignUp } from "./applications";
import { shiftById } from "./roster";
import { sendShiftCallout } from "./callouts";
import { sameSiteInductionImages } from "@satisfy/core/site-form";
import { inductionImagesSchema, readInductionImages } from "./site-image-lists";
import { hasSiteInduction } from "./site-induction";
import { LEAD_CANDIDATES, tellLead, tellSiteInductionChanged } from "./harvest-admin";
import { announcementSchema, audienceSchema, resolveAudience, sendAnnouncement } from "./announcements";
import { moduleStatuses } from "./training";
import { afterShiftReleased } from "./cover";
import { rosterRegulars } from "./regulars";
import { releaseStaff, usualStaff } from "./staff";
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

// --- One-off shifts: harvests, extra sorting mornings. Draft first if needed ---

const time = z.string().regex(/^\d{2}:\d{2}$/);
const httpsLink = z.union([z.literal(""), z.url({ protocol: /^https$/, error: "The link must start with https://" }).max(500)]);

export const shiftFormSchema = z.object({
  /** Set when editing. */
  id: z.string().optional(),
  templateId: z.string().min(1),
  date: iso,
  startTime: time,
  endTime: time,
  title: z.string().trim().max(80),
  location: z.string().trim().max(160),
  /** A map link for the location, such as a Google Maps share link. */
  mapUrl: httpsLink.default(""),
  notes: z.string().trim().max(1000),
  /** A harvest's site induction: the words, a link to a document, or both. */
  siteInduction: z.string().trim().max(6000),
  siteInductionUrl: httpsLink,
  /** Its photos and maps, added on the site form. The app leaves these out,
   *  which keeps the ones there. */
  siteInductionImages: inductionImagesSchema.optional(),
  capacity: z.number().int().min(1).max(60),
  needed: z.number().int().min(1).max(60),
  /** Save as a draft (false) or make it visible and bookable (true). */
  publish: z.boolean(),
  /** On publishing, email and push everyone who holds the role. */
  callout: z.boolean(),
});
export type ShiftFormInput = z.input<typeof shiftFormSchema>;
/** Errors about one field name it, so the form can show them beside it. */
export type ShiftFormResult = ActionResult & { id?: string; field?: keyof ShiftFormInput };

const LINK_FIELDS = ["mapUrl", "siteInductionUrl"] as const;

/** Creates or edits a one-off shift, from the admin's shift form or a
 *  harvest planned in the app. A new weekly-type shift starts with the
 *  shift type's usual staff member for that weekday. */
export async function saveShift(_admin: Admin, input: unknown): Promise<ShiftFormResult> {
  const parsed = shiftFormSchema.safeParse(input);
  if (!parsed.success) {
    const link = parsed.error.issues.find((i) => (LINK_FIELDS as readonly PropertyKey[]).includes(i.path[0]!));
    return link ? { ok: false, error: "The link must start with https://", field: link.path[0] as (typeof LINK_FIELDS)[number] } : { ok: false, error: "Please check the shift details." };
  }
  const d = parsed.data;
  if (d.endTime <= d.startTime) return { ok: false, error: "End time must be after the start time.", field: "endTime" };
  if (d.needed > d.capacity) return { ok: false, error: "Pickers needed cannot be more than the maximum.", field: "needed" };
  if (d.date < todayISO()) return { ok: false, error: "The date cannot be in the past.", field: "date" };
  const template = await db.shiftTemplate.findUnique({ where: { id: d.templateId } });
  if (!template || !template.active) return { ok: false, error: "That shift type is no longer available." };
  // A draft can be rough; a published harvest goes out in a callout.
  if (d.publish && template.kind === "HARVEST" && (!d.title || !d.location)) return { ok: false, error: "Add what's being picked and where before publishing.", field: !d.title ? "title" : "location" };
  const before = d.id ? await shiftById(d.id, { drafts: true }) : null;
  if (d.id && !before) return { ok: false, error: "That shift no longer exists.", notFound: true };
  if (before && before.shift.templateId !== d.templateId) return { ok: false, error: "A shift cannot change its type." };
  if (before?.shift.status === "CANCELLED") return { ok: false, error: "That shift is cancelled." };
  if (before && d.capacity < before.confirmedCount) return { ok: false, error: `${before.confirmedCount} people are already on it, so the maximum cannot be lower than that.`, field: "capacity" };
  if (before && before.shift.status === "SCHEDULED" && !d.publish) return { ok: false, error: "A published shift cannot go back to draft. Cancel it instead." };

  const publishing = d.publish && before?.shift.status !== "SCHEDULED";
  // Only harvests have a site induction. Changing it asks again.
  const harvest = template.kind === "HARVEST";
  const imagesBefore = readInductionImages(before?.shift.siteInductionImages);
  const siteInductionImages = harvest ? (d.siteInductionImages ?? imagesBefore) : [];
  const induction = { siteInductionImages, siteInduction: (harvest && d.siteInduction) || null, siteInductionUrl: (harvest && d.siteInductionUrl) || null };
  const inductionChanged = induction.siteInduction !== (before?.shift.siteInduction ?? null) || induction.siteInductionUrl !== (before?.shift.siteInductionUrl ?? null) || !sameSiteInductionImages(siteInductionImages, imagesBefore);
  const hasInduction = hasSiteInduction(induction);
  const data = {
    ...induction,
    ...(inductionChanged ? { siteInductionUpdatedAt: hasInduction ? new Date() : null } : {}),
    templateId: d.templateId,
    date: isoToDate(d.date),
    startTime: d.startTime,
    endTime: d.endTime,
    title: d.title || null,
    location: d.location || null,
    mapUrl: d.mapUrl || null,
    notes: d.notes || null,
    capacity: d.capacity,
    needed: d.needed,
    status: d.publish ? ("SCHEDULED" as const) : ("DRAFT" as const),
    ...(publishing ? { publishedAt: new Date() } : {}),
  };
  const shift = before
    ? await db.shift.update({ where: { id: before.shift.id }, data })
    : await db.shift.create({ data: { ...data, staffId: harvest ? null : await usualStaff(d.templateId, d.date) } });
  // A weekly shift added by hand gets its regulars, as the bulk scheduler
  // gives them, once it is published.
  const regulars = publishing ? (await db.$transaction((tx) => rosterRegulars(tx, shift.id))).added : 0;
  let told = 0;
  let reread = 0;
  const after = d.publish ? await shiftById(shift.id) : null;
  if (after) {
    if (publishing && d.callout) told = await sendShiftCallout(after);
    if (publishing) await tellLead(after);
    if (inductionChanged && hasInduction && !publishing) reread = await tellSiteInductionChanged(after);
  }
  const message = !d.publish
    ? "Saved as a draft. Only coordinators can see it."
    : publishing
      ? `Published.${regularsNote(regulars)}${d.callout ? ` ${told} ${told === 1 ? "volunteer has" : "volunteers have"} been emailed, with a push notification for anyone using the app.` : " Volunteers can now see and book it."}`
      : reread > 0
        ? `Saved. ${reread} ${reread === 1 ? "person signed up has" : "people signed up have"} been asked to read the site induction again.`
        : before && before.confirmedCount > 0
          ? "Saved. Use Message crew to tell the people booked on it what changed."
          : "Saved.";
  return { ok: true, message, id: shift.id };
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
  // An employee or coordinator away is also taken off the days they drive,
  // supervise or train, so those show up as needing someone.
  const duties = volunteer.role === "VOLUNTEER" ? [] : await releaseStaff(volunteerId, startDate, endDate);
  await queueEmail(volunteer, T.absenceConfirmed({ firstName: volunteer.firstName, startISO: startDate, endISO: endDate, reasonLabel: ABSENCE_REASON_LABEL[reason], releasedCount: affected.length }));
  const dutyNote = duties.length ? ` Also taken off as staff on ${duties.slice(0, 3).join("; ")}${duties.length > 3 ? ` and ${duties.length - 3} more` : ""}: pick someone else for ${duties.length === 1 ? "it" : "each"}.` : "";
  return { ok: true, message: `${volunteer.firstName} marked away. ${affected.length} ${affected.length === 1 ? "shift" : "shifts"} released.${dutyNote}` };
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

const OPEN_APPLICATION = { in: ["PENDING", "WAITLISTED"] as ("PENDING" | "WAITLISTED")[] };

/** The Harvest only form, for the emails that tell someone they have no
 *  place yet: harvests have no waiting list. Null for someone in the harvest
 *  pool already. */
async function harvestFormFor(email: string): Promise<string | null> {
  const harvesting = await db.volunteer.count({ where: { email: normaliseEmail(email), status: "ACTIVE", roles: { has: HARVEST_ROLE } } });
  return harvesting > 0 ? null : absoluteUrl("/sign-up/harvest");
}

export const declineSchema = z.object({
  /** Kept on the record for coordinators. */
  note: z.string().trim().max(500).default(""),
  /** Tell the applicant, with `message` if given. */
  email: z.boolean().default(false),
  message: z.string().trim().max(1500).default(""),
});

/** Declines a sign-up, pending or waitlisted. The applicant hears only when
 *  the coordinator chooses to tell them. */
export async function declineApplication(_admin: Admin, id: string, input: z.input<typeof declineSchema>): Promise<ActionResult> {
  const parsed = declineSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "The note or message is too long." };
  const { note, email, message } = parsed.data;
  const application = await db.application.findFirst({ where: { id, status: OPEN_APPLICATION } });
  if (!application) return { ok: false, error: "That application has already been reviewed.", notFound: true };
  await db.application.update({ where: { id }, data: { status: "DECLINED", reviewedAt: new Date(), reviewNote: note || null } });
  if (!email) return { ok: true, message: "Application declined." };
  const told = await queueEmail({ applicationId: id, firstName: application.firstName, lastName: application.lastName, email: application.email }, T.applicationDeclined({ firstName: application.firstName, note: message || null, harvestLink: await harvestFormFor(application.email) }), `application-declined:${id}`);
  return { ok: true, message: told ? `Application declined. ${application.firstName} has been emailed.` : "Application declined. No email was sent: this one is turned off in Emails and import." };
}

export const waitlistSchema = z.object({ message: z.string().trim().max(1500).default("") });

/** Puts a sign-up on hold until there is room: it leaves the review list
 *  for the waitlist, and the applicant is told, with `message` if given.
 *  Approve or decline it from the waitlist later. */
export async function waitlistApplication(_admin: Admin, id: string, input: z.input<typeof waitlistSchema>): Promise<ActionResult> {
  const parsed = waitlistSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "The message is too long." };
  const application = await db.application.findFirst({ where: { id, status: "PENDING" } });
  if (!application) return { ok: false, error: "That application has already been reviewed.", notFound: true };
  await db.application.update({ where: { id }, data: { status: "WAITLISTED", reviewedAt: new Date() } });
  const told = await queueEmail({ applicationId: id, firstName: application.firstName, lastName: application.lastName, email: application.email }, T.applicationWaitlisted({ firstName: application.firstName, note: parsed.data.message || null, harvestLink: await harvestFormFor(application.email) }), `application-waitlisted:${id}`);
  return { ok: true, message: told ? `On the waitlist. ${application.firstName} has been emailed.` : "On the waitlist. No email was sent: this one is turned off in Emails and import." };
}

// --- Volunteer profile (edited by the coordinator, often while on the phone) -------

export const firstAidSchema = z
  .object({ onISO: iso.nullable(), expiresISO: iso.nullable() })
  .refine((f) => !f.onISO || !f.expiresISO || f.expiresISO > f.onISO, { message: "The expiry must be after the date it was gained.", path: ["expiresISO"] });

/** Records someone's first aid certificate. A record only: it does not gate
 *  any shift, and shows as a "+" beside their name on rosters while current. */
export async function setFirstAid(admin: Admin, volunteerId: string, input: unknown): Promise<ActionResult> {
  const parsed = firstAidSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message.startsWith("The expiry") ? parsed.error.issues[0].message : "Please check the dates." };
  const { onISO, expiresISO } = parsed.data;
  if (onISO && onISO > todayISO()) return { ok: false, error: "The date it was gained cannot be in the future." };
  const volunteer = await db.volunteer.findUnique({ where: { id: volunteerId }, select: { firstAidOn: true, firstAidExpiresOn: true } });
  if (!volunteer) return { ok: false, error: "Volunteer not found.", notFound: true };
  await db.volunteer.update({ where: { id: volunteerId }, data: { firstAidOn: onISO ? isoToDate(onISO) : null, firstAidExpiresOn: expiresISO ? isoToDate(expiresISO) : null } });
  const cleared = !onISO && !expiresISO;
  const summary = cleared ? "First aid certificate removed." : `First aid certificate recorded${onISO ? `, gained ${formatDay(onISO)}` : ""}${expiresISO ? `, expires ${formatDay(expiresISO)}` : ""}.`;
  await db.contactLog.create({ data: { volunteerId, authorId: admin.id, kind: "NOTE", summary } });
  return { ok: true, message: cleared ? "First aid certificate removed." : "First aid certificate saved." };
}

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
