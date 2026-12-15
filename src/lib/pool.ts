// The volunteer pool: who the roster, the volunteer and training lists,
// announcements, callouts and reports count. Everyone with a volunteer
// account, plus coordinators and employees who also volunteer
// (Volunteer.alsoVolunteers).
// Someone can hold both jobs, so their shifts and training show up
// wherever a volunteer's would.
import type { AccountRole, Prisma } from "@/generated/prisma/client";

/** Spread into a `where` to keep to the pool. */
export const IN_POOL = { OR: [{ role: "VOLUNTEER" }, { alsoVolunteers: true }] } satisfies Prisma.VolunteerWhereInput;

/** Active members of the pool. */
export const ACTIVE_POOL = { status: "ACTIVE", ...IN_POOL } satisfies Prisma.VolunteerWhereInput;

/** Everyone whose training is tracked: the pool, and employees (who do the
 *  training required for the Employee role). Training lists, figures and
 *  reminders read this, and so do resources, which employees see too. */
export const IN_TRAINING = { OR: [{ role: "VOLUNTEER" }, { alsoVolunteers: true }, { role: "STAFF" }] } satisfies Prisma.VolunteerWhereInput;
export const ACTIVE_TRAINING = { status: "ACTIVE", ...IN_TRAINING } satisfies Prisma.VolunteerWhereInput;

export function inVolunteerPool(v: { role: AccountRole; alsoVolunteers: boolean }): boolean {
  return v.role === "VOLUNTEER" || v.alsoVolunteers;
}
