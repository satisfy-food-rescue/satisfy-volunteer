import "server-only";
import type { StaffSession, StaffShift, StaffWeek } from "@satisfy/core/api";
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "../db";
import { addDays, formatInstantRange, todayISO, weekMonday } from "../dates";
import { crewNamesHidden, fullName } from "../domain";
import { isFirstAider } from "../first-aid";
import { shiftsBetween, workingWith } from "../roster";
import { sessionsBetween } from "../sessions";

/** The week's roster for an employee (or a coordinator) to read: published
 *  shifts and every training session, Monday to Sunday. Harvest pickers are
 *  counted, not named. */
export async function staffWeek(me: Pick<Volunteer, "id">, anyDayISO?: string): Promise<StaffWeek> {
  const today = todayISO();
  const monday = weekMonday(anyDayISO ?? today);
  const sunday = addDays(monday, 6);
  const [shifts, sessions] = await Promise.all([shiftsBetween(monday, sunday), sessionsBetween(monday, sunday)]);
  const routeIds = [...new Set(shifts.map((s) => s.shift.template.routeId).filter((id): id is string => Boolean(id)))];
  const donors = routeIds.length ? await db.donor.findMany({ where: { routeId: { in: routeIds } }, select: { routeId: true, name: true }, orderBy: { name: "asc" } }) : [];
  const stopsFor = (routeId: string | null) => (routeId ? donors.filter((d) => d.routeId === routeId).map((d) => d.name) : []);

  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((iso) => ({
    iso,
    shifts: shifts.filter((s) => s.iso === iso).map((view): StaffShift => {
      const crew = view.confirmed;
      return {
        id: view.shift.id,
        iso,
        kind: view.kind,
        name: view.name,
        startTime: view.shift.startTime,
        endTime: view.shift.endTime,
        location: view.location,
        mapUrl: view.shift.mapUrl,
        notes: view.shift.notes,
        stops: stopsFor(view.shift.template.routeId),
        staffName: view.shift.staff ? workingWith(view.shift) : null,
        mine: view.shift.staffId === me.id,
        cancelled: view.shift.status === "CANCELLED",
        needed: view.shift.needed,
        booked: crew.length,
        crew: crewNamesHidden(view.kind) ? [] : crew.map((a) => ({ firstName: a.volunteer.firstName, lastName: a.volunteer.lastName, firstAider: isFirstAider(a.volunteer, today) })),
      };
    }),
    sessions: sessions.filter((s) => s.iso === iso).map((s): StaffSession => ({
      id: s.session.id,
      moduleName: s.session.module.name,
      timeLabel: formatInstantRange(s.session.startsAt, s.session.endsAt),
      startTime: s.startTime,
      location: s.session.location,
      trainerName: s.session.trainer ? fullName(s.session.trainer) : null,
      mine: s.session.trainerId === me.id,
      going: s.going.length,
    })),
  }));
  return { today, monday, days };
}
