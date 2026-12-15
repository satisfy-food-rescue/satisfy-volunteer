import "server-only";
// Coordinators add and edit the agreements and resources volunteers see. The
// documents themselves stay in Google Drive, owned by the board; here they
// are linked and described, and agreements are versioned. Editing an
// agreement changes nothing for volunteers: publishing a new version asks
// them to sign or read it again, before their next booking or by the end of
// a grace period, and can tell them by email and push. Resources (policies, guides and videos, the annual
// report) are never ticked: adding one can tell everyone it is for, and
// edits show straight away. The server actions in
// src/app/admin/document-actions.ts check requireAdmin().
import { z } from "zod";
import type { Document } from "@/generated/prisma/client";
import { db } from "./db";
import { RESOURCE_KINDS, VOLUNTEER_ROLES, isResourceKind, sortRoles } from "./domain";
import { addMonths, dateToISO, formatDate, isoToDate, todayISO } from "./dates";
import { agreementDueISO } from "./induction";
import { ACTIVE_POOL, ACTIVE_TRAINING } from "./pool";
import { documentIsFor, resourceIsFor } from "./documents";
import { queueEmailAndPush, queuePushOrEmail } from "./emails";
import { documentUpdated, documentUpdatedPush, resourceAdded, resourceAddedPush } from "./email-templates";
import type { ActionResult } from "./volunteer-actions";

export const documentSchema = z.object({
  /** Null adds a new document. */
  id: z.string().min(1).nullable(),
  kind: z.enum(["AGREEMENT", ...RESOURCE_KINDS]),
  /** Agreements: signed, or read and understood. Ignored for resources. */
  acceptance: z.enum(["SIGN", "READ"]).default("SIGN"),
  title: z.string().trim().min(2, "Add a title.").max(100),
  summary: z.string().trim().min(2, "Add a one-line summary.").max(300),
  url: z.union([z.literal(""), z.url({ protocol: /^https$/, error: "The link must start with https://" }).max(500)]),
  body: z.string().trim().max(10000),
  /** Agreements: who signs. Resources: who it is for; none is everyone. */
  roles: z.array(z.enum(VOLUNTEER_ROLES)),
  /** New documents only: tell everyone it is for. */
  notify: z.boolean(),
});
export type DocumentInput = z.input<typeof documentSchema>;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Who a document is for: active volunteers for an agreement, and employees
 *  as well for a resource. */
async function audience(doc: Pick<Document, "kind" | "roles">) {
  const resource = isResourceKind(doc.kind);
  const people = await db.volunteer.findMany({ where: resource ? ACTIVE_TRAINING : ACTIVE_POOL, orderBy: { firstName: "asc" } });
  return people.filter((v) => (resource ? resourceIsFor : documentIsFor)(doc, v.roles));
}

/** Tells everyone a document is for, once each: an agreement's current
 *  version by email and push, a new resource by push to their phones or,
 *  without the app, by email. */
async function notify(doc: Document): Promise<number> {
  const people = await audience(doc);
  const prefix = isResourceKind(doc.kind) ? `resource:${doc.id}:` : `document:${doc.id}:${doc.version}:`;
  const sent = new Set((await db.email.findMany({ where: { ref: { startsWith: prefix } }, select: { ref: true } })).map((e) => e.ref));
  // Who accepted an earlier version, and so has the grace period, if any.
  const due = isResourceKind(doc.kind) ? null : agreementDueISO(doc, todayISO());
  const accepted = due ? new Set((await db.documentAcknowledgement.findMany({ where: { documentId: doc.id }, select: { volunteerId: true } })).map((a) => a.volunteerId)) : new Set<string>();
  let count = 0;
  for (const v of people) {
    const ref = `${prefix}${v.id}`;
    if (sent.has(ref)) continue;
    if (isResourceKind(doc.kind)) {
      const p = { firstName: v.firstName, title: doc.title, summary: doc.summary, documentId: doc.id };
      await queuePushOrEmail(v, resourceAdded(p), resourceAddedPush(p), ref);
    } else {
      const p = { firstName: v.firstName, title: doc.title, note: doc.versionNote, as: doc.acceptance === "READ" ? ("read" as const) : ("sign" as const), dueISO: accepted.has(v.id) ? due : null };
      await queueEmailAndPush(v, documentUpdated(p), documentUpdatedPush(p), ref);
    }
    count++;
  }
  return count;
}

/** After everything else of its kind. */
async function nextOrder(kind: Document["kind"]): Promise<number> {
  const last = await db.document.findFirst({ where: { kind }, orderBy: { order: "desc" }, select: { order: true } });
  return (last?.order ?? 0) + 1;
}

export async function saveDocument(input: DocumentInput): Promise<ActionResult> {
  const parsed = documentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const d = parsed.data;
  const agreement = d.kind === "AGREEMENT";
  if (agreement && d.roles.length === 0) return { ok: false, error: `Pick the roles that ${d.acceptance === "READ" ? "read" : "sign"} it.` };
  if (!d.url && !d.body) return { ok: false, error: agreement ? "Add the Google Drive link, or the words volunteers read." : "Add the link, or the words volunteers read." };
  const data = { kind: d.kind, acceptance: agreement ? d.acceptance : "SIGN", title: d.title, summary: d.summary, url: d.url || null, body: d.body || null, roles: sortRoles(d.roles) } as const;
  if (d.id) {
    const before = await db.document.findUnique({ where: { id: d.id } });
    if (!before) return { ok: false, error: "That document no longer exists.", notFound: true };
    if ((before.kind === "AGREEMENT") !== agreement) return { ok: false, error: agreement ? "A resource cannot become an agreement. Add a new one instead." : "An agreement cannot become a resource. Add a new one instead." };
    // Moved to another heading: it goes to the end there, as a new one would.
    const order = before.kind === d.kind ? {} : { order: await nextOrder(d.kind) };
    await db.document.update({ where: { id: d.id }, data: { ...data, ...order } });
    return { ok: true, message: agreement ? "Saved. Publish a new version when volunteers need to read it again." : "Saved. Volunteers see the change straight away." };
  }
  const doc = await db.document.create({ data: { ...data, order: await nextOrder(d.kind) } });
  const reach = (await audience(doc)).length;
  const told = d.notify ? await notify(doc) : 0;
  const who = agreement ? plural(reach, "volunteer", "volunteers") : plural(reach, "person", "people");
  return {
    ok: true,
    message: agreement
      ? `Added. ${who} need to ${d.acceptance === "READ" ? "read" : "sign"} it before their next booking${told ? ", and have been emailed" : ""}.`
      : `Added. ${who} can see it under Resources${told ? ` and ${told === 1 ? "has" : "have"} been told` : ""}.`,
  };
}

/** The longest grace period a new version can give. */
export const AGREEMENT_GRACE_MAX_MONTHS = 12;

export const publishSchema = z.object({
  id: z.string().min(1),
  /** What changed, shown to volunteers. */
  note: z.string().trim().max(500),
  notify: z.boolean(),
  /** Volunteers who accepted an earlier version have until this day
   *  (YYYY-MM-DD) to accept this one; null asks before their next booking. */
  graceUntil: z.iso.date().nullable().default(null),
});

/** A new version of an agreement: everyone it is for signs or reads it
 *  again before their next booking. Resources have no versions. */
export async function publishVersion(input: z.input<typeof publishSchema>): Promise<ActionResult> {
  const parsed = publishSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.path[0] === "graceUntil" ? "Pick a date for the grace period." : "Keep the note under 500 characters." };
  const { id, note, notify: tell, graceUntil } = parsed.data;
  const today = todayISO();
  if (graceUntil && graceUntil <= today) return { ok: false, error: "The grace period needs to end after today." };
  if (graceUntil && graceUntil > addMonths(today, AGREEMENT_GRACE_MAX_MONTHS)) return { ok: false, error: `Keep the grace period to ${AGREEMENT_GRACE_MAX_MONTHS} months or less.` };
  const before = await db.document.findUnique({ where: { id } });
  if (!before || before.archived) return { ok: false, error: "That document is no longer in use.", notFound: true };
  if (before.kind !== "AGREEMENT") return { ok: false, error: "Only agreements have versions. Edit a resource and volunteers see the change straight away." };
  const doc = await db.document.update({ where: { id }, data: { version: { increment: 1 }, versionNote: note || null, versionAt: new Date(), graceUntil: graceUntil ? isoToDate(graceUntil) : null } });
  const told = tell ? await notify(doc) : 0;
  const verb = doc.acceptance === "READ" ? "read" : "sign";
  const when = doc.graceUntil
    ? `Volunteers who accepted an earlier version have until ${formatDate(dateToISO(doc.graceUntil))} to ${verb} it, and keep booking until then; anyone new ${verb}s it before their first booking`
    : `Volunteers ${verb} it again before their next booking`;
  return { ok: true, message: `Version ${doc.version} published. ${when}${told ? `; ${plural(told, "volunteer has", "volunteers have")} been emailed` : ""}.` };
}

export const reorderSchema = z.object({
  kind: z.enum(RESOURCE_KINDS),
  /** Every resource of the kind in use, first to last. */
  ids: z.array(z.string().min(1)).min(1).max(500),
});

/** Puts the resources under one heading in the coordinator's order, which
 *  volunteers see too. Archived ones go after them. The list has to be the
 *  whole heading, so one added or archived meanwhile is not lost track of. */
export async function reorderResources(input: z.input<typeof reorderSchema>): Promise<ActionResult> {
  const parsed = reorderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That order could not be saved. Refresh the page and try again." };
  const { kind, ids } = parsed.data;
  return db.$transaction(async (tx): Promise<ActionResult> => {
    const docs = await tx.document.findMany({ where: { kind }, orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { id: true, archived: true } });
    const inUse = new Set(docs.filter((d) => !d.archived).map((d) => d.id));
    if (ids.length !== inUse.size || new Set(ids).size !== ids.length || ids.some((id) => !inUse.has(id))) {
      return { ok: false, error: "This list has changed since you opened it. Refresh the page and try again." };
    }
    const all = [...ids, ...docs.filter((d) => d.archived).map((d) => d.id)];
    for (const [i, id] of all.entries()) await tx.document.update({ where: { id }, data: { order: i + 1 } });
    return { ok: true, message: "Order saved. Volunteers see it straight away." };
  });
}

/** Archived documents disappear for volunteers and agreements stop being
 *  required. The record of who signed or read them is kept. */
export async function setDocumentArchived(id: string, archived: boolean): Promise<ActionResult> {
  const { count } = await db.document.updateMany({ where: { id }, data: { archived } });
  if (count === 0) return { ok: false, error: "That document no longer exists.", notFound: true };
  return { ok: true, message: archived ? "Archived. Volunteers no longer see it." : "Restored. Volunteers can see it again." };
}
