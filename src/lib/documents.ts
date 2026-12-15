// Agreements and resources as a volunteer sees them. Shared by the web pages
// and the native app's API so both say the same.
import type { Document, Volunteer } from "@/generated/prisma/client";
import { addDays, todayISO } from "./dates";
import { agreementDueISO } from "./induction";
import { db } from "./db";
import { RESOURCE_KINDS, RESOURCE_NEW_DAYS, STAFF_ROLE } from "./domain";

export type VolunteerDocument = {
  document: Document;
  /** The latest version they signed or confirmed reading, and when. */
  readVersion: number | null;
  readAt: Date | null;
  /** An agreement they need to sign or read (again). */
  needsAction: boolean;
  /** A new version within its grace period: the date to accept it by,
   *  bookings carrying on until then. */
  dueISO: string | null;
};

/** A document is for everyone when it names no roles. */
export function documentIsFor(doc: Pick<Document, "roles">, roles: readonly string[]): boolean {
  return doc.roles.length === 0 || doc.roles.some((r) => roles.includes(r));
}

/** A resource is for the roles it names, or everyone when it names none.
 *  Employees see every one: the roles pick which volunteers it is for, and
 *  staff need Satisfy's policies whichever of them a policy is aimed at. */
export function resourceIsFor(doc: Pick<Document, "roles">, roles: readonly string[]): boolean {
  return roles.includes(STAFF_ROLE) || documentIsFor(doc, roles);
}

/** The agreements in force that are for this volunteer, in display order. */
export async function agreementsFor(me: Pick<Volunteer, "id" | "roles">): Promise<VolunteerDocument[]> {
  const docs = await db.document.findMany({
    where: { archived: false, kind: "AGREEMENT" },
    include: { acknowledgements: { where: { volunteerId: me.id }, orderBy: { version: "desc" }, take: 1 } },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
  });
  const today = todayISO();
  return docs
    .filter((d) => documentIsFor(d, me.roles))
    .map(({ acknowledgements, ...document }) => {
      const read = acknowledgements[0] ?? null;
      const needsAction = (read?.version ?? 0) < document.version;
      return { document, readVersion: read?.version ?? null, readAt: read?.createdAt ?? null, needsAction, dueISO: needsAction && read ? agreementDueISO(document, today) : null };
    });
}

export type VolunteerResource = {
  document: Document;
  /** Added in the last RESOURCE_NEW_DAYS days. */
  isNew: boolean;
};

/** Whether a resource added at this moment still shows as new today. */
export function resourceIsNew(createdAt: Date, today = todayISO()): boolean {
  return todayISO(createdAt) > addDays(today, -RESOURCE_NEW_DAYS);
}

/** The resources in use that are for this person: policies, then guides
 *  and videos, then the rest, each in the coordinator's order. */
export async function resourcesFor(me: Pick<Volunteer, "roles">): Promise<VolunteerResource[]> {
  const docs = await db.document.findMany({
    where: { archived: false, kind: { in: [...RESOURCE_KINDS] } },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
  });
  const today = todayISO();
  const section = (d: Document) => (RESOURCE_KINDS as readonly string[]).indexOf(d.kind);
  return docs
    .filter((d) => resourceIsFor(d, me.roles))
    .sort((a, b) => section(a) - section(b))
    .map((document) => ({ document, isNew: resourceIsNew(document.createdAt, today) }));
}
