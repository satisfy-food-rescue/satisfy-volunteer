import { Download, ExternalLink, FileText } from "lucide-react";
import { documentSiteLabel, linkKind } from "@satisfy/core/documents";
import type { Document } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/session";
import { db } from "@/lib/db";
import { ACTIVE_TRAINING } from "@/lib/pool";
import { formatDate, todayISO } from "@/lib/dates";
import { RESOURCES_TITLE, RESOURCE_KINDS, RESOURCE_SECTION, ROLE_SHORT } from "@/lib/domain";
import { resourceIsFor, resourceIsNew } from "@/lib/documents";
import { availableGuides, fileSize, guideHref } from "@/lib/guides";
import { PageHeader } from "@/components/shared/page-header";
import { Chip } from "@/components/shared/status-chip";
import { ArchiveDocumentButton, DocumentEditor } from "@/components/admin/document-controls";
import { ResourceSection } from "@/components/admin/resource-order";
import { Button } from "@/components/ui/button";

export const metadata = { title: RESOURCES_TITLE };

const LINK_LABEL = { DOCUMENT: "shown in the app", VIDEO: "a video, plays in the app", PAGE: "opens in a new tab" } as const;

export default async function ResourcesAdminPage() {
  await requireAdmin();
  const [documents, people, guides] = await Promise.all([
    db.document.findMany({ where: { kind: { in: [...RESOURCE_KINDS] } }, orderBy: [{ archived: "asc" }, { order: "asc" }, { createdAt: "asc" }] }),
    db.volunteer.findMany({ where: ACTIVE_TRAINING, select: { roles: true } }),
    availableGuides(),
  ]);
  const today = todayISO();
  const reach = (d: Document) => people.filter((v) => resourceIsFor(d, v.roles)).length;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <PageHeader
        eyebrow="Set-up"
        title={RESOURCES_TITLE}
        description="Health and safety information, policies, guides and videos on using the volunteer app, and anything else from Satisfy, such as the annual report. Volunteers and employees find them under Resources, to look at whenever they like; nothing is signed or ticked. Policies are listed on a page of their own, so the rest stays easy to find. Change order puts each heading in the order you want. Edits show straight away, and adding one can let everyone it is for know."
      />
      {guides.length > 0 && <HowToGuides guides={guides} />}
      <div className="self-start"><DocumentEditor kind="POLICY" /></div>
      {RESOURCE_KINDS.map((kind) => {
        const docs = documents.filter((d) => d.kind === kind);
        return (
          <ResourceSection key={kind} kind={kind} title={RESOURCE_SECTION[kind].title} hint={RESOURCE_SECTION[kind].hint} items={docs.filter((d) => !d.archived).map((d) => ({ id: d.id, title: d.title }))}>
            {docs.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border bg-card px-4 py-6 text-center text-muted-foreground">None yet.</p>
            ) : (
              docs.map((d) => <ResourceCard key={d.id} d={d} reach={reach(d)} isNew={!d.archived && resourceIsNew(d.createdAt, today)} />)
            )}
          </ResourceSection>
        );
      })}
    </div>
  );
}

function ResourceCard({ d, reach, isNew }: { d: Document; reach: number; isNew: boolean }) {
  return (
    <article className={d.archived ? "rounded-2xl border border-dashed border-border bg-card/60 p-4" : "rounded-2xl border border-border bg-card p-4"}>
      <h3 className="flex flex-wrap items-center gap-2 text-xl text-ink">
        {d.title}
        {isNew && <Chip tone="good" size="sm">New</Chip>}
        {d.archived && <Chip tone="muted" size="sm">Archived</Chip>}
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">{d.summary}</p>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
        <span>Added {formatDate(todayISO(d.createdAt))}</span>
        <span>{d.roles.length === 0 ? "For everyone" : `For ${d.roles.map((r) => ROLE_SHORT[r].toLowerCase()).join(", ")} and employees`}{d.archived ? "" : `, ${reach} ${reach === 1 ? "person" : "people"}`}</span>
        {d.url && (
          <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-teal hover:underline">
            {documentSiteLabel(d.url)} <ExternalLink className="size-3.5" aria-hidden />
            <span className="font-normal text-muted-foreground">({LINK_LABEL[linkKind(d.url)]})</span>
          </a>
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!d.archived && <DocumentEditor kind={d.kind} document={{ id: d.id, kind: d.kind, acceptance: d.acceptance, title: d.title, summary: d.summary, url: d.url ?? "", body: d.body ?? "", roles: d.roles }} />}
        <ArchiveDocumentButton id={d.id} title={d.title} archived={d.archived} accept="resource" />
      </div>
    </article>
  );
}

/** The printable how-to guides, to download and share. */
function HowToGuides({ guides }: { guides: Awaited<ReturnType<typeof availableGuides>> }) {
  return (
    <section aria-labelledby="guides-h" className="rounded-2xl border border-border bg-card p-5">
      <h2 id="guides-h" className="text-2xl text-ink">How-to guides</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        Step-by-step guides to the volunteer app and the admin, with pictures, to print or share. To put one in the app, upload it to Google Drive, share it as anyone with the link can view, and add the link under Guides and videos.
      </p>
      <ul className="mt-4 grid gap-3 @3xl/admin:grid-cols-3">
        {guides.map((g) => (
          <li key={g.file} className="flex flex-col gap-3 rounded-xl border border-border p-4">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-teal-tint text-teal">
                <FileText className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="font-bold text-ink">{g.title}</h3>
                <p className="text-sm text-muted-foreground">{g.description}</p>
              </div>
            </div>
            <div className="mt-auto flex items-center gap-3">
              <Button variant="outline" render={<a href={guideHref(g)} download />} className="h-11">
                <Download className="size-4" aria-hidden /> Download<span className="sr-only"> the {g.title.toLowerCase()}</span>
              </Button>
              <span className="text-sm text-muted-foreground tabular">PDF, {fileSize(g.bytes)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
