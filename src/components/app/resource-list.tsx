import Link from "next/link";
import { ChevronRight, CirclePlay, ExternalLink, FileText, FolderOpen, Globe } from "lucide-react";
import { documentSiteLabel, linkKind } from "@satisfy/core/documents";
import type { Document } from "@/generated/prisma/client";
import type { VolunteerResource } from "@/lib/documents";
import { Chip } from "@/components/shared/status-chip";

// The rows on Resources and on its Policies page.

// Rows in the grid fill their cell, so a pair lines up.
const ROW_BASE = "flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm transition-colors hover:border-teal/60";
const ROW = `${ROW_BASE} h-full`;

export function ResourceList({ resources }: { resources: VolunteerResource[] }) {
  return (
    <ul className="grid gap-2 @4xl/app:grid-cols-2">
      {resources.map((r) => <ResourceRow key={r.document.id} resource={r} />)}
    </ul>
  );
}

/** A page elsewhere with nothing written here opens straight away, in a new
 *  tab; everything else opens its own page, with the document or video. */
function opensDirectly(d: Document): d is Document & { url: string } {
  return d.url !== null && !d.body && linkKind(d.url) === "PAGE";
}

function ResourceRow({ resource: { document: d, isNew } }: { resource: VolunteerResource }) {
  const kind = d.url ? linkKind(d.url) : null;
  const Icon = kind === "VIDEO" ? CirclePlay : kind === "PAGE" ? Globe : FileText;
  const external = opensDirectly(d);
  const inner = (
    <>
      <Icon className="size-5 shrink-0 text-teal" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{d.title}</span>
        <span className="block text-sm text-muted-foreground">{d.summary}</span>
      </span>
      {isNew && <Chip tone="good" size="sm" className="shrink-0">New</Chip>}
      {external ? (
        <>
          <ExternalLink className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="sr-only"> (opens {documentSiteLabel(d.url)} in a new tab)</span>
        </>
      ) : (
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      )}
    </>
  );
  return (
    <li>
      {external ? (
        <a href={d.url} target="_blank" rel="noopener noreferrer" className={ROW}>{inner}</a>
      ) : (
        <Link href={`/app/resources/${d.id}`} className={ROW}>{inner}</Link>
      )}
    </li>
  );
}

/** One row standing for a whole page of resources, such as the policies. */
export function ResourcePageLink({ href, title, count, newCount }: { href: string; title: string; count: number; newCount: number }) {
  return (
    <Link href={href} className={`${ROW_BASE} @4xl/app:max-w-[calc(50%-0.25rem)]`}>
      <FolderOpen className="size-5 shrink-0 text-teal" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">All {title.toLowerCase()}</span>
        <span className="block text-sm text-muted-foreground tabular">{count} to look through</span>
      </span>
      {newCount > 0 && <Chip tone="good" size="sm" className="shrink-0">{newCount} new</Chip>}
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}
