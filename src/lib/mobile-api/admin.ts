// What the native app's coordinator screens read (/api/mobile/admin), built
// from the same queries as the admin pages under src/app/admin.
import "server-only";
import type {
  AdminAbsences,
  AdminApplication,
  AdminApplicationSummary,
  AdminHarvests,
  AdminSessionDetail,
  AdminSessionSummary,
  AdminSessions,
  AdminShiftDetail,
  AdminShiftSummary,
  AdminToday,
  AdminTrainingRow,
  AdminVolunteerDetail,
  AdminVolunteerRow,
  AdminWeek,
  AnnouncementOptions,
  HarvestInput,
} from "@satisfy/core/api";
import { documentEmbedUrl, linkKind } from "@satisfy/core/documents";
import { moduleParagraphs } from "@satisfy/core/training";
import type { Application, TrainingModule, TrainingSession, Volunteer } from "@/generated/prisma/client";
import { db } from "../db";
import { ACTIVE_POOL, ACTIVE_TRAINING, IN_POOL } from "../pool";
import { absoluteUrl } from "../env";
import {
  addDays,
  addMonths,
  dateToISO,
  durationHours,
  formatDayRange,
  formatInstant,
  formatInstantRange,
  formatTimeRange,
  instantToISO,
  isoToDate,
  nzClock,
  nzInstant,
  todayISO,
  weekMonday,
} from "../dates";
import { ABSENCE_REASON_LABEL, CONTACT_LOG_LABEL, HARVEST_ROLE, ROLE_LABEL, applicationSourceLabel, fullName, inHarvestPool, inTraining, sortRoles, staffTitle, type ContactLogKind } from "../domain";
import { decorateShift, shiftById, shiftInclude, shiftsBetween, availableForShift, type ShiftView } from "../roster";
import { unmarked } from "../attendance";
import { leadCandidates } from "../harvest-admin";
import { readInductionImages } from "../site-image-lists";
import { hasSiteInduction, siteInductionStatus } from "../site-induction";
import { moduleStatuses, trainingSummary } from "../training";
import { inductionFor } from "../induction-data";
import { MOJ_STATUS_LABEL, type Induction } from "../induction";
import { currentRoleStarts } from "../roles";
import { canApproveFor, startingRoles } from "../applications";
import { firstAidRecord, isFirstAider } from "../first-aid";
import { notStarted, patternOf } from "../regulars";
import { staffOptions } from "../staff";
import { siteFormSummary } from "../site-forms";
import { slotLabel } from "@satisfy/core/slots";

// Shifts ------------------------------------------------------------------------

export function adminShiftSummary(view: ShiftView, today: string): AdminShiftSummary {
  return {
    id: view.shift.id,
    iso: view.iso,
    kind: view.kind,
    name: view.name,
    startTime: view.shift.startTime,
    endTime: view.shift.endTime,
    location: view.location,
    status: view.shift.status,
    capacity: view.shift.capacity,
    needed: view.shift.needed,
    confirmedCount: view.confirmedCount,
    isShort: view.isShort,
    isGap: view.isGap,
    shortBy: view.shortBy,
    causes: view.isShort ? view.causes : [],
    leadName: view.shift.lead ? fullName(view.shift.lead) : null,
    toMark: view.shift.status === "SCHEDULED" && view.iso <= today ? unmarked(view) : 0,
    staffName: view.shift.staff ? fullName(view.shift.staff) : null,
    staffMissing: view.staffMissing,
  };
}

// Training sessions ---------------------------------------------------------------

const sessionInclude = { module: true, trainer: true, rsvps: { where: { status: "GOING" as const }, include: { volunteer: true }, orderBy: { createdAt: "asc" as const } } };
type SessionRow = TrainingSession & { module: TrainingModule; trainer: Volunteer | null; rsvps: { id: string; attendedAt: Date | null; volunteer: { id: string; firstName: string; lastName: string | null; phone: string | null } }[] };

function adminSession(s: SessionRow, now: Date): AdminSessionSummary {
  const startTime = nzClock(s.startsAt);
  return {
    id: s.id,
    moduleName: s.module.name,
    iso: instantToISO(s.startsAt),
    whenLabel: formatInstantRange(s.startsAt, s.endsAt),
    timeLabel: formatTimeRange(startTime, nzClock(s.endsAt)),
    startTime,
    location: s.location,
    capacity: s.capacity,
    going: s.rsvps.length,
    toMark: s.startsAt <= now ? s.rsvps.filter((r) => !r.attendedAt).length : 0,
    trainerName: s.trainer ? fullName(s.trainer) : null,
  };
}

async function sessionsFrom(fromISO: string, toISO: string): Promise<SessionRow[]> {
  return db.trainingSession.findMany({
    where: { startsAt: { gte: nzInstant(fromISO, "00:00"), lt: nzInstant(addDays(toISO, 1), "00:00") } },
    include: sessionInclude,
    orderBy: { startsAt: "asc" },
  });
}

// Today ----------------------------------------------------------------------------

function applicationSummary(a: Application): AdminApplicationSummary {
  return { id: a.id, firstName: a.firstName, lastName: a.lastName, suburb: a.suburb, submittedISO: todayISO(a.submittedAt), sourceLabel: applicationSourceLabel(a.source) };
}

export async function adminToday(): Promise<AdminToday> {
  const today = todayISO();
  const now = new Date();
  const [fortnight, todaysSessions, harvests, applications, upcoming, volunteers, modules, awayToday] = await Promise.all([
    shiftsBetween(today, addDays(today, 14)),
    sessionsFrom(today, today),
    db.shift.findMany({ where: { template: { kind: "HARVEST" }, date: { gte: isoToDate(today) }, status: { not: "CANCELLED" } }, include: shiftInclude, orderBy: [{ date: "asc" }, { startTime: "asc" }], take: 3 }),
    db.application.findMany({ where: { status: "PENDING" }, orderBy: { submittedAt: "desc" } }),
    db.trainingSession.findMany({ where: { startsAt: { gte: now } }, include: sessionInclude, orderBy: { startsAt: "asc" }, take: 3 }),
    db.volunteer.findMany({ where: ACTIVE_TRAINING, include: { trainingRecords: true } }),
    db.trainingModule.findMany(),
    db.absence.count({ where: { startDate: { lte: isoToDate(today) }, endDate: { gte: isoToDate(today) }, volunteer: ACTIVE_POOL } }),
  ]);
  const summaries = volunteers.map((v) => trainingSummary(moduleStatuses(v, modules, v.trainingRecords, today)));
  const current = summaries.filter((s) => s.compliant).length;
  return {
    today,
    shifts: fortnight.filter((s) => s.iso === today).map((s) => adminShiftSummary(s, today)),
    sessions: todaysSessions.map((s) => adminSession(s, now)),
    gaps: fortnight.filter((s) => s.isGap).map((s) => adminShiftSummary(s, today)),
    harvests: harvests.map(decorateShift).map((s) => adminShiftSummary(s, today)),
    applications: applications.map(applicationSummary),
    upcomingSessions: upcoming.map((s) => adminSession(s, now)),
    training: {
      percentCurrent: volunteers.length ? Math.round((current / volunteers.length) * 100) : 100,
      attention: summaries.filter((s) => s.overdue > 0 || s.dueSoon > 0 || s.notStarted > 0).length,
    },
    awayToday,
  };
}

/** Monday to Sunday of the week holding `day`, drafts and cancelled shifts
 *  included. */
export async function adminWeek(day: string): Promise<AdminWeek> {
  const today = todayISO();
  const now = new Date();
  const monday = weekMonday(day);
  const sunday = addDays(monday, 6);
  const [shifts, sessions] = await Promise.all([shiftsBetween(monday, sunday, { drafts: true }), sessionsFrom(monday, sunday)]);
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(monday, i));
  return {
    today,
    monday,
    days: days.map((iso) => ({
      iso,
      shifts: shifts.filter((s) => s.iso === iso).map((s) => adminShiftSummary(s, today)),
      sessions: sessions.filter((s) => instantToISO(s.startsAt) === iso).map((s) => adminSession(s, now)),
    })),
  };
}

export async function adminHarvests(): Promise<AdminHarvests> {
  const today = todayISO();
  const [shifts, volunteers, modules, types] = await Promise.all([
    db.shift.findMany({ where: { template: { kind: "HARVEST" }, date: { gte: isoToDate(addDays(today, -60)) } }, include: shiftInclude, orderBy: [{ date: "asc" }, { startTime: "asc" }] }),
    db.volunteer.findMany({ where: { ...ACTIVE_POOL, roles: { has: HARVEST_ROLE } }, include: { trainingRecords: true } }),
    db.trainingModule.findMany({ where: { requiredRoles: { has: HARVEST_ROLE } } }),
    db.shiftTemplate.findMany({ where: { kind: "HARVEST", active: true }, orderBy: { order: "asc" } }),
  ]);
  const views = shifts.map(decorateShift);
  const pool = volunteers.filter(inHarvestPool);
  return {
    today,
    upcoming: views.filter((v) => v.iso >= today).map((v) => adminShiftSummary(v, today)),
    past: views.filter((v) => v.iso < today).reverse().map((v) => adminShiftSummary(v, today)),
    pool: pool.length,
    trained: pool.filter((v) => trainingSummary(moduleStatuses(v, modules, v.trainingRecords, today)).compliant).length,
    harvestTypes: types.map((t) => ({ id: t.id, name: t.name, startTime: t.startTime, endTime: t.endTime, capacity: t.capacity, needed: t.needed })),
  };
}

// One shift ---------------------------------------------------------------------------

export async function adminShiftDetail(id: string): Promise<AdminShiftDetail | null> {
  const view = await shiftById(id, { drafts: true });
  if (!view) return null;
  const today = todayISO();
  const isPast = view.iso < today;
  const status = view.shift.status;
  const harvest = view.kind === "HARVEST";
  const staffChangeable = !harvest && status !== "CANCELLED" && notStarted(view.shift);
  const [candidates, donors, pushes, cancelNotices, callouts, holders, leads, staff, siteForm] = await Promise.all([
    status === "SCHEDULED" && !isPast ? availableForShift(view) : Promise.resolve([]),
    view.shift.template.routeId ? db.donor.findMany({ where: { routeId: view.shift.template.routeId } }) : Promise.resolve([]),
    db.email.findMany({ where: { ref: { startsWith: `last-minute:${id}:` } }, include: { volunteer: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: "asc" } }),
    status === "CANCELLED"
      ? db.email.findMany({ where: { ref: { startsWith: `shift-cancelled:${id}:` }, channel: "EMAIL" }, include: { volunteer: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: "asc" } })
      : Promise.resolve([]),
    db.email.findMany({ where: { ref: { startsWith: `callout:${id}:` }, channel: "EMAIL" }, select: { createdAt: true }, orderBy: { createdAt: "asc" } }),
    view.isDraft ? db.volunteer.count({ where: { ...ACTIVE_POOL, roles: { has: view.kind } } }) : Promise.resolve(0),
    harvest && status !== "CANCELLED" && !isPast ? leadCandidates() : Promise.resolve(null),
    staffChangeable ? staffOptions({ iso: view.iso, shiftId: view.shift.id }) : Promise.resolve(null),
    harvest ? siteFormSummary(view.shift.id) : Promise.resolve(null),
  ]);

  const induction = harvest && hasSiteInduction(view.shift);
  const signedUp = view.confirmed.filter((a) => a.status === "CONFIRMED");
  const url = view.shift.siteInductionUrl;
  const names = (rows: { volunteer: { firstName: string; lastName: string | null } | null }[]) => rows.flatMap((r) => (r.volunteer ? [fullName(r.volunteer)] : []));
  const notices = [
    callouts.length > 0 && `Callout emailed and sent as a push notification to ${callouts.length} ${callouts.length === 1 ? "volunteer" : "volunteers"}, ${formatInstant(callouts[0].createdAt)}.`,
    pushes.length > 0 && status !== "CANCELLED" && `Last-minute notification sent ${formatInstant(pushes[0].createdAt)} to ${names(pushes).join(", ")}.`,
    cancelNotices.length > 0 && `Cancellation emailed (and pushed to anyone using the app) ${formatInstant(cancelNotices[0].createdAt)}: ${names(cancelNotices).join(", ")}.`,
  ].filter((n): n is string => Boolean(n));

  return {
    ...adminShiftSummary(view, today),
    notes: view.shift.notes,
    workingWith: view.workingWith,
    stops: donors.map((d) => d.name),
    crew: view.confirmed.map((a) => {
      const s = induction && a.status === "CONFIRMED" ? siteInductionStatus(view.shift, a.volunteerId) : null;
      return {
        assignmentId: a.id,
        volunteerId: a.volunteerId,
        firstName: a.volunteer.firstName,
        lastName: a.volunteer.lastName,
        phone: a.volunteer.phone,
        source: a.source,
        status: a.status === "ATTENDED" || a.status === "NO_SHOW" ? a.status : "CONFIRMED",
        siteInduction: !induction || a.status !== "CONFIRMED" ? null : s?.current ? "ACCEPTED" : s?.acceptedAt ? "CHANGED" : "NOT_ACCEPTED",
        firstAider: isFirstAider(a.volunteer, today),
      };
    }),
    released: view.released.map((r) => ({
      volunteerId: r.volunteerId,
      firstName: r.volunteer.firstName,
      lastName: r.volunteer.lastName,
      away: r.absence ? `away (${ABSENCE_REASON_LABEL[r.absence.reason].toLowerCase()}, ${formatDayRange(dateToISO(r.absence.startDate), dateToISO(r.absence.endDate))})` : "away",
    })),
    canMark: status === "SCHEDULED" && view.iso <= today,
    canChangeCrew: status === "SCHEDULED" && !isPast,
    candidates: candidates.map((c) => ({ id: c.volunteer.id, firstName: c.volunteer.firstName, lastName: c.volunteer.lastName, phone: c.volunteer.phone, lastMinuteOk: c.volunteer.lastMinuteOk, coversBefore: c.coversBefore })),
    publish: view.isDraft && !isPast ? { holders, roleLabel: ROLE_LABEL[view.kind] } : null,
    canCancel: status === "SCHEDULED" && !isPast,
    lead: view.shift.lead ? { id: view.shift.lead.id, name: fullName(view.shift.lead) } : null,
    leadOptions: leads ? leads.map((l) => ({ id: l.id, name: fullName(l), coordinator: l.role === "ADMIN" })) : null,
    siteInduction: induction
      ? {
          paragraphs: moduleParagraphs(view.shift.siteInduction),
          url,
          viewUrl: url ? (documentEmbedUrl(url) ?? url) : null,
          linkKind: url ? linkKind(url) : null,
          images: readInductionImages(view.shift.siteInductionImages),
          accepted: signedUp.filter((a) => siteInductionStatus(view.shift, a.volunteerId)?.current).length,
          signedUp: signedUp.length,
        }
      : null,
    notices,
    webUrl: absoluteUrl(`/admin/roster/${view.shift.id}`),
    mapUrl: view.shift.mapUrl,
    staff: view.shift.staff ? { id: view.shift.staff.id, name: fullName(view.shift.staff) } : null,
    staffTitle: staffTitle(view.kind),
    staffOptions: staff ? staff.map((o) => ({ id: o.id, name: o.name, coordinator: o.coordinator, busy: o.busy })) : null,
    edit: harvest && status !== "CANCELLED" && !isPast ? harvestValues(view) : null,
    siteForm,
  };
}

/** A harvest as its form fills in, to edit it from the app. */
function harvestValues(view: ShiftView): HarvestInput {
  const s = view.shift;
  return {
    templateId: s.templateId,
    date: view.iso,
    startTime: s.startTime,
    endTime: s.endTime,
    title: s.title ?? "",
    location: s.location ?? "",
    mapUrl: s.mapUrl ?? "",
    notes: s.notes ?? "",
    siteInduction: s.siteInduction ?? "",
    siteInductionUrl: s.siteInductionUrl ?? "",
    capacity: s.capacity,
    needed: s.needed,
    publish: s.status === "SCHEDULED",
    callout: false,
  };
}

// Volunteers ---------------------------------------------------------------------------

export async function adminVolunteerList(): Promise<AdminVolunteerRow[]> {
  const today = todayISO();
  const [volunteers, modules] = await Promise.all([
    db.volunteer.findMany({ where: { ...IN_POOL, status: { not: "DELETED" } }, include: { trainingRecords: true }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] }),
    db.trainingModule.findMany(),
  ]);
  return volunteers.map((v) => ({
    id: v.id,
    firstName: v.firstName,
    lastName: v.lastName,
    email: v.email,
    phone: v.phone,
    suburb: v.suburb,
    roles: sortRoles(v.roles),
    status: v.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
    training: trainingSummary(moduleStatuses(v, modules, v.trainingRecords, today)).worst,
    isRegular: v.isRegular,
    inHarvestPool: inHarvestPool(v),
    inTraining: inTraining(v),
    firstAider: isFirstAider(v, today),
  }));
}

function andList(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** What is left of someone's induction, as a coordinator would say it. */
function inductionLeft(induction: Induction): string {
  const parts: string[] = [];
  if (induction.moj.status === "NEEDED") parts.push("their Ministry of Justice check");
  if (induction.moj.status === "EXPIRED") parts.push("a new Ministry of Justice check");
  const open = induction.agreements.filter((a) => a.status === "UNSIGNED" || a.status === "UPDATED").map((a) => a.document.title);
  if (open.length > 0) parts.push(`the ${andList(open)}`);
  return andList(parts);
}

export async function adminVolunteerDetail(id: string): Promise<AdminVolunteerDetail | null> {
  const today = todayISO();
  const [v, modules] = await Promise.all([
    db.volunteer.findUnique({
      where: { id },
      include: {
        trainingRecords: { orderBy: { completedAt: "desc" } },
        regularSlots: { include: { template: true }, orderBy: { weekday: "asc" } },
        absences: { where: { endDate: { gte: isoToDate(today) } }, orderBy: { startDate: "asc" } },
        rolePeriods: true,
        contactLogs: { include: { author: { select: { firstName: true } } }, orderBy: { createdAt: "desc" }, take: 5 },
        assignments: { where: { status: { in: ["ATTENDED", "NO_SHOW", "CONFIRMED"] } }, include: { shift: { include: { template: true } } }, orderBy: { shift: { date: "desc" } }, take: 200 },
      },
    }),
    db.trainingModule.findMany({ orderBy: { order: "asc" } }),
  ]);
  if (!v || v.status === "DELETED") return null;
  const induction = await inductionFor(v, today);
  const statuses = moduleStatuses(v, modules, v.trainingRecords, today);
  const history = v.assignments.filter((a) => dateToISO(a.shift.date) < today);
  const attended = history.filter((a) => a.status === "ATTENDED");
  const upcoming = v.assignments
    .filter((a) => dateToISO(a.shift.date) >= today && a.status === "CONFIRMED" && a.shift.status === "SCHEDULED")
    .sort((a, b) => a.shift.date.getTime() - b.shift.date.getTime())
    .slice(0, 4);
  const training: AdminTrainingRow[] = statuses
    .filter((s) => s.required || s.record)
    .map((s) => ({
      moduleId: s.module.id,
      name: s.module.name,
      delivery: s.module.delivery,
      status: s.status,
      required: s.required,
      notApplicable: s.notApplicable,
      completedISO: s.completedISO,
      expiresISO: s.expiresISO,
      comment: s.record?.comment ?? null,
      canRecord: s.required && !s.module.inDevelopment && !s.lockedBy && s.status !== "COMPLETE",
    }));
  return {
    id: v.id,
    firstName: v.firstName,
    lastName: v.lastName,
    email: v.email,
    phone: v.phone,
    streetAddress: v.streetAddress,
    suburb: v.suburb,
    postcode: v.postcode,
    emergencyName: v.emergencyName,
    emergencyPhone: v.emergencyPhone,
    availabilityNote: v.availabilityNote,
    lastMinuteOk: v.lastMinuteOk,
    status: v.status,
    coordinator: v.role === "ADMIN",
    roles: sortRoles(v.roles),
    roleStarts: currentRoleStarts(v.rolePeriods),
    joinedISO: dateToISO(v.joinedAt),
    notes: v.notes,
    photoConsent: v.photoConsent,
    videoConsent: v.videoConsent,
    induction: { complete: induction.complete, toDo: inductionLeft(induction), moj: MOJ_STATUS_LABEL[induction.moj.status] },
    trainingStatus: trainingSummary(statuses).worst,
    training,
    upcoming: upcoming.map((a) => ({ shiftId: a.shiftId, iso: dateToISO(a.shift.date), name: a.shift.title || a.shift.template.name, startTime: a.shift.startTime, endTime: a.shift.endTime })),
    absences: v.absences.map((a) => ({ id: a.id, startISO: dateToISO(a.startDate), endISO: dateToISO(a.endDate), reason: a.reason, note: a.note })),
    slots: v.regularSlots.map((s) => ({ weekday: s.weekday, name: s.template.name, label: slotLabel(patternOf(s)) })),
    firstAid: firstAidRecord(v, today),
    stats: {
      attended: attended.length,
      noShows: history.filter((a) => a.status === "NO_SHOW").length,
      hours: Math.round(attended.reduce((n, a) => n + durationHours(a.shift.startTime, a.shift.endTime), 0)),
    },
    contact: v.contactLogs.map((c) => ({
      id: c.id,
      kind: CONTACT_LOG_LABEL[c.kind as ContactLogKind] ?? c.kind,
      summary: c.summary,
      whenLabel: formatInstant(c.createdAt),
      author: c.author?.firstName ?? null,
    })),
    webUrl: absoluteUrl(`/admin/volunteers/${v.id}`),
  };
}

// Applications ---------------------------------------------------------------------------

/** Sign-ups waiting for review, or on the waitlist, newest first. */
export async function adminApplications(status: "PENDING" | "WAITLISTED" = "PENDING"): Promise<AdminApplication[]> {
  const pending = await db.application.findMany({ where: { status }, orderBy: { submittedAt: status === "WAITLISTED" ? "asc" : "desc" } });
  const known = await db.volunteer.findMany({ where: { email: { in: pending.map((a) => a.email) } }, select: { email: true, status: true, role: true, roles: true } });
  const accountFor = new Map(known.map((v) => [v.email, v]));
  return pending.map((a) => {
    const account = accountFor.get(a.email);
    return {
      ...applicationSummary(a),
      email: a.email,
      phone: a.phone,
      streetAddress: a.streetAddress,
      postcode: a.postcode,
      interests: sortRoles(a.interests),
      startingRoles: startingRoles(a.interests),
      availability: a.availability,
      emergencyName: a.emergencyName,
      emergencyPhone: a.emergencyPhone,
      message: a.message,
      existing: !account ? null : account.status !== "ACTIVE" ? (account.role === "ADMIN" ? "COORDINATOR" : "INACTIVE") : canApproveFor(account, a.interests) ? "VOLUNTEERING" : "ACTIVE",
    };
  });
}

// Absences --------------------------------------------------------------------------------

export async function adminAbsences(): Promise<AdminAbsences> {
  const today = todayISO();
  const to = addDays(weekMonday(today), 27);
  const absences = await db.absence.findMany({
    where: { endDate: { gte: isoToDate(today) }, startDate: { lte: isoToDate(to) }, volunteer: { status: { not: "DELETED" } } },
    include: { volunteer: true, releasedAssignments: { include: { shift: { include: { template: true, assignments: true } } } } },
    orderBy: [{ startDate: "asc" }, { endDate: "asc" }],
  });
  return {
    today,
    absences: absences.map((a) => ({
      id: a.id,
      volunteerId: a.volunteerId,
      firstName: a.volunteer.firstName,
      lastName: a.volunteer.lastName,
      startISO: dateToISO(a.startDate),
      endISO: dateToISO(a.endDate),
      reason: a.reason,
      note: a.note,
      released: a.releasedAssignments
        .filter((r) => r.shift.status === "SCHEDULED")
        .sort((x, y) => x.shift.date.getTime() - y.shift.date.getTime())
        .map((r) => ({
          shiftId: r.shiftId,
          iso: dateToISO(r.shift.date),
          name: r.shift.title || r.shift.template.name,
          covered: r.shift.assignments.filter((x) => x.status === "CONFIRMED" || x.status === "ATTENDED").length >= r.shift.needed,
        })),
    })),
  };
}

// Training sessions --------------------------------------------------------------------------

export async function adminSessions(): Promise<AdminSessions> {
  const today = todayISO();
  const now = new Date();
  const rows = await sessionsFrom(addDays(today, -14), addDays(today, 120));
  return {
    today,
    upcoming: rows.filter((s) => s.endsAt >= now).map((s) => adminSession(s, now)),
    recent: rows.filter((s) => s.endsAt < now).reverse().map((s) => adminSession(s, now)),
  };
}

export async function adminSessionDetail(id: string): Promise<AdminSessionDetail | null> {
  const [s, trainers] = await Promise.all([
    db.trainingSession.findUnique({ where: { id }, include: { module: true, trainer: true, rsvps: { include: { volunteer: true }, orderBy: { createdAt: "asc" } } } }),
    staffOptions(),
  ]);
  if (!s) return null;
  const now = new Date();
  const going = s.rsvps.filter((r) => r.status === "GOING");
  const sessionISO = instantToISO(s.startsAt);
  return {
    ...adminSession({ ...s, rsvps: going }, now),
    notes: s.notes,
    trainer: s.trainer ? { id: s.trainer.id, name: fullName(s.trainer) } : null,
    trainerOptions: trainers.map((t) => ({ id: t.id, name: t.name, coordinator: t.coordinator })),
    started: s.startsAt <= now,
    nextDueISO: s.module.validityMonths ? addMonths(sessionISO, s.module.validityMonths) : null,
    people: going.map((r) => ({ rsvpId: r.id, volunteerId: r.volunteerId, firstName: r.volunteer.firstName, lastName: r.volunteer.lastName, phone: r.volunteer.phone, attended: Boolean(r.attendedAt) })),
    declined: s.rsvps.length - going.length,
    webUrl: absoluteUrl(`/admin/training/sessions/${s.id}`),
  };
}

// Announcements -------------------------------------------------------------------------------

export async function announcementOptions(): Promise<AnnouncementOptions> {
  const templates = await db.shiftTemplate.findMany({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true, name: true } });
  return { shiftTypes: templates };
}

/** ?week= any day in the week; defaults to this week. */
export function rosterDay(week: string | null): string {
  return week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : todayISO();
}
