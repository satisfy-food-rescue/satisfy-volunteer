import "server-only";
// Deleting someone for good, from their profile in the admin: for test
// people before the live import, duplicates, and anyone who asks for
// everything Satisfy holds to go. Nothing is kept, unlike deactivating (all
// of it) or a volunteer closing their own account (deleteMyAccount, which
// keeps their shifts and training without a name). The server actions in
// src/app/admin/actions.ts check requireAdmin() and pass the admin in.
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "./db";
import { isoToDate, todayISO } from "./dates";
import { fullName } from "./domain";
import { isDemo } from "./env";
import { afterShiftReleased } from "./cover";
import type { ActionResult } from "./volunteer-actions";

/** What the coordinator types to confirm, compared without fussing over
 *  capitals or spacing. */
const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

const DEMO = "People cannot be deleted in the demo. Its data is reset every day.";

/** Deletes a volunteer or employee and everything about them: bookings past
 *  and future, training, agreements, checks, absences, notes, messages, and
 *  the applications they came through. Messages to coordinators that name
 *  them because of those applications go too. Shifts they were on stay, and
 *  a coming one left short asks for cover like any other release. */
export async function deletePerson(actor: Pick<Volunteer, "id">, id: string, typedName: string): Promise<ActionResult> {
  if (isDemo()) return { ok: false, error: DEMO };
  if (id === actor.id) return { ok: false, error: "You cannot delete your own account." };
  const person = await db.volunteer.findUnique({ where: { id } });
  if (!person) return { ok: false, error: "That person has already been deleted.", notFound: true };
  if (person.role === "ADMIN") return { ok: false, error: `${person.firstName} is a coordinator. Remove their coordinator access first, under Coordinators.` };
  const name = fullName(person);
  if (!sameName(typedName, name)) return { ok: false, error: `Type ${name} to confirm.` };

  const shiftIds = await db.$transaction(async (tx) => {
    const upcoming = await tx.assignment.findMany({
      where: { volunteerId: id, status: "CONFIRMED", shift: { status: "SCHEDULED", date: { gte: isoToDate(todayISO()) } } },
      select: { shiftId: true },
    });
    const applications = await tx.application.findMany({ where: { OR: [{ volunteerId: id }, { email: person.email }] }, select: { id: true } });
    const applicationIds = applications.map((a) => a.id);
    await tx.email.deleteMany({ where: { OR: [{ volunteerId: id }, { applicationId: { in: applicationIds } }, { ref: { in: applicationRefs(applicationIds) } }] } });
    await tx.application.deleteMany({ where: { id: { in: applicationIds } } });
    // The rest goes with the account (onDelete: Cascade in the schema).
    await tx.volunteer.delete({ where: { id } });
    return [...new Set(upcoming.map((a) => a.shiftId))];
  });
  let gaps = 0;
  for (const shiftId of shiftIds) if (await afterShiftReleased(shiftId, null)) gaps++;
  return { ok: true, message: `${name} has been deleted.${gaps ? ` ${gaps} upcoming ${gaps === 1 ? "shift now needs" : "shifts now need"} cover.` : ""}` };
}

/** The coordinator emails about an application, which name the applicant. */
function applicationRefs(ids: string[]): string[] {
  return ids.flatMap((id) => [`application-new:${id}`, `application-new-harvest:${id}`, `harvest-signup:${id}`]);
}

/** Deletes a declined application and the emails about it. One that led to
 *  an account goes when the person is deleted. */
export async function deleteApplication(id: string): Promise<ActionResult> {
  if (isDemo()) return { ok: false, error: DEMO };
  const application = await db.application.findUnique({ where: { id } });
  if (!application) return { ok: false, error: "That application has already been deleted.", notFound: true };
  if (application.status !== "DECLINED") return { ok: false, error: application.status === "APPROVED" ? "That application was approved. Delete the person from their profile instead." : "Decline the application first." };
  await db.$transaction([
    db.email.deleteMany({ where: { OR: [{ applicationId: id }, { ref: { in: applicationRefs([id]) } }] } }),
    db.application.delete({ where: { id } }),
  ]);
  return { ok: true, message: `${application.firstName} ${application.lastName}'s application has been deleted.` };
}
