import type { TrainingModule, TrainingRecord } from "@/generated/prisma/client";
import { dateToISO, daysBetween } from "./dates";
import type { LockFix } from "@satisfy/core/locks";
import { inductionBlockers, type Induction } from "./induction";
import {
  DUE_SOON_DAYS,
  HARVEST_ROLE,
  TRAINING_ROLE,
  ROLE_LABEL,
  SHIFT_KIND_LABEL,
  type ShiftKind,
  type TrainingStatus,
  type VolunteerRole,
} from "./domain";

export type ModuleStatus = {
  module: TrainingModule;
  status: TrainingStatus;
  /** Needed for one of the volunteer's roles. Never for a module still in
   *  development, which volunteers see as coming soon. */
  required: boolean;
  /** Not done yet, and its prerequisite is not either: stages run in order,
   *  so this one waits. */
  lockedBy: TrainingModule | null;
  record: TrainingRecord | null;
  /** A coordinator marked it as not needed for this volunteer. Its status is
   *  Complete, so it counts as done everywhere; show it as not applicable. */
  notApplicable: boolean;
  completedISO: string | null;
  /** Set while this volunteer may still book without it: training added
   *  after they started, not done yet. */
  graceUntilISO: string | null;
  expiresISO: string | null;
  /** Days until expiry; negative when overdue; null when no expiry applies. */
  daysLeft: number | null;
};

export type Trainee = { roles: readonly VolunteerRole[]; joinedAt: Date };

/** Months current volunteers get to complete training added later. */
export const GRACE_MONTHS = 2;

/** The last day this volunteer can book without the module, or null. Only
 *  for those already volunteering when it was added: not people who joined
 *  since, or who are still in training. */
function graceFor(module: TrainingModule, volunteer: Trainee, today: string): string | null {
  if (!module.graceFrom || !module.graceUntil || volunteer.roles.includes(TRAINING_ROLE)) return null;
  const until = dateToISO(module.graceUntil);
  return until >= today && dateToISO(volunteer.joinedAt) <= dateToISO(module.graceFrom) ? until : null;
}

export function moduleStatuses(
  volunteer: Trainee,
  modules: TrainingModule[],
  records: TrainingRecord[],
  today: string,
): ModuleStatus[] {
  const roles = volunteer.roles;
  const done = new Set(records.map((r) => r.moduleId));
  const byId = new Map(modules.map((m) => [m.id, m]));
  return [...modules]
    .sort((a, b) => a.order - b.order)
    .map((module) => {
      const required = !module.inDevelopment && module.requiredRoles.some((r) => roles.includes(r));
      const record =
        records
          .filter((r) => r.moduleId === module.id)
          .sort((a, b) => b.completedAt.getTime() - a.completedAt.getTime())[0] ?? null;
      const prerequisite = module.prerequisiteId ? byId.get(module.prerequisiteId) : undefined;
      const lockedBy = !record && prerequisite && !done.has(prerequisite.id) ? prerequisite : null;
      const completedISO = record ? dateToISO(record.completedAt) : null;
      const expiresISO = record?.expiresAt ? dateToISO(record.expiresAt) : null;
      const daysLeft = expiresISO ? daysBetween(today, expiresISO) : null;
      let status: TrainingStatus;
      if (!required) status = "NOT_REQUIRED";
      else if (!record) status = "NOT_STARTED";
      else if (daysLeft === null) status = "COMPLETE";
      else if (daysLeft < 0) status = "OVERDUE";
      else if (daysLeft <= DUE_SOON_DAYS) status = "DUE_SOON";
      else status = "COMPLETE";
      const graceUntilISO = status === "NOT_STARTED" && module.graceRoles.some((r) => roles.includes(r)) ? graceFor(module, volunteer, today) : null;
      return { module, status, required, lockedBy, record, graceUntilISO, notApplicable: record?.method === "NOT_APPLICABLE", completedISO, expiresISO, daysLeft };
    });
}

/** Whether a volunteer's sessions list offers this module's sessions: one
 *  their roles need that is not complete (a refresher due soon or overdue
 *  counts). A module done already, or not for their roles, is not offered
 *  or bookable; a session they booked before stays listed so they can
 *  cancel it. Shared by the web, the app API and the booking rule. */
export function sessionWanted(status: ModuleStatus | undefined): boolean {
  return Boolean(status?.required && status.status !== "COMPLETE" && !status.module.inDevelopment);
}

/** Why a volunteer cannot book onto a session for this module, or null. */
export function sessionUnwantedReason(status: ModuleStatus | undefined): string | null {
  if (sessionWanted(status)) return null;
  if (!status || status.module.inDevelopment) return "This session is not open for booking.";
  if (!status.required) return `${status.module.name} is not part of the training for your roles.`;
  return `You have already completed ${status.module.name}.`;
}

export function trainingSummary(statuses: ModuleStatus[]) {
  const count = (s: TrainingStatus) => statuses.filter((m) => m.status === s).length;
  const overdue = count("OVERDUE");
  const dueSoon = count("DUE_SOON");
  const notStarted = count("NOT_STARTED");
  const complete = count("COMPLETE");
  const required = statuses.filter((m) => m.required).length;
  return {
    overdue,
    dueSoon,
    notStarted,
    complete,
    required,
    // Compliant = every required module is current (Complete or Due soon).
    compliant: overdue === 0 && notStarted === 0,
    /** Worst status, for a single roll-up chip. */
    worst: (overdue ? "OVERDUE" : notStarted ? "NOT_STARTED" : dueSoon ? "DUE_SOON" : "COMPLETE") as TrainingStatus,
  };
}

/** Whether grace lets them book this kind without the module. Grace covers
 *  only the roles that newly needed it, not every role they hold. */
export function inGrace(status: ModuleStatus, kind: ShiftKind): boolean {
  return status.graceUntilISO !== null && status.module.graceRoles.includes(kind);
}

export type Blocker = { module: TrainingModule; status: TrainingStatus; message: string };

export type Eligibility = {
  eligible: boolean;
  hasRole: boolean;
  /** In training, so no regular role yet: finishing training is the way in. */
  trainee: boolean;
  /** Induction steps in the way (the Ministry of Justice check, agreements to
   *  sign). They come before training. */
  induction: string[];
  blockers: Blocker[];
  /** First human-readable reason, or null when eligible. */
  reason: string | null;
};

/** What unblocks a locked shift: finishing the induction, current training,
 *  a role (only a coordinator adds one), or for a harvest, joining the pool. */
export type { LockFix };

/** The induction comes first, for a trainee too: their training waits for
 *  it. */
export function lockFix(elig: Eligibility, kind: ShiftKind): LockFix {
  if (elig.induction.length > 0) return "induction";
  if (!elig.hasRole) return kind === HARVEST_ROLE ? "harvestPool" : elig.trainee ? "training" : "role";
  return "training";
}

/** The chip on a locked shift. */
export const LOCK_LABEL: Record<LockFix, string> = { induction: "Induction needed", training: "Training needed", role: "Role needed", harvestPool: "Join the pool" };

const TRAINEE_INDUCTION_FIRST = "Your induction comes first. Then your training opens, and shifts after that.";

/** The booking gate. A volunteer can only book a shift kind when they hold
 *  the role, their induction is done for it, and every module required for
 *  that role is current. */
export function eligibilityFor(
  volunteer: { roles: readonly VolunteerRole[] },
  kind: ShiftKind,
  statuses: ModuleStatus[],
  induction: Induction | null,
): Eligibility {
  const hasRole = volunteer.roles.includes(kind);
  const trainee = volunteer.roles.includes(TRAINING_ROLE);
  const kindLabel = SHIFT_KIND_LABEL[kind].toLowerCase();
  if (!hasRole) {
    // A trainee's way in is training, and that opens only once the
    // induction is done, so an unfinished induction is the step to name.
    const firstInduction = kind !== HARVEST_ROLE && trainee && induction !== null && !induction.complete;
    return {
      eligible: false,
      hasRole: false,
      trainee,
      induction: firstInduction ? [TRAINEE_INDUCTION_FIRST] : [],
      blockers: [],
      reason:
        kind === HARVEST_ROLE
          ? "Join the harvest pool to sign up for harvests."
          : firstInduction
            ? TRAINEE_INDUCTION_FIRST
            : trainee
              ? "You're still in training. Once it's done, the coordinator gives you a role and its shifts open."
              : `${SHIFT_KIND_LABEL[kind]} shifts need the ${ROLE_LABEL[kind].toLowerCase()} role. Ask the coordinator to add it to your profile.`,
    };
  }
  const blockers: Blocker[] = [];
  for (const m of statuses) {
    if (!m.module.requiredRoles.includes(kind)) continue;
    if (m.status === "OVERDUE") {
      blockers.push({ module: m.module, status: m.status, message: `Complete the ${m.module.name} refresher to book ${kindLabel} shifts` });
    } else if (m.status === "NOT_STARTED" && !inGrace(m, kind)) {
      blockers.push({
        module: m.module,
        status: m.status,
        message: m.module.mandatoryBeforeFirstShift
          ? `Complete ${m.module.name} before your first shift`
          : `Complete ${m.module.name} to book ${kindLabel} shifts`,
      });
    }
  }
  const steps = induction ? inductionBlockers(induction, [kind]) : [];
  return { eligible: steps.length === 0 && blockers.length === 0, hasRole, trainee, induction: steps, blockers, reason: steps[0] ?? blockers[0]?.message ?? null };
}
