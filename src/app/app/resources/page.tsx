import { BookOpen } from "lucide-react";
import { requireVolunteer } from "@/lib/session";
import { resourcesFor } from "@/lib/documents";
import { RESOURCES_TITLE, RESOURCE_KINDS, RESOURCE_OWN_PAGE, RESOURCE_SECTION } from "@/lib/domain";
import { AppPage, AppPageHeader } from "@/components/app/app-page-header";
import { ResourceList, ResourcePageLink } from "@/components/app/resource-list";
import { EmptyState } from "@/components/shared/empty-state";

export const metadata = { title: RESOURCES_TITLE };

/** Each kind of resource under its own heading. The policies are many, so
 *  they get one row here that opens a page of their own. */
export default async function ResourcesPage() {
  const me = await requireVolunteer();
  const resources = await resourcesFor(me);
  const sections = RESOURCE_KINDS.map((kind) => ({ kind, items: resources.filter((r) => r.document.kind === kind) })).filter((s) => s.items.length > 0);
  return (
    <AppPage className="pt-3">
      <AppPageHeader
        back={{ href: "/app/profile", label: "Me", tabBarOnly: true }}
        eyebrow="Health and safety, policies and more"
        title={RESOURCES_TITLE}
        description="Satisfy's health and safety information, policies, guides and videos on using the volunteer app, and more from Satisfy. Have a look whenever you like: there is nothing to sign or tick."
      />
      {sections.length === 0 ? (
        <EmptyState icon={BookOpen} title="Nothing here yet" description="The coordinator adds health and safety information, policies, guides and videos here. We will let you know when something new arrives." />
      ) : (
        <div className="flex flex-col gap-8">
          {sections.map(({ kind, items }) => (
            <section key={kind} aria-labelledby={`res-${kind}-h`}>
              <h2 id={`res-${kind}-h`} className="text-xl text-ink">{RESOURCE_SECTION[kind].title}</h2>
              <p className="mb-3 mt-0.5 text-sm text-muted-foreground">{RESOURCE_SECTION[kind].hint}</p>
              {RESOURCE_OWN_PAGE[kind] ? (
                <ResourcePageLink href={`/app/resources/${RESOURCE_OWN_PAGE[kind]}`} title={RESOURCE_SECTION[kind].title} count={items.length} newCount={items.filter((r) => r.isNew).length} />
              ) : (
                <ResourceList resources={items} />
              )}
            </section>
          ))}
        </div>
      )}
    </AppPage>
  );
}
