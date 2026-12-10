import "server-only";
// Staff on shifts: the employee (or coordinator) volunteers work alongside,
// the driver on a route or the supervisor at the warehouse. Each shift type
// has a usual staff member per weekday (StaffSlot); new shifts start with
// them, and a coordinator changes one day's for sickness and swaps. The
// crew are told when it changes, so driver help know who they ride with.
import { z } from "zod";
import type { Prisma, Volunteer } from "@/generated/prisma/client";
import { db } from "./db";
import { addDays, dateToISO, formatDay, formatWeekdays, isoToDate, todayISO, weekdayOf, WEEKDAY_LONG } from "./dates";
import { EMPLOYEE_VOLUNTEER_ROLES, ROLE_LABEL, fullName, isAdHocKind, normaliseEmail, STAFF_ROLE, staffTitle } from "./domain";
import { sendSignInLink } from "./auth";
import { changeRoles, openRolePeriods } from "./roles";
import { queueEmailAndPush } from "./emails";
import { notStarted } from "./regulars";
import { shiftById, shiftName } from "./roster";
import * as T from "./email-templates";
import type { ActionResult } from "./volunteer-actions";

type Admin = Pick<Volunteer, "id" | "firstName" | "lastName">;

/** Who can be the staff member on a shift or run a training session:
 *  active employees and coordinators. */
export const STAFF_CANDIDATES = { status: "ACTIVE", role: { in: ["STAFF", "ADMIN"] } } satisfies Prisma.VolunteerWhereInput;

/** `busy` says why someone may not be free on the day asked about: "away",
 *  or "on Driver help: Rangiora" when they are already staff on another
 *  shift. They can still be picked. */
export type StaffOption = { id: string; name: string; coordinator: boolean; busy: string | null };

/** Everyone who can be staff, and with `day`, who is away or already on
 *  another shift that day (other than `day.shiftId`). */
export async function staffOptions(day?: { iso: string; shiftId?: string }): Promise<StaffOption[]> {
  const people = await db.volunteer.findMany({ where: STAFF_CANDIDATES, select: { id: true, firstName: true, lastName: true, role: true }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] });
  const busy = new Map<string, string>();
  if (day) {
    const date = isoToDate(day.iso);
    const ids = people.map((p) => p.id);
    const [away, rostered] = await Promise.all([
      db.absence.findMany({ where: { volunteerId: { in: ids }, startDate: { lte: date }, endDate: { gte: date } }, select: { volunteerId: true } }),
      db.shift.findMany({ where: { staffId: { in: ids }, date, status: { not: "CANCELLED" }, ...(day.shiftId ? { id: { not: day.shiftId } } : {}) }, select: { staffId: true, title: true, template: { select: { name: true } } }, orderBy: { startTime: "asc" } }),
    ]);
    for (const s of rostered) if (!busy.has(s.staffId!)) busy.set(s.staffId!, `on ${shiftName(s)}`);
    for (const a of away) busy.set(a.volunteerId, "away");
  }
  return people.map((p) => ({ id: p.id, name: fullName(p), coordinator: p.role === "ADMIN", busy: busy.get(p.id) ?? null }));
}

/** Someone's usual days, one line per shift type: "Driver help: Rangiora"
 *  with "Driver, Mon to Fri". */
export function usualDays(slots: { weekday: number; template: { id: string; name: string; kind: Parameters<typeof staffTitle>[0] } }[]): { templateId: string; name: string; detail: string }[] {
  const byTemplate = new Map<string, { name: string; kind: Parameters<typeof staffTitle>[0]; days: number[] }>();
  for (const s of slots) {
    const entry = byTemplate.get(s.template.id) ?? { name: s.template.name, kind: s.template.kind, days: [] };
    entry.days.push(s.weekday);
    byTemplate.set(s.template.id, entry);
  }
  return [...byTemplate.entries()].map(([templateId, t]) => ({ templateId, name: t.name, detail: `${staffTitle(t.kind).replace(/^./, (c) => c.toUpperCase())}, ${formatWeekdays(t.days)}` }));
}

/** The shift type's usual staff member on that day's weekday, if they can
 *  still be put on shifts. */
export async function usualStaff(templateId: string, iso: string): Promise<string | null> {
  const slot = await db.staffSlot.findUnique({ where: { templateId_weekday: { templateId, weekday: weekdayOf(iso) } }, include: { staff: { select: { status: true, role: true } } } });
  return slot && slot.staff.status === "ACTIVE" && slot.staff.role !== "VOLUNTEER" ? slot.staffId : null;
}

/** Changes one shift's staff member (null takes them off). While the shift is
 *  published and still to come, the crew are told who they are with now,
 *  and the new staff member is told they are on it. */
export async function setShiftStaff(admin: Admin, shiftId: string, staffId: string | null): Promise<ActionResult> {
  const view = await shiftById(shiftId, { drafts: true });
  if (!view) return { ok: false, error: "That shift no longer exists.", notFound: true };
  if (isAdHocKind(view.kind)) return { ok: false, error: "Harvests have a lead instead." };
  if (view.shift.status === "CANCELLED") return { ok: false, error: "That shift is cancelled." };
  if (!notStarted(view.shift)) return { ok: false, error: "That shift has already started." };
  if (staffId === view.shift.staffId) return { ok: true, message: "No change." };
  const staff = staffId ? await db.volunteer.findFirst({ where: { id: staffId, ...STAFF_CANDIDATES } }) : null;
  if (staffId && !staff) return { ok: false, error: "Only an active employee or coordinator can be the staff member on a shift." };
  const busy = staffId ? await db.shift.findFirst({ where: { staffId, date: view.shift.date, status: { not: "CANCELLED" }, id: { not: shiftId } }, include: { template: true } }) : null;
  await db.shift.update({ where: { id: shiftId }, data: { staffId } });

  const title = staffTitle(view.kind);
  const told = view.shift.status === "SCHEDULED" ? await tellCrew(view.shift.id, staff) : 0;
  if (staff && view.shift.status === "SCHEDULED") {
    const p = { firstName: staff.firstName, shiftName: view.name, dateISO: view.iso, start: view.shift.startTime, end: view.shift.endTime, staffTitle: title, crew: view.confirmed.filter((a) => a.status === "CONFIRMED").map((a) => fullName(a.volunteer)), changedBy: admin.firstName };
    await queueEmailAndPush(staff, T.staffAssigned(p), T.staffAssignedPush(p), `staff-assigned:${shiftId}:${staff.id}`);
  }
  const who = staff ? `${staff.firstName} is the ${title} on this shift${view.shift.status === "SCHEDULED" ? " and has been told" : ""}.` : `Nobody is down as the ${title} now.`;
  const crew = told === 0 ? "" : ` ${told} ${told === 1 ? "volunteer on it has" : "volunteers on it have"} been told.`;
  const clash = busy ? ` Note: ${staff!.firstName} is also on ${busy.title || busy.template.name} that day.` : "";
  return { ok: true, message: `${who}${crew}${clash}` };
}

/** Tells everyone booked on a shift who their staff member is now. Each
 *  change is told once per person. */
async function tellCrew(shiftId: string, staff: Pick<Volunteer, "id" | "firstName" | "lastName"> | null): Promise<number> {
  const view = await shiftById(shiftId);
  if (!view) return 0;
  let told = 0;
  for (const a of view.confirmed) {
    if (a.status !== "CONFIRMED") continue;
    const ref = `staff-changed:${shiftId}:${staff?.id ?? "none"}:${a.volunteerId}:${Date.now()}`;
    const p = { firstName: a.volunteer.firstName, shiftName: view.name, dateISO: view.iso, start: view.shift.startTime, end: view.shift.endTime, shiftId, staffName: staff ? fullName(staff) : null, staffTitle: staffTitle(view.kind) };
    if (await queueEmailAndPush(a.volunteer, T.staffChanged(p), T.staffChangedPush(p), ref)) told++;
  }
  return told;
}

/** Sets who is usually the staff member on a shift type's weekday (null
 *  clears it). Upcoming shifts that still had the old usual person, or
 *  nobody, move to the new one; a day changed by hand keeps its change.
 *  Nobody is messaged: the change is to the pattern, and the coordinator
 *  is told how many shifts moved. */
export async function setStaffSlot(_admin: Admin, templateId: string, weekday: number, staffId: string | null): Promise<ActionResult> {
  const template = await db.shiftTemplate.findUnique({ where: { id: templateId }, include: { staffSlots: true } });
  if (!template || isAdHocKind(template.kind)) return { ok: false, error: "That shift type has no weekly shifts.", notFound: true };
  if (!template.weekdays.includes(weekday)) return { ok: false, error: `${template.name} does not run on ${WEEKDAY_LONG[weekday]}s.` };
  const staff = staffId ? await db.volunteer.findFirst({ where: { id: staffId, ...STAFF_CANDIDATES } }) : null;
  if (staffId && !staff) return { ok: false, error: "Only an active employee or coordinator can be the usual staff member." };
  const old = template.staffSlots.find((s) => s.weekday === weekday)?.staffId ?? null;
  if (old === staffId) return { ok: true, message: "No change." };
  const upcoming = (
    await db.shift.findMany({
      where: { templateId, status: { not: "CANCELLED" }, date: { gte: isoToDate(todayISO()) }, OR: [{ staffId: old }, { staffId: null }] },
      select: { id: true, date: true, startTime: true },
    })
  ).filter((s) => weekdayOf(dateToISO(s.date)) === weekday && notStarted(s));
  await db.$transaction([
    staffId
      ? db.staffSlot.upsert({ where: { templateId_weekday: { templateId, weekday } }, create: { templateId, weekday, staffId }, update: { staffId } })
      : db.staffSlot.deleteMany({ where: { templateId, weekday } }),
    db.shift.updateMany({ where: { id: { in: upcoming.map((s) => s.id) } }, data: { staffId } }),
  ]);
  const day = `${WEEKDAY_LONG[weekday]}s`;
  const moved = upcoming.length === 0 ? "" : ` ${upcoming.length} upcoming ${upcoming.length === 1 ? "shift" : "shifts"} updated; use Message crew if the people on them should know.`;
  return { ok: true, message: staff ? `${staff.firstName} is usually on ${template.name} on ${day}.${moved}` : `${template.name} on ${day} has no usual staff member now.${moved}` };
}

/** An employee or coordinator marked away comes off the shifts and training
 *  sessions they were on in those days, so each shows as needing someone.
 *  Returns what they came off, for the coordinator. */
export async function releaseStaff(staffId: string, startISO: string, endISO: string): Promise<string[]> {
  const today = todayISO();
  const from = startISO > today ? startISO : today;
  if (endISO < from) return [];
  const shifts = (await db.shift.findMany({ where: { staffId, status: { not: "CANCELLED" }, date: { gte: isoToDate(from), lte: isoToDate(endISO) } }, include: { template: true }, orderBy: { date: "asc" } })).filter((s) => notStarted(s));
  const sessions = await db.trainingSession.findMany({ where: { trainerId: staffId, startsAt: { gte: new Date() } }, include: { module: true }, orderBy: { startsAt: "asc" } });
  const inRange = sessions.filter((s) => {
    const iso = todayISO(s.startsAt);
    return iso >= from && iso <= endISO;
  });
  await db.$transaction([
    db.shift.updateMany({ where: { id: { in: shifts.map((s) => s.id) } }, data: { staffId: null } }),
    db.trainingSession.updateMany({ where: { id: { in: inRange.map((s) => s.id) } }, data: { trainerId: null } }),
  ]);
  return [
    ...shifts.map((s) => `${s.title || s.template.name}, ${formatDay(dateToISO(s.date))}`),
    ...inRange.map((s) => `${s.module.name} training, ${formatDay(todayISO(s.startsAt))}`),
  ];
}

/** Tells a session's trainer they are running it, once per session and
 *  trainer, while it is still to come. */
export async function tellTrainer(admin: Admin, sessionId: string): Promise<boolean> {
  const s = await db.trainingSession.findUnique({ where: { id: sessionId }, include: { module: true, trainer: true, rsvps: { where: { status: "GOING" }, select: { id: true } } } });
  if (!s?.trainer || s.startsAt <= new Date()) return false;
  const ref = `session-trainer:${s.id}:${s.trainer.id}`;
  if (await db.email.findFirst({ where: { ref }, select: { id: true } })) return false;
  const p = { firstName: s.trainer.firstName, moduleName: s.module.name, startsAt: s.startsAt, dateISO: todayISO(s.startsAt), location: s.location, going: s.rsvps.length, changedBy: admin.firstName };
  return queueEmailAndPush(s.trainer, T.sessionTrainer(p), T.sessionTrainerPush(p), ref);
}

/** Picks who runs an in-person training session (null for nobody yet). The
 *  trainer is told, while it is still to come. */
export async function setSessionTrainer(admin: Admin, sessionId: string, trainerId: string | null): Promise<ActionResult> {
  const session = await db.trainingSession.findUnique({ where: { id: sessionId } });
  if (!session) return { ok: false, error: "That session no longer exists.", notFound: true };
  if (session.trainerId === trainerId) return { ok: true, message: "No change." };
  const trainer = trainerId ? await db.volunteer.findFirst({ where: { id: trainerId, ...STAFF_CANDIDATES } }) : null;
  if (trainerId && !trainer) return { ok: false, error: "Only an active employee or coordinator can run a session." };
  await db.trainingSession.update({ where: { id: sessionId }, data: { trainerId } });
  if (!trainer) return { ok: true, message: "Trainer removed." };
  const told = await tellTrainer(admin, sessionId);
  return { ok: true, message: told ? `${trainer.firstName} is running this session and has been told.` : `${trainer.firstName} is running this session.` };
}

// Employee accounts ---------------------------------------------------------

export const newEmployeeSchema = z.object({
  firstName: z.string().trim().min(1, "Add a first name.").max(60),
  lastName: z.string().trim().max(60),
  email: z.email("Check the email address."),
  phone: z.string().trim().max(30),
  sendInvite: z.boolean(),
});
export type NewEmployeeInput = z.input<typeof newEmployeeSchema>;
type NewEmployeeField = "firstName" | "lastName" | "email" | "phone";
export type CreateEmployeeResult = { ok: true; message: string; id: string } | { ok: false; error: string; field?: NewEmployeeField };

/** Adds a member of staff: they can sign in to read the roster, do the
 *  training set for employees, and be picked as a driver, supervisor or
 *  trainer. They are not in the volunteer pool. */
export async function createEmployee(admin: Admin, input: unknown): Promise<CreateEmployeeResult> {
  const parsed = newEmployeeSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const key = issue?.path[0];
    return { ok: false, error: issue?.message ?? "Please check the form.", field: typeof key === "string" && key in newEmployeeSchema.shape && key !== "sendInvite" ? (key as NewEmployeeField) : undefined };
  }
  const d = parsed.data;
  const email = normaliseEmail(d.email);
  if (await db.volunteer.findUnique({ where: { email }, select: { id: true } })) {
    return { ok: false, error: "Someone with that email is already on the system. Use another address for their staff account.", field: "email" };
  }
  const employee = await db.$transaction(async (tx) => {
    const created = await tx.volunteer.create({ data: { firstName: d.firstName, lastName: d.lastName || null, email, phone: d.phone || null, role: "STAFF", roles: [STAFF_ROLE] } });
    await openRolePeriods(tx, created.id, created.roles);
    return created;
  });
  await db.contactLog.create({ data: { volunteerId: employee.id, authorId: admin.id, kind: "ACCOUNT_CREATED", summary: `Employee account added by ${admin.firstName}.` } });
  const invited = d.sendInvite ? await sendSignInLink(employee, "INVITE") : false;
  const tail = !d.sendInvite ? "" : invited ? ` ${employee.firstName} has been emailed a link to set up their account.` : " The invite email could not be sent; try again from their page.";
  return { ok: true, id: employee.id, message: `${fullName(employee)} added.${tail}` };
}

/** Deactivating signs an employee out and takes them off the days they are
 *  the usual or rostered driver, supervisor or trainer, which then show as
 *  needing someone. */
export async function setEmployeeActive(admin: Admin, employeeId: string, active: boolean): Promise<ActionResult> {
  const employee = await db.volunteer.findFirst({ where: { id: employeeId, role: "STAFF" } });
  if (!employee) return { ok: false, error: "Employee not found.", notFound: true };
  if ((employee.status === "ACTIVE") === active) return { ok: true, message: "No change." };
  if (active) {
    await db.$transaction([
      db.volunteer.update({ where: { id: employee.id }, data: { status: "ACTIVE" } }),
      db.contactLog.create({ data: { volunteerId: employee.id, authorId: admin.id, kind: "STATUS_CHANGED", summary: "Reactivated." } }),
    ]);
    return { ok: true, message: `${employee.firstName} is active again. Set their usual days on Shift types.` };
  }
  const duties = await releaseStaff(employee.id, todayISO(), addDays(todayISO(), 3650));
  const slots = await db.staffSlot.count({ where: { staffId: employee.id } });
  await db.$transaction([
    db.volunteer.update({ where: { id: employee.id }, data: { status: "INACTIVE" } }),
    db.staffSlot.deleteMany({ where: { staffId: employee.id } }),
    db.session.deleteMany({ where: { volunteerId: employee.id } }),
    db.authToken.deleteMany({ where: { volunteerId: employee.id, usedAt: null } }),
    db.contactLog.create({ data: { volunteerId: employee.id, authorId: admin.id, kind: "STATUS_CHANGED", summary: `Deactivated. Taken off ${slots} usual ${slots === 1 ? "day" : "days"} and ${duties.length} upcoming ${duties.length === 1 ? "shift or session" : "shifts and sessions"}.` } }),
  ]);
  return { ok: true, message: `${employee.firstName} deactivated.${duties.length ? ` ${duties.length} upcoming ${duties.length === 1 ? "shift or session needs" : "shifts and sessions need"} someone else.` : ""}` };
}

export const employeeVolunteeringSchema = z.object({
  employeeId: z.string().min(1),
  /** Volunteer roles beside Employee; none means they only work here. */
  roles: z.array(z.enum(EMPLOYEE_VOLUNTEER_ROLES)),
});

/** Lets an employee volunteer too, such as in the harvest pool, or stops
 *  it. While they hold a volunteer role they are in the volunteer lists and
 *  callouts, and book shifts of those roles like any volunteer. Shifts
 *  already booked stay booked. */
export async function setEmployeeVolunteering(admin: Admin, input: z.input<typeof employeeVolunteeringSchema>): Promise<ActionResult> {
  const parsed = employeeVolunteeringSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pick from the volunteer roles." };
  const { employeeId, roles } = parsed.data;
  const employee = await db.volunteer.findFirst({ where: { id: employeeId, role: "STAFF" } });
  if (!employee) return { ok: false, error: "Employee not found.", notFound: true };
  const next = [STAFF_ROLE, ...roles];
  const changed = await db.$transaction(async (tx) => {
    const { added, removed } = await changeRoles(employee.id, employee.roles, next, tx);
    await tx.volunteer.update({ where: { id: employee.id }, data: { alsoVolunteers: roles.length > 0 } });
    if (added.length + removed.length > 0) {
      const what = roles.length > 0 ? `Volunteers too: ${roles.map((r) => ROLE_LABEL[r]).join(", ")}.` : "No longer volunteers.";
      await tx.contactLog.create({ data: { volunteerId: employee.id, authorId: admin.id, kind: "ROLES_CHANGED", summary: what } });
    }
    return added.length + removed.length > 0;
  });
  if (!changed) return { ok: true, message: "No change." };
  return {
    ok: true,
    message: roles.length > 0
      ? `${employee.firstName} volunteers too now: ${roles.map((r) => ROLE_LABEL[r]).join(", ")}. They can sign up in the app.`
      : `${employee.firstName} no longer volunteers. Shifts they already booked stay booked.`,
  };
}
