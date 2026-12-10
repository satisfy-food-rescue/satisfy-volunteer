import { Route as RouteIcon, Truck } from "lucide-react";
import { requireAdmin } from "@/lib/session";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/shared/page-header";
import { Chip } from "@/components/shared/status-chip";
import { DeleteRouteButton, RouteEditor, StopList } from "@/components/admin/route-editor";

export const metadata = { title: "Routes" };

/** The collection routes: their names, as volunteers see them on driver
 *  help shifts, and the stops on each. */
export default async function RoutesPage() {
  await requireAdmin();
  const routes = await db.route.findMany({
    orderBy: { order: "asc" },
    include: { donors: { orderBy: { name: "asc" } }, templates: { where: { active: true }, select: { id: true, name: true }, orderBy: { order: "asc" } } },
  });
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <PageHeader
        eyebrow="Set-up"
        title="Routes"
        description="The collection routes and the stops on each. A route's name is what volunteers see on the roster and on driver help and volunteer driver shifts, and its stops are listed on each shift. Changes show straight away. To rename a shift itself, such as Driver help: Rangiora / Kaiapoi, edit it under Shift types."
      />
      <RouteEditor />
      {routes.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card px-4 py-8 text-center text-muted-foreground">No routes yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {routes.map((r) => (
            <article key={r.id} className="rounded-2xl border border-border bg-card p-4" aria-labelledby={`route-${r.id}-h`}>
              <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-sky-tint text-sky-text">
                  <RouteIcon className="size-6" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 id={`route-${r.id}-h`} className="flex flex-wrap items-center gap-2 text-xl text-ink">
                    {r.name}
                    {r.isVolunteerDriven && <Chip tone="info" size="sm">Volunteer-driven</Chip>}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {r.area ? `${r.area} · ` : ""}
                    {r.templates.length > 0 ? `Used by ${r.templates.map((t) => t.name).join(", ")}` : "Not used by any shift type yet"}
                  </p>
                </div>
                {/* The form, when open, takes a line of its own below. */}
                <RouteEditor route={{ id: r.id, name: r.name, area: r.area, isVolunteerDriven: r.isVolunteerDriven }} />
                {r.templates.length === 0 && <DeleteRouteButton id={r.id} name={r.name} />}
              </div>
              <section className="mt-4 border-t border-border pt-4" aria-label={`Stops on ${r.name}`}>
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink"><Truck className="size-4 text-sky" aria-hidden /> Stops</h3>
                <StopList routeId={r.id} stops={r.donors.map((d) => ({ id: d.id, name: d.name, suburb: d.suburb }))} />
              </section>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
