// Shift views for the native app. The action is worked out here so the app
// never re-implements the booking rules.
import type { CrewMember, ShiftAction, ShiftDetail, ShiftSummary, SiteInduction } from "@satisfy/core/api";
import { crewNamesHidden, type VolunteerRole } from "@satisfy/core/domain";
import { isFirstAider } from "../first-aid";
import { documentEmbedUrl, linkKind } from "@satisfy/core/documents";
import { moduleParagraphs } from "@satisfy/core/training";
import type { AccountRole } from "@/generated/prisma/client";
import { instantToISO, shiftEnded } from "../dates";
import type { MyDays } from "../volunteer-data";
import type { ShiftView } from "../roster";
import { readInductionImages } from "../site-image-lists";
import { needsSiteInduction, siteInductionStatus } from "../site-induction";
import { canSeeAttendance, leadNameFor, leadsShift, placeOf } from "../attendance";
import { eligibilityFor, lockFix, type Eligibility, type ModuleStatus } from "../training";
import type { Induction } from "../induction";

/** When it is (NZ day and wall clock) and the volunteer's own shifts by
 *  day, to tell a shift that has ended or clashes with one they are on. */
export type ShiftMoment = { today: string; clock: string; myDays: MyDays };

/** Who is asking, and their training and induction, to work out each
 *  shift's action. */
export type ShiftContext = { me: { id: string; role: AccountRole; roles: readonly VolunteerRole[] }; statuses: ModuleStatus[]; induction: Induction } & ShiftMoment;

/** The same decision, in the same order, as src/components/app/shift-actions.tsx. */
export function shiftAction(view: ShiftView, meId: string, elig: Eligibility, at: ShiftMoment): ShiftAction {
  if (shiftEnded(view.iso, view.shift.endTime, at.today, at.clock)) return { kind: "PAST" };
  if (view.shift.status === "CANCELLED") return { kind: "CANCELLED" };
  const mine = view.confirmed.find((a) => a.volunteerId === meId);
  if (mine) return { kind: "MINE", assignmentId: mine.id, source: mine.source, place: placeOf(mine), leading: view.shift.leadId === meId };
  if (!elig.eligible) {
    const fix = lockFix(elig, view.kind);
    return { kind: "BLOCKED", reason: elig.reason ?? "You are not eligible for this shift yet.", fix, moduleCode: fix === "training" ? (elig.blockers[0]?.module.code ?? null) : null };
  }
  if (view.isFull) return { kind: "FULL" };
  const sameDay = at.myDays.get(view.iso);
  return { kind: "BOOK", cover: view.isGap, siteInduction: needsSiteInduction(view.shift, meId), ...(sameDay ? { sameDay } : {}) };
}

export function shiftSummary(view: ShiftView, ctx: ShiftContext): ShiftSummary {
  const crewPrivate = crewNamesHidden(view.kind);
  const crew = view.confirmed.filter((a) => !crewPrivate || a.volunteerId === ctx.me.id).map(
    (a): CrewMember => ({
      assignmentId: a.id,
      volunteerId: a.volunteerId,
      firstName: a.volunteer.firstName,
      lastName: a.volunteer.lastName,
      source: a.source,
      isMe: a.volunteerId === ctx.me.id,
      firstAider: isFirstAider(a.volunteer, ctx.today),
    }),
  );
  return {
    id: view.shift.id,
    iso: view.iso,
    kind: view.kind,
    name: view.name,
    startTime: view.shift.startTime,
    endTime: view.shift.endTime,
    location: view.location,
    capacity: view.shift.capacity,
    needed: view.shift.needed,
    confirmedCount: view.confirmedCount,
    spotsLeft: view.spotsLeft,
    isFull: view.isFull,
    isGap: view.isGap,
    shortBy: view.shortBy,
    // Only a gap is explained, as on the web, and never with the reason.
    causes: view.isGap ? view.crewCauses : [],
    crew,
    crewPrivate,
    action: shiftAction(view, ctx.me.id, eligibilityFor(ctx.me, view.kind, ctx.statuses, ctx.induction), ctx),
  };
}

export function shiftDetail(view: ShiftView, ctx: ShiftContext, stops: string[]): ShiftDetail {
  return {
    ...shiftSummary(view, ctx),
    notes: view.shift.notes,
    workingWith: view.workingWith,
    mapUrl: view.shift.mapUrl,
    volunteerDriven: view.shift.template.route?.isVolunteerDriven ?? false,
    stops,
    siteInduction: siteInduction(view, ctx.me.id),
    attendance: canSeeAttendance(ctx.me, view) ? { leading: leadsShift(ctx.me, view) } : null,
    leadName: leadNameFor(view, ctx.me.id),
  };
}

function siteInduction(view: ShiftView, meId: string): SiteInduction | null {
  const status = siteInductionStatus(view.shift, meId);
  if (!status) return null;
  const url = view.shift.siteInductionUrl;
  return {
    paragraphs: moduleParagraphs(view.shift.siteInduction),
    url,
    viewUrl: url ? (documentEmbedUrl(url) ?? url) : null,
    linkKind: url ? linkKind(url) : null,
    images: readInductionImages(view.shift.siteInductionImages),
    acceptedISO: status.acceptedAt ? instantToISO(status.acceptedAt) : null,
    current: status.current,
  };
}
