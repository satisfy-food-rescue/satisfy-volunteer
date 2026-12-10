// Agreements, resources and induction for the native app, matching
// src/app/app/induction, src/app/app/agreements and src/app/app/resources.
import type { DocumentItem, ResourceItem } from "@satisfy/core/api";
import { documentEmbedUrl, linkKind } from "@satisfy/core/documents";
import { moduleParagraphs } from "@satisfy/core/training";
import { todayISO } from "../dates";
import { isResourceKind } from "../domain";
import { agreementsFor, resourcesFor, type VolunteerDocument, type VolunteerResource } from "../documents";
import type { Document, Volunteer } from "@/generated/prisma/client";

/** Google's viewer for a Drive document, else the link itself. */
const viewUrl = (d: Pick<Document, "url">) => (d.url ? (documentEmbedUrl(d.url) ?? d.url) : null);

export function documentItem({ document: d, readVersion, readAt, needsAction, dueISO }: VolunteerDocument): DocumentItem {
  return {
    id: d.id,
    kind: d.kind === "AGREEMENT" ? "AGREEMENT" : "POLICY",
    acceptance: d.acceptance,
    title: d.title,
    summary: d.summary,
    version: d.version,
    versionISO: todayISO(d.versionAt),
    versionNote: d.versionNote,
    url: d.url,
    viewUrl: viewUrl(d),
    paragraphs: moduleParagraphs(d.body),
    readVersion,
    readISO: readAt ? todayISO(readAt) : null,
    needsAction,
    dueISO,
  };
}

export function resourceItem({ document: d, isNew }: VolunteerResource): ResourceItem {
  if (!isResourceKind(d.kind)) throw new Error(`${d.id} is an agreement, not a resource`);
  return {
    id: d.id,
    kind: d.kind,
    title: d.title,
    summary: d.summary,
    url: d.url,
    viewUrl: viewUrl(d),
    linkKind: d.url ? linkKind(d.url) : null,
    paragraphs: moduleParagraphs(d.body),
    addedISO: todayISO(d.createdAt),
    isNew,
  };
}

/** What app builds up to 1.0.3 list under "Agreements and policies":
 *  agreements, then policies, which no longer need anyone to tick them. */
export async function legacyPolicyItems(me: Pick<Volunteer, "id" | "roles">): Promise<DocumentItem[]> {
  const [agreements, resources] = await Promise.all([agreementsFor(me), resourcesFor(me)]);
  const policies = resources
    .filter((r) => r.document.kind === "POLICY" || r.document.kind === "HEALTH_SAFETY")
    .map((r): VolunteerDocument => ({ document: r.document, readVersion: null, readAt: null, needsAction: false, dueISO: null }));
  return [...agreements, ...policies].map(documentItem);
}
