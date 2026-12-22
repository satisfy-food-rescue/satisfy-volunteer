import { requireAdmin } from "@/lib/session";
import { isDemo } from "@/lib/env";
import { db } from "@/lib/db";
import { ACTIVE_TRAINING } from "@/lib/pool";
import { addDays, todayISO } from "@/lib/dates";
import { gapsBetween } from "@/lib/roster";
import { moduleStatuses, trainingSummary } from "@/lib/training";
import { inductionsFor } from "@/lib/induction-data";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { BrandFooter, LogoIcon } from "@/components/brand/logo";
import { RouteTransition } from "@/components/shared/route-transition";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  const today = todayISO();
  const [applications, gaps, volunteers, modules] = await Promise.all([
    db.application.count({ where: { status: "PENDING" } }),
    gapsBetween(today, addDays(today, 14)),
    db.volunteer.findMany({ where: ACTIVE_TRAINING, include: { trainingRecords: true } }),
    db.trainingModule.findMany(),
  ]);
  const overdue = volunteers.filter((v) => trainingSummary(moduleStatuses(v, modules, v.trainingRecords, today)).overdue > 0).length;
  // Checks that need the coordinator: renewals coming up or already lapsed.
  const inductions = await inductionsFor(volunteers, today);
  const mojDue = [...inductions.values()].filter((i) => i.moj.status === "RENEWAL_DUE" || i.moj.status === "EXPIRED").length;

  return (
    // A little wider than the default 16rem so the longest links fit in bold
    // beside a count badge when they are the current page.
    <SidebarProvider style={{ "--sidebar-width": "16.75rem" } as React.CSSProperties}>
      <AdminSidebar user={{ firstName: user.firstName, lastName: user.lastName, email: user.email }} demo={isDemo()} badges={{ applications, gaps: gaps.length, training: overdue, induction: mojDue }} />
      <SidebarInset id="main" className="min-w-0 bg-background">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 bg-teal px-3 text-white md:hidden print:hidden">
          <SidebarTrigger className="tap rounded-full text-white hover:bg-white/10 hover:text-white" />
          <LogoIcon tone="white" className="size-7" />
          <span className="font-display text-xs font-bold uppercase tracking-[0.18em] text-white">Coordinator</span>
        </header>
        {/* A container, so page layouts respond to the space beside the sidebar rather than the window. */}
        <RouteTransition className="@container/admin min-w-0 flex-1 px-5 py-8 md:px-10 md:py-10 print:p-0">{children}</RouteTransition>
        <BrandFooter className="pb-5 print:hidden" />
      </SidebarInset>
    </SidebarProvider>
  );
}
