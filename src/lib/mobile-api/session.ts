// Who is signed in, for the native app.
import type { Me, MobileSession } from "@satisfy/core/api";
import type { Volunteer } from "@/generated/prisma/client";
import { dateToISO, todayISO } from "../dates";
import { consentAnswered, inHarvestPool, sortRoles } from "../domain";
import { isDemo } from "../env";
import { coverGaps, coverableGaps, shiftMoment, trainingContext } from "../volunteer-data";
import { offersAttendance } from "../attendance";
import { db } from "../db";
import { inVolunteerPool } from "../pool";

export function meView(v: Volunteer): Me {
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
    inHarvestPool: inHarvestPool(v),
    roles: sortRoles(v.roles),
    joinedISO: dateToISO(v.joinedAt),
    photoConsent: v.photoConsent,
    videoConsent: v.videoConsent,
  };
}

/** Badges count exactly what the web tab bar does (src/app/app/layout.tsx). */
export async function mobileSession(me: Volunteer): Promise<MobileSession> {
  const today = todayISO();
  const coordinator = me.role === "ADMIN";
  const staff = me.role === "STAFF";
  const [gaps, training, attendance, applications, moment] = await Promise.all([
    coverGaps(me.id, today),
    trainingContext(me, today),
    offersAttendance(me, today),
    coordinator ? db.application.count({ where: { status: "PENDING" } }) : Promise.resolve(0),
    shiftMoment(me.id, today),
  ]);
  const coverable = coverableGaps(gaps, { me, statuses: training.statuses, induction: training.induction, ...moment });
  // A coordinator who does not volunteer has no shifts, training or
  // induction of their own to badge.
  const volunteering = inVolunteerPool(me);
  const { moj } = training.induction;
  const mojCheck = staff && (moj.required || moj.checkedISO !== null);
  return {
    me: meView(me),
    today,
    demo: isDemo(),
    badges: {
      cover: volunteering ? coverable.length : 0,
      // Employees do training too, though they are not in the pool.
      training: volunteering || staff ? training.summary.overdue + training.summary.notStarted : 0,
      induction: volunteering ? training.induction.outstanding + (consentAnswered(me) ? 0 : 1) : mojCheck ? training.induction.outstanding : 0,
      policies: 0,
    },
    attendance,
    coordinator: coordinator ? { alsoVolunteers: volunteering, applications } : null,
    staff,
    mojCheck,
  };
}
