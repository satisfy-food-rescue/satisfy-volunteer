import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { ACTIVE_POOL } from "./pool";
import { dateToISO, isoToDate, todayISO } from "./dates";
import { ABSENCE_REASON_LABEL, ROLE_LABEL, SHIFT_KIND_LABEL, fullName, isAdHocKind, isRoadKind, needsStaff, staffTitle, type ShiftKind } from "./domain";
import { eligibilityFor, moduleStatuses } from "./training";
import { inductionsFor } from "./induction-data";

export const shiftInclude = {
  template: { include: { route: true, staffSlots: { select: { weekday: true } } } },
  assignments: { include: { volunteer: true, absence: true } },
  lead: true,
  staff: true,
  siteInductionAcceptances: { select: { volunteerId: true, acceptedAt: true } },
} satisfies Prisma.ShiftInclude;

export type ShiftFull = Prisma.ShiftGetPayload<{ include: typeof shiftInclude }>;
export type AssignmentFull = ShiftFull["assignments"][number];

export type ShiftView = {
  shift: ShiftFull;
  iso: string;
  kind: ShiftKind;
  /** The shift's own title (a harvest's "Apple picking"), else the template's. */
  name: string;
  isDraft: boolean;
  confirmed: AssignmentFull[];
  released: AssignmentFull[];
  confirmedCount: number;
  spotsLeft: number;
  isFull: boolean;
  /** Published, and confirmed crew below the minimum needed. */
  isShort: boolean;
  /** Short on a recurring shift: a gap volunteers are asked to cover. Ad hoc
   *  shifts (harvests) are never gaps, since nobody covers them; a short
   *  harvest only alerts the coordinators. */
  isGap: boolean;
  shortBy: number;
  /** Why the gap exists, for coordinators, e.g. "Brian Tweedie away (holiday)". */
  causes: string[];
  /** The same for volunteers: who is away, never why, since a reason such as
   *  sick is the absent volunteer's own business. */
  crewCauses: string[];
  location: string;
  /** Who the crew work alongside: the day's staff member, "Sarah Jones
   *  (driver)"; "a driver to be confirmed" when nobody is picked on a shift
   *  type that has usual staff; else the shift type's own words. Null for
   *  harvests, which have a lead instead. */
  workingWith: string | null;
  /** A driven route or warehouse shift from today on, not cancelled, with
   *  no staff member picked. */
  staffMissing: boolean;
};

/** "Sarah Jones (driver)", from the day's staff member. With nobody picked,
 *  "a driver to be confirmed" once the shift type has usual staff set (its own
 *  words may name someone who is away), else the shift type's words
 *  ("Dave (staff driver)"). */
export function workingWith(shift: Pick<ShiftFull, "staff" | "template">): string | null {
  const { template } = shift;
  if (isAdHocKind(template.kind)) return null;
  if (shift.staff) return `${fullName(shift.staff)} (${staffTitle(template.kind)})`;
  if (template.staffSlots.length > 0 && needsStaff(template.kind, template.route?.isVolunteerDriven ?? false)) {
    return `a ${staffTitle(template.kind)} to be confirmed`;
  }
  return template.workingWith;
}

export function shiftLocation(shift: { location: string | null; template: { kind: ShiftKind; route: { name: string } | null } }): string {
  if (shift.location) return shift.location;
  const { template } = shift;
  if (template.kind === "HARVEST") return "Location to be confirmed";
  if (!isRoadKind(template.kind)) return "Satisfy warehouse, Rangiora";
  return `${template.route?.name ?? "Route"} collection, departs the warehouse`;
}

/** A shift type's name as listed under a volunteer: routes drop their kind
 *  ("Route 2" from "Driver help: Route 2"), the rest use the kind's label. */
export function shiftTypeShortName(kind: ShiftKind, name: string): string {
  return isRoadKind(kind) ? name.split(": ")[1] ?? name : SHIFT_KIND_LABEL[kind];
}

export function shiftName(shift: { title: string | null; template: { name: string } }): string {
  return shift.title || shift.template.name;
}

export function decorateShift(shift: ShiftFull): ShiftView {
  const active = shift.assignments.filter((a) => a.status === "CONFIRMED" || a.status === "ATTENDED" || a.status === "NO_SHOW");
  const confirmed = active.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const released = shift.assignments.filter((a) => a.status === "RELEASED");
  const confirmedCount = confirmed.length;
  const shortBy = Math.max(0, shift.needed - confirmedCount);
  const causes = released.map((r) => {
    const reason = r.absence ? ABSENCE_REASON_LABEL[r.absence.reason].toLowerCase() : "away";
    return `${fullName(r.volunteer)} away (${reason})`;
  });
  const crewCauses = released.map((r) => `${fullName(r.volunteer)} away`);
  const kind = shift.template.kind;
  const adHoc = isAdHocKind(kind);
  if (shortBy > 0 && causes.length === 0 && !adHoc) {
    causes.push("No regular volunteer for this slot");
    crewCauses.push("No regular volunteer for this slot");
  }
  return {
    shift,
    iso: dateToISO(shift.date),
    kind,
    name: shiftName(shift),
    isDraft: shift.status === "DRAFT",
    confirmed,
    released,
    confirmedCount,
    spotsLeft: Math.max(0, shift.capacity - confirmedCount),
    isFull: confirmedCount >= shift.capacity,
    isShort: shift.status === "SCHEDULED" && shortBy > 0,
    isGap: shift.status === "SCHEDULED" && shortBy > 0 && !adHoc,
    shortBy,
    causes,
    crewCauses,
    location: shiftLocation(shift),
    workingWith: workingWith(shift),
    staffMissing: !shift.staffId && shift.status !== "CANCELLED" && needsStaff(kind, shift.template.route?.isVolunteerDriven ?? false) && dateToISO(shift.date) >= todayISO(),
  };
}

/** Drafts are for coordinators only. Everything a volunteer sees leaves them
 *  out, so a shift appears for volunteers the moment it is published. */
type Visibility = { drafts?: boolean };

export async function shiftsBetween(fromISO: string, toISO: string, { drafts = false }: Visibility = {}): Promise<ShiftView[]> {
  const shifts = await db.shift.findMany({
    where: { date: { gte: isoToDate(fromISO), lte: isoToDate(toISO) }, ...(drafts ? {} : { status: { not: "DRAFT" } }) },
    include: shiftInclude,
    orderBy: [{ date: "asc" }, { template: { order: "asc" } }, { startTime: "asc" }],
  });
  return shifts.map(decorateShift);
}

export async function shiftById(id: string, { drafts = false }: Visibility = {}): Promise<ShiftView | null> {
  const shift = await db.shift.findUnique({ where: { id }, include: shiftInclude });
  if (!shift || (shift.status === "DRAFT" && !drafts)) return null;
  return decorateShift(shift);
}

export async function gapsBetween(fromISO: string, toISO: string): Promise<ShiftView[]> {
  return (await shiftsBetween(fromISO, toISO)).filter((s) => s.isGap);
}

/** Volunteers who could be added to a shift right now: hold the role, training
 *  current, not already on it, not away, and not on another shift that day. */
export async function availableForShift(view: ShiftView) {
  const today = todayISO();
  const [volunteers, modules, sameDay] = await Promise.all([
    db.volunteer.findMany({
      where: { ...ACTIVE_POOL, roles: { has: view.kind } },
      include: {
        trainingRecords: true,
        absences: { where: { startDate: { lte: view.shift.date }, endDate: { gte: view.shift.date } } },
        assignments: { where: { source: "COVER", status: { in: ["CONFIRMED", "ATTENDED"] } }, select: { id: true } },
        regularSlots: { select: { weekday: true } },
      },
      orderBy: [{ firstName: "asc" }],
    }),
    db.trainingModule.findMany(),
    db.assignment.findMany({
      // A cancelled shift leaves its crew free that day.
      where: { status: { in: ["CONFIRMED", "ATTENDED"] }, shift: { date: view.shift.date, status: "SCHEDULED" } },
      select: { volunteerId: true },
    }),
  ]);
  const busy = new Set(sameDay.map((a) => a.volunteerId));
  const free = volunteers.filter((v) => !busy.has(v.id) && v.absences.length === 0);
  const inductions = await inductionsFor(free, today);
  return free
    .map((v) => {
      const statuses = moduleStatuses(v, modules, v.trainingRecords, today);
      const elig = eligibilityFor(v, view.kind, statuses, inductions.get(v.id) ?? null);
      return { volunteer: v, eligibility: elig, coversBefore: v.assignments.length };
    })
    .filter((x) => x.eligibility.eligible);
}

/** Shift types a coordinator can create a one-off shift from, with how many
 *  active volunteers a callout would reach. Harvest first: it is the reason
 *  one-off shifts exist. */
export async function shiftFormTemplates() {
  const [templates, volunteers] = await Promise.all([
    db.shiftTemplate.findMany({ where: { active: true }, include: { route: true }, orderBy: { order: "asc" } }),
    db.volunteer.findMany({ where: ACTIVE_POOL, select: { roles: true } }),
  ]);
  return templates
    .map((t) => ({
      id: t.id,
      name: t.name,
      kind: t.kind,
      startTime: t.startTime,
      endTime: t.endTime,
      capacity: t.capacity,
      needed: t.needed,
      defaultLocation: shiftLocation({ location: null, template: t }),
      holders: volunteers.filter((v) => v.roles.includes(t.kind)).length,
      roleLabel: ROLE_LABEL[t.kind],
    }))
    .sort((a, b) => Number(b.kind === "HARVEST") - Number(a.kind === "HARVEST"));
}
