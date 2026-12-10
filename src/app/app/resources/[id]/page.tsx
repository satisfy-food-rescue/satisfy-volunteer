import { notFound } from "next/navigation";
import { RESOURCES_TITLE, RESOURCE_OWN_PAGE, RESOURCE_SECTION, isResourceKind } from "@/lib/domain";
import { requireVolunteer } from "@/lib/session";
import { resourcesFor } from "@/lib/documents";
import { AppPage, AppPageHeader } from "@/components/app/app-page-header";
import { DocumentFrame } from "@/components/shared/document-frame";

export const metadata = { title: RESOURCES_TITLE };

export default async function ResourcePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireVolunteer();
  const { id } = await params;
  const found = (await resourcesFor(me)).find((r) => r.document.id === id);
  if (!found) notFound();
  const d = found.document;
  if (!isResourceKind(d.kind)) notFound();
  // A policy goes back to the policies, which have a page of their own.
  const page = RESOURCE_OWN_PAGE[d.kind];
  const back = page ? { href: `/app/resources/${page}`, label: RESOURCE_SECTION[d.kind].title } : { href: "/app/resources", label: RESOURCES_TITLE };
  return (
    <AppPage className="pt-3">
      <AppPageHeader back={back} eyebrow={RESOURCE_SECTION[d.kind].title} title={d.title} description={d.summary} />
      <DocumentFrame title={d.title} url={d.url} body={d.body} className="max-w-[60rem]" />
    </AppPage>
  );
}
