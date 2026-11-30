import Link from "next/link";
import { BookOpen, ChevronRight, CirclePlay, ExternalLink, FileText, Globe } from "lucide-react";
import { documentSiteLabel, linkKind } from "@satisfy/core/documents";
import type { Document } from "@/generated/prisma/client";
import { requireVolunteer } from "@/lib/session";
import { resourcesFor, type VolunteerResource } from "@/lib/documents";
import { RESOURCES_TITLE, RESOURCE_KINDS, RESOURCE_SECTION } from "@/lib/domain";
import { AppPage, AppPageHeader } from "@/components/app/app-page-header";
import { Chip } from "@/components/shared/status-chip";
import { EmptyState } from "@/components/shared/empty-state";

export const metadata = { title: RESOURCES_TITLE };

export default async function ResourcesPage() {
  const me = await requireVolunteer();
  const resources = await resourcesFor(me);
  const sections = RESOURCE_KINDS.map((kind) => ({ kind, items: resources.filter((r) => r.document.kind === kind) })).filter((s) => s.items.length > 0);
  return (
    <AppPage className="pt-3">
      <AppPageHeader
        back={{ href: "/app/profile", label: "Me", tabBarOnly: true }}
        eyebrow="Policies, guides and more"
        title={RESOURCES_TITLE}
        description="Satisfy's policies, guides and videos on using the volunteer app, and more from Satisfy. Have a look whenever you like: there is nothing to sign or tick."
      />
      {sections.length === 0 ? (
        <EmptyState icon={BookOpen} title="Nothing here yet" description="The coordinator adds policies, guides and videos here. We will let you know when something new arrives." />
      ) : (
        <div className="flex flex-col gap-8">
          {sections.map(({ kind, items }) => (
            <section key={kind} aria-labelledby={`res-${kind}-h`}>
              <h2 id={`res-${kind}-h`} className="text-xl text-ink">{RESOURCE_SECTION[kind].title}</h2>
              <p className="mb-3 mt-0.5 text-sm text-muted-foreground">{RESOURCE_SECTION[kind].hint}</p>
              <ul className="grid gap-2 @4xl/app:grid-cols-2">
                {items.map((r) => <ResourceRow key={r.document.id} resource={r} />)}
              </ul>
            </section>
          ))}
        </div>
      )}
    </AppPage>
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
  const className = "flex h-full min-h-16 items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm transition-colors hover:border-teal/60";
  return (
    <li>
      {external ? (
        <a href={d.url} target="_blank" rel="noopener noreferrer" className={className}>{inner}</a>
      ) : (
        <Link href={`/app/resources/${d.id}`} className={className}>{inner}</Link>
      )}
    </li>
  );
}
