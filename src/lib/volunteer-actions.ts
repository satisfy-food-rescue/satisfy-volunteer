// What a volunteer can change, shared by the web server actions
// (src/app/app/actions.ts) and the native app's route handlers
// (src/app/api/mobile). Each takes the signed-in volunteer first; callers
// authenticate. Messages are written for the volunteer and shown as is.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Document, Volunteer } from "@/generated/prisma/client";
import { db } from "./db";
import { addMonths, daysBetween, isoToDate, nzClock, shiftEnded, todayISO, dateToISO } from "./dates";
import { ABSENCE_REASON_LABEL, HARVEST_ROLE, TRAINING_ROLE, fullName, volunteerRolesOf, type VolunteerRole } from "./domain";
import { eligibilityFor, sessionUnwantedReason } from "./training";
import { changeRoles } from "./roles";
import { trainingLock } from "./induction";
import { joinPoolIfCoordinator } from "./admin-access";
import { shiftById, shiftName } from "./roster";
import { afterShiftReleased } from "./cover";
import { releaseStaff } from "./staff";
import { trainingContext } from "./volunteer-data";
import { inductionFor } from "./induction-data";
import { queueCoordinatorEmail, queueEmail } from "./emails";
import { SITE_INDUCTION_REQUIRED, hasSiteInduction, needsSiteInduction } from "./site-induction";
import { CONSENT_LOCKED } from "@satisfy/core/domain";
import { attendanceChange, canMarkAttendance } from "./attendance";
import { isDemo } from "./env";
import * as T from "./email-templates";

/** `notFound` lets the API answer 404 instead of 422; the web ignores it. */
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string; notFound?: true };

function revalidateAll() {
  revalidatePath("/app", "layout");
  revalidatePath("/admin", "layout");
}

export const bookSchema = z.object({
  /** Ticked "I have read and accept the site induction" (harvests that have one). */
  acceptSiteInduction: z.boolean().optional(),
});

export async function bookShift(me: Volunteer, shiftId: string, input: z.infer<typeof bookSchema> = {}): Promise<ActionResult> {
  const view = await shiftById(shiftId);
  if (!view) return { ok: false, error: "That shift no longer exists.", notFound: true };
  const now = new Date();
  const today = todayISO(now);
  if (shiftEnded(view.iso, view.shift.endTime, today, nzClock(now))) return { ok: false, error: "That shift has already happened." };
  if (view.shift.status !== "SCHEDULED") return { ok: false, error: "That shift has been cancelled." };
  if (view.confirmed.some((a) => a.volunteerId === me.id)) return { ok: false, error: "You are already on this shift." };
  const { statuses, induction } = await trainingContext(me, today);
  const elig = eligibilityFor(me, view.kind, statuses, induction);
  if (!elig.eligible) return { ok: false, error: elig.reason ?? "You are not eligible for this shift yet." };
  if (view.isFull) return { ok: false, error: "This shift is full." };
  const sameDay = await db.assignment.findFirst({
    where: { volunteerId: me.id, status: { in: ["CONFIRMED", "ATTENDED"] }, shift: { date: view.shift.date, status: "SCHEDULED" } },
    include: { shift: { include: { template: true } } },
  });
  if (sameDay) return { ok: false, error: `You're already on ${shiftName(sameDay.shift)} that day.` };
  const accepting = Boolean(input.acceptSiteInduction) && hasSiteInduction(view.shift);
  if (needsSiteInduction(view.shift, me.id) && !accepting) return { ok: false, error: SITE_INDUCTION_REQUIRED };

  const covering = view.isGap;
  await db.$transaction([
    db.assignment.create({
      data: { shiftId, volunteerId: me.id, source: covering ? "COVER" : "BOOKED", status: "CONFIRMED" },
    }),
    ...(accepting ? [acceptanceUpsert(shiftId, me.id)] : []),
  ]);
  await joinPoolIfCoordinator(me);
  if (covering) {
    await queueEmail(me, T.coverConfirmed({ firstName: me.firstName, shiftName: view.name, dateISO: view.iso, start: view.shift.startTime, end: view.shift.endTime, shiftId }));
  }
  revalidateAll();
  return { ok: true, message: covering ? "Ka pai, you're covering this shift." : view.kind === "HARVEST" ? "You're on. See you at the harvest." : "You're booked on." };
}

function acceptanceUpsert(shiftId: string, volunteerId: string) {
  const acceptedAt = new Date();
  return db.siteInductionAcceptance.upsert({
    where: { shiftId_volunteerId: { shiftId, volunteerId } },
    create: { shiftId, volunteerId, acceptedAt },
    update: { acceptedAt },
  });
}

/** Accepts a harvest's site induction after signing up: when a coordinator
 *  put them on it, or it changed since they accepted. */
export async function acceptSiteInduction(me: Volunteer, shiftId: string): Promise<ActionResult> {
  const view = await shiftById(shiftId);
  if (!view || !hasSiteInduction(view.shift)) return { ok: false, error: "That site induction is no longer available.", notFound: true };
  if (view.shift.status !== "SCHEDULED") return { ok: false, error: "That harvest has been cancelled." };
  if (view.iso < todayISO()) return { ok: false, error: "That harvest has already happened." };
  await acceptanceUpsert(shiftId, me.id);
  revalidateAll();
  return { ok: true, message: "Thank you. You have accepted the site induction." };
}

export const attendanceSchema = z.object({
  assignmentId: z.string().min(1),
  /** CONFIRMED clears it. SIGNED_OUT: they have left, on the day only. */
  status: z.enum(["ATTENDED", "NO_SHOW", "CONFIRMED", "SIGNED_OUT"]),
});

/** A harvest's lead, or a coordinator, marks who turned up, from their phone. */
export async function markAttendance(me: Volunteer, input: z.infer<typeof attendanceSchema>): Promise<ActionResult> {
  const a = await db.assignment.findUnique({ where: { id: input.assignmentId }, include: { volunteer: { select: { firstName: true } } } });
  const view = a ? await shiftById(a.shiftId) : null;
  if (!a || !view || !view.confirmed.some((c) => c.id === a.id)) return { ok: false, error: "That person is no longer on this harvest.", notFound: true };
  if (!canMarkAttendance(me, view, todayISO())) {
    return { ok: false, error: view.iso > todayISO() ? "Attendance opens on the day of the harvest." : "You can't mark attendance for this harvest. Ask a coordinator." };
  }
  const onTheDay = view.iso === todayISO();
  const data = attendanceChange(input.status, a, onTheDay);
  if (!data) return { ok: false, error: onTheDay ? "Sign them in first." : "Signing out is only for the day of the harvest." };
  await db.assignment.update({ where: { id: a.id }, data });
  revalidateAll();
  const name = a.volunteer.firstName;
  const messages = {
    ATTENDED: !onTheDay ? `${name} marked as attended.` : a.signedOutAt ? `${name} is back on site.` : `${name} signed in.`,
    SIGNED_OUT: `${name} signed out.`,
    NO_SHOW: `${name} marked as a no-show.`,
    CONFIRMED: `${name}'s attendance cleared.`,
  };
  return { ok: true, message: messages[input.status] };
}

export async function cancelBooking(me: Volunteer, assignmentId: string): Promise<ActionResult> {
  const a = await db.assignment.findUnique({ where: { id: assignmentId }, include: { shift: true } });
  if (!a || a.volunteerId !== me.id) return { ok: false, error: "Booking not found.", notFound: true };
  if (a.source === "REGULAR") return { ok: false, error: "This is your regular slot. Use Mark me away instead." };
  const now = new Date();
  if (shiftEnded(dateToISO(a.shift.date), a.shift.endTime, todayISO(now), nzClock(now))) return { ok: false, error: "That shift has already happened." };
  // The lead was picked by a coordinator, who finds someone else.
  if (a.shift.leadId === me.id) return { ok: false, error: "You're leading this harvest. Let a coordinator know if you can't make it." };
  // Only a confirmed booking can be cancelled, and only once: not one already
  // cancelled (which would alert the coordinator again), nor attendance the
  // coordinator has marked.
  const { count } = await db.assignment.updateMany({ where: { id: assignmentId, volunteerId: me.id, status: "CONFIRMED" }, data: { status: "CANCELLED" } });
  if (count === 0) return { ok: false, error: a.status === "CANCELLED" ? "That booking is already cancelled." : "That booking can no longer be cancelled." };
  // A cancelled booking is never confirmed again, so its id names the release.
  await afterShiftReleased(a.shiftId, { cause: `${fullName(me)} cancelled`, key: assignmentId });
  revalidateAll();
  return { ok: true, message: "Booking cancelled." };
}

export const awaySchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.enum(["HOLIDAY", "SICK", "OTHER"]),
  note: z.string().trim().max(200).optional(),
});

export async function markAway(me: Volunteer, input: z.infer<typeof awaySchema>): Promise<ActionResult> {
  const parsed = awaySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the dates and reason." };
  const { startDate, endDate, reason, note } = parsed.data;
  const today = todayISO();
  if (startDate < today) return { ok: false, error: "The start date cannot be in the past." };
  if (endDate < startDate) return { ok: false, error: "The end date must be on or after the start date." };
  if (daysBetween(startDate, endDate) > 90) return { ok: false, error: "Absences longer than 90 days: please talk to the coordinator." };

  const absence = await db.absence.create({
    data: { volunteerId: me.id, startDate: isoToDate(startDate), endDate: isoToDate(endDate), reason, note: note || null },
  });
  const affected = await db.assignment.findMany({
    where: { volunteerId: me.id, status: "CONFIRMED", shift: { date: { gte: isoToDate(startDate), lte: isoToDate(endDate) }, status: "SCHEDULED" } },
    select: { id: true, shiftId: true },
  });
  await db.assignment.updateMany({
    where: { id: { in: affected.map((a) => a.id) } },
    data: { status: "RELEASED", absenceId: absence.id },
  });
  await queueEmail(me, T.absenceConfirmed({ firstName: me.firstName, startISO: startDate, endISO: endDate, reasonLabel: ABSENCE_REASON_LABEL[reason], releasedCount: affected.length }));
  // A coordinator who volunteers is also taken off the days they drive,
  // supervise or train, which then show as needing someone.
  if (me.role !== "VOLUNTEER") await releaseStaff(me.id, startDate, endDate);
  for (const a of affected) {
    await afterShiftReleased(a.shiftId, { cause: `${fullName(me)} marked away (${ABSENCE_REASON_LABEL[reason].toLowerCase()})`, key: `${a.id}:${absence.id}` });
  }
  revalidateAll();
  return { ok: true, message: affected.length === 0 ? "Marked away. No regular shifts fall in that period." : `Marked away. ${affected.length} ${affected.length === 1 ? "shift" : "shifts"} released for cover.` };
}

export async function removeAbsence(me: Volunteer, absenceId: string): Promise<ActionResult> {
  const absence = await db.absence.findUnique({ where: { id: absenceId } });
  if (!absence || absence.volunteerId !== me.id) return { ok: false, error: "Absence not found.", notFound: true };
  const today = todayISO();
  // Restore released shifts that are still in the future and not yet covered.
  const released = await db.assignment.findMany({ where: { absenceId, status: "RELEASED" }, include: { shift: { include: { assignments: true } } } });
  for (const r of released) {
    const iso = dateToISO(r.shift.date);
    const covered = r.shift.assignments.some((x) => x.status === "CONFIRMED" && x.source === "COVER");
    await db.assignment.update({ where: { id: r.id }, data: iso >= today && !covered ? { status: "CONFIRMED", absenceId: null } : { status: "CANCELLED" } });
  }
  await db.absence.delete({ where: { id: absenceId } });
  revalidateAll();
  return { ok: true, message: "Absence removed. Your regular shifts are back on." };
}

export async function completeOnlineModule(me: Volunteer, moduleId: string): Promise<ActionResult> {
  const mod = await db.trainingModule.findUnique({ where: { id: moduleId } });
  if (!mod) return { ok: false, error: "Module not found.", notFound: true };
  if (mod.delivery !== "ONLINE_CONFIRM") return { ok: false, error: "This module is completed in person." };
  const today = todayISO();
  const { statuses, induction } = await trainingContext(me, today);
  const lock = trainingLock(me, statuses.find((s) => s.module.id === mod.id)!, induction);
  if (lock) return { ok: false, error: lock };
  const expiresISO = mod.validityMonths ? addMonths(today, mod.validityMonths) : null;
  await db.trainingRecord.create({
    data: { volunteerId: me.id, moduleId, completedAt: isoToDate(today), expiresAt: expiresISO ? isoToDate(expiresISO) : null, method: "ONLINE" },
  });
  await queueEmail(me, T.trainingCompleted({ firstName: me.firstName, moduleName: mod.name, expiresISO }));
  await joinPoolIfCoordinator(me);
  revalidateAll();
  return { ok: true, message: `${mod.name} recorded. ${expiresISO ? "Next refresher in " + mod.validityMonths + " months." : ""}`.trim() };
}

export const rsvpSchema = z.object({ going: z.boolean() });

export async function rsvpSession(me: Volunteer, sessionId: string, going: boolean): Promise<ActionResult> {
  const session = await db.trainingSession.findUnique({ where: { id: sessionId }, include: { module: true, rsvps: true } });
  if (!session) return { ok: false, error: "Session not found.", notFound: true };
  if (going && session.rsvps.filter((r) => r.status === "GOING" && r.volunteerId !== me.id).length >= session.capacity) {
    return { ok: false, error: "This session is full. The coordinator will schedule another." };
  }
  if (going) {
    const { statuses, induction } = await trainingContext(me);
    const status = statuses.find((s) => s.module.id === session.moduleId);
    const alreadyGoing = session.rsvps.some((r) => r.volunteerId === me.id && r.status === "GOING");
    const unwanted = alreadyGoing ? null : sessionUnwantedReason(status);
    if (unwanted) return { ok: false, error: unwanted };
    const lock = status ? trainingLock(me, status, induction) : null;
    if (lock) return { ok: false, error: lock };
  }
  await db.sessionRsvp.upsert({
    where: { sessionId_volunteerId: { sessionId, volunteerId: me.id } },
    create: { sessionId, volunteerId: me.id, status: going ? "GOING" : "DECLINED" },
    update: { status: going ? "GOING" : "DECLINED" },
  });
  if (going) {
    await queueEmail(me, T.sessionConfirmed({ firstName: me.firstName, moduleName: session.module.name, startsAt: session.startsAt, location: session.location }));
    await joinPoolIfCoordinator(me);
  }
  revalidateAll();
  return { ok: true, message: going ? "You're booked in." : "Noted, you can't make this one." };
}

/** The agreements ticked, each at the version the volunteer read. */
export const signAgreementsSchema = z.object({
  agreements: z.array(z.object({ id: z.string().min(1), version: z.number().int().min(1) })).min(1).max(20),
});

/** Signs agreements from the induction page: a tick box per agreement, then
 *  one button. A version published since the page loaded is not signed, so
 *  nobody agrees to words they have not seen. */
export async function signAgreements(me: Volunteer, input: z.infer<typeof signAgreementsSchema>): Promise<ActionResult> {
  const parsed = signAgreementsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Tick each box first." };
  const induction = await inductionFor(me);
  const toSign: Document[] = [];
  for (const { id, version } of parsed.data.agreements) {
    const a = induction.agreements.find((x) => x.document.id === id);
    if (!a) return { ok: false, error: "That agreement is no longer in use. Reload the page.", notFound: true };
    if (a.document.version !== version) return { ok: false, error: `The ${a.document.title} has just been updated. Read the new version, then tick it again.` };
    if (a.status === "UNSIGNED" || a.status === "UPDATED") toSign.push(a.document);
  }
  if (toSign.length === 0) return { ok: true, message: "Already done. Thank you." };
  await db.documentAcknowledgement.createMany({ data: toSign.map((d) => ({ documentId: d.id, volunteerId: me.id, version: d.version })), skipDuplicates: true });
  const name = (d: (typeof toSign)[number]) => (d.version > 1 ? `${d.title} (version ${d.version})` : d.title);
  const list = (items: string[]) => (items.length === 1 ? items[0] : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
  const signed = toSign.filter((d) => d.acceptance !== "READ").map(name);
  const read = toSign.filter((d) => d.acceptance === "READ").map(name);
  const summary = [signed.length > 0 && `Signed the ${list(signed)}`, read.length > 0 && `${signed.length > 0 ? "read" : "Read"} and understood the ${list(read)}`].filter(Boolean).join(", and ");
  await db.contactLog.create({ data: { volunteerId: me.id, authorId: me.id, kind: "AGREEMENT_SIGNED", summary: `${summary}.` } });
  revalidateAll();
  if (toSign.length > 1) return { ok: true, message: read.length === 0 ? "Agreements signed. Thank you." : "All done. Thank you." };
  return { ok: true, message: `${toSign[0]!.title} ${read.length > 0 ? "confirmed" : "signed"}. Thank you.` };
}

export const acknowledgeSchema = z.object({ version: z.number().int().min(1) });

/** "I have read this version" on a policy. Only app builds up to 1.0.3 send
 *  it (POST /api/mobile/policies/:id/acknowledge): policies are no longer
 *  ticked, and the record does not show anywhere. */
export async function acknowledgeDocument(me: Volunteer, documentId: string, version: number): Promise<ActionResult> {
  const doc = await db.document.findUnique({ where: { id: documentId } });
  if (!doc || doc.archived || (doc.kind !== "POLICY" && doc.kind !== "HEALTH_SAFETY") || (doc.roles.length > 0 && !doc.roles.some((r) => me.roles.includes(r)))) {
    return { ok: false, error: "That policy is no longer available.", notFound: true };
  }
  if (doc.version !== version) return { ok: false, error: `The ${doc.title} has just been updated. Read the new version, then confirm.` };
  await db.documentAcknowledgement.createMany({ data: [{ documentId: doc.id, volunteerId: me.id, version: doc.version }], skipDuplicates: true });
  revalidateAll();
  return { ok: true, message: "Thanks for reading it." };
}

export const harvestPoolSchema = z.object({ inPool: z.boolean() });

/** The harvest pool is the HARVEST role, the one role volunteers manage
 *  themselves. Joining brings in the harvest training; harvest shifts stay
 *  locked until it is done. Leaving keeps any harvests already booked. */
export async function setHarvestPool(me: Volunteer, inPool: boolean): Promise<ActionResult> {
  const roles = me.roles;
  const next: VolunteerRole[] = inPool ? [...roles, HARVEST_ROLE] : roles.filter((r) => r !== HARVEST_ROLE);
  if (next.length === 0) return { ok: false, error: "Harvests are your only role, so ask the coordinator if you'd like to stop volunteering." };
  const { added, removed } = await changeRoles(me.id, roles, next);
  // An employee who joins the pool volunteers too, and is in the volunteer
  // lists while they hold a volunteer role.
  if (me.role === "STAFF") await db.volunteer.update({ where: { id: me.id }, data: { alsoVolunteers: volunteerRolesOf({ roles: next }).length > 0 } });
  if (added.length + removed.length > 0) {
    await db.contactLog.create({ data: { volunteerId: me.id, authorId: me.id, kind: "ROLES_CHANGED", summary: inPool ? "Joined the harvest pool." : "Left the harvest pool." } });
  }
  revalidateAll();
  return { ok: true, message: inPool ? "You're in the harvest pool." : "You've left the harvest pool." };
}

/** Blank, or four digits. Shared with the coordinator's profile form. */
export const postcodeSchema = z.string().trim().regex(/^(\d{4})?$/, "Enter a postcode with 4 digits, like 7400.");
/** Undefined stays undefined (unchanged); blank clears the field. */
const orNull = (v: string | undefined) => (v === undefined ? undefined : v || null);

export const profileSchema = z.object({
  phone: z.string().trim().max(30),
  // Left out by app builds before 1.0.10: unchanged then.
  streetAddress: z.string().trim().max(120).optional(),
  suburb: z.string().trim().max(60),
  postcode: postcodeSchema.optional(),
  emergencyName: z.string().trim().max(80),
  emergencyPhone: z.string().trim().max(30),
  availabilityNote: z.string().trim().max(300),
  lastMinuteOk: z.boolean(),
});

export async function updateProfile(me: Volunteer, input: z.infer<typeof profileSchema>): Promise<ActionResult> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.path[0] === "postcode" ? parsed.error.issues[0].message : "Please check the form." };
  const d = parsed.data;
  await db.volunteer.update({
    where: { id: me.id },
    data: { phone: d.phone || null, streetAddress: orNull(d.streetAddress), suburb: d.suburb || null, postcode: orNull(d.postcode), emergencyName: d.emergencyName || null, emergencyPhone: d.emergencyPhone || null, availabilityNote: d.availabilityNote || null, lastMinuteOk: d.lastMinuteOk },
  });
  revalidateAll();
  return { ok: true, message: "Profile saved." };
}

export const consentSchema = z.object({ photo: z.boolean(), video: z.boolean() });

/** Photo and video consent, from the induction or the profile. A volunteer
 *  answers once: after that, a change goes through a coordinator, who makes
 *  it on their profile. The coordinators see it in Reports. */
export async function setConsent(me: Volunteer, input: z.infer<typeof consentSchema>): Promise<ActionResult> {
  const parsed = consentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Answer both questions first." };
  const { photo, video } = parsed.data;
  if (me.photoConsent === photo && me.videoConsent === video) return { ok: true, message: "Saved. Thank you." };
  if ((me.photoConsent !== null && me.photoConsent !== photo) || (me.videoConsent !== null && me.videoConsent !== video)) {
    return { ok: false, error: CONSENT_LOCKED };
  }
  await db.volunteer.update({ where: { id: me.id }, data: { photoConsent: photo, videoConsent: video, consentAt: new Date() } });
  await db.contactLog.create({ data: { volunteerId: me.id, authorId: me.id, kind: "PROFILE_UPDATED", summary: `Photos: ${photo ? "yes" : "no"}. Video: ${video ? "yes" : "no"}.` } });
  revalidateAll();
  return { ok: true, message: "Saved. Thank you." };
}

export const roleRequestSchema = z.object({ message: z.string() });

/** A volunteer asks for a different role, or a harvest-only volunteer asks to
 *  help regularly. It is only a request: the coordinators are emailed and a
 *  coordinator changes the roles from the profile if they agree. */
export async function requestRoleChange(me: Volunteer, message: string): Promise<ActionResult> {
  const text = message.trim();
  if (text.length < 3) return { ok: false, error: "Tell the coordinator what you would like to change." };
  if (text.length > 500) return { ok: false, error: "Please keep it under 500 characters." };
  await db.contactLog.create({ data: { volunteerId: me.id, authorId: me.id, kind: "ROLE_REQUEST", summary: text } });
  await queueCoordinatorEmail({ roles: [...me.roles, TRAINING_ROLE] }, T.roleChangeRequest({ volunteerName: fullName(me), volunteerId: me.id, message: text }));
  revalidateAll();
  return { ok: true, message: "Sent to the coordinator. They will be in touch." };
}

/** What a deleted account is left as: a row that keeps the roster and
 *  training history adding up without saying who it was. The address is
 *  unique (the column is) and undeliverable, and it frees the real one. */
export function deletedVolunteerData(id: string) {
  return {
    firstName: "Deleted",
    lastName: "volunteer",
    email: `deleted-${id}@deleted.invalid`,
    phone: null,
    streetAddress: null,
    suburb: null,
    postcode: null,
    birthYear: null,
    emergencyName: null,
    emergencyPhone: null,
    availabilityNote: null,
    notes: null,
    infoodleId: null,
    infoodleSyncedAt: null,
    passwordHash: null,
    emailVerifiedAt: null,
    lastSignInAt: null,
    status: "DELETED" as const,
    isRegular: false,
    lastMinuteOk: false,
  };
}

/** The volunteer closes their own account, for good. The app stores let
 *  volunteers sign up, so they require this to be possible in the app, and
 *  the Privacy Act gives people the right anyway. It happens at once: every
 *  session, passkey, connected account and phone goes, so do their absences,
 *  messages and the coordinator's notes about them, and the row is left as
 *  "Deleted volunteer" so past shifts and training still add up. Upcoming
 *  shifts and regular slots are released like a deactivation. The
 *  coordinator is told by email, which is the one place the name remains. */
export async function deleteMyAccount(me: Volunteer): Promise<ActionResult> {
  if (isDemo()) return { ok: false, error: "Demo accounts cannot be deleted. They are reset every day." };
  if (me.role === "ADMIN") return { ok: false, error: "Coordinators cannot delete their own account. Ask another coordinator to remove your access first." };
  if (me.status !== "ACTIVE") return { ok: false, error: "This account is not active." };
  const today = isoToDate(todayISO());
  const now = new Date();
  const released = await db.$transaction(async (tx) => {
    const upcoming = await tx.assignment.findMany({
      where: { volunteerId: me.id, status: "CONFIRMED", shift: { date: { gte: today } } },
      select: { id: true, shiftId: true },
    });
    const slots = await tx.regularSlot.count({ where: { volunteerId: me.id } });
    await tx.assignment.updateMany({ where: { id: { in: upcoming.map((a) => a.id) } }, data: { status: "CANCELLED" } });
    await tx.regularSlot.deleteMany({ where: { volunteerId: me.id } });
    await tx.absence.deleteMany({ where: { volunteerId: me.id } });
    await tx.sessionRsvp.deleteMany({ where: { volunteerId: me.id, session: { startsAt: { gte: now } } } });
    await tx.session.deleteMany({ where: { volunteerId: me.id } });
    await tx.authToken.deleteMany({ where: { volunteerId: me.id } });
    await tx.passkey.deleteMany({ where: { volunteerId: me.id } });
    await tx.passkeyChallenge.deleteMany({ where: { volunteerId: me.id } });
    await tx.oAuthAccount.deleteMany({ where: { volunteerId: me.id } });
    await tx.pushToken.deleteMany({ where: { volunteerId: me.id } });
    await tx.email.deleteMany({ where: { volunteerId: me.id } });
    await tx.contactLog.deleteMany({ where: { volunteerId: me.id } });
    // Their application, if it is still on file, said as much as the profile.
    await tx.application.updateMany({
      where: { OR: [{ volunteerId: me.id }, { email: me.email }] },
      data: { firstName: "Deleted", lastName: "volunteer", email: `deleted-${me.id}@deleted.invalid`, phone: null, streetAddress: null, suburb: null, postcode: null, birthYear: null, emergencyName: null, emergencyPhone: null, message: null, availability: "", reviewNote: null },
    });
    await tx.volunteer.update({ where: { id: me.id }, data: deletedVolunteerData(me.id) });
    await tx.contactLog.create({
      data: { volunteerId: me.id, kind: "STATUS_CHANGED", summary: "Deleted their own account. Personal details removed; shifts and training kept without them." },
    });
    return { shiftIds: [...new Set(upcoming.map((a) => a.shiftId))], shifts: upcoming.length, slots };
  });
  for (const shiftId of released.shiftIds) await afterShiftReleased(shiftId, null, now);
  await queueCoordinatorEmail({ roles: me.roles }, T.accountDeleted({ volunteerName: fullName(me), releasedShifts: released.shifts, releasedSlots: released.slots }));
  revalidateAll();
  return { ok: true, message: "Your account has been deleted. Thank you for volunteering with Satisfy." };
}
