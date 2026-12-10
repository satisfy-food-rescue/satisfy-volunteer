import { FileText } from "lucide-react";
import { requireVolunteer } from "@/lib/session";
import { resourcesFor } from "@/lib/documents";
import { RESOURCES_TITLE, RESOURCE_SECTION } from "@/lib/domain";
import { AppPage, AppPageHeader } from "@/components/app/app-page-header";
import { ResourceList } from "@/components/app/resource-list";
import { EmptyState } from "@/components/shared/empty-state";

const { title, hint } = RESOURCE_SECTION.POLICY;

export const metadata = { title };

/** Every policy, on a page of its own so the many policies do not crowd the
 *  rest of Resources. */
export default async function PoliciesPage() {
  const me = await requireVolunteer();
  const policies = (await resourcesFor(me)).filter((r) => r.document.kind === "POLICY");
  return (
    <AppPage className="pt-3">
      <AppPageHeader back={{ href: "/app/resources", label: RESOURCES_TITLE }} eyebrow={RESOURCES_TITLE} title={title} description={`${hint} Have a look whenever you like: there is nothing to sign or tick.`} />
      {policies.length === 0 ? <EmptyState icon={FileText} title="No policies yet" description="The coordinator adds Satisfy's policies here." /> : <ResourceList resources={policies} />}
    </AppPage>
  );
}
