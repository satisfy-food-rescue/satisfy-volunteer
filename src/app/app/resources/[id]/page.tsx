import { notFound } from "next/navigation";
import { RESOURCES_TITLE, RESOURCE_SECTION, isResourceKind } from "@/lib/domain";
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
  return (
    <AppPage className="pt-3">
      <AppPageHeader back={{ href: "/app/resources", label: RESOURCES_TITLE }} eyebrow={RESOURCE_SECTION[d.kind].title} title={d.title} description={d.summary} />
      <DocumentFrame title={d.title} url={d.url} body={d.body} className="max-w-[60rem]" />
    </AppPage>
  );
}
