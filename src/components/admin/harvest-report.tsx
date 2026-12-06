import { CalendarDays, Clock, Download, Sprout, Users } from "lucide-react";
import { formatMonth, formatMonthShort } from "@/lib/dates";
import type { harvestReport } from "@/lib/harvest-report";
import { Button } from "@/components/ui/button";
import { StatTile } from "@/components/admin/stat-tile";
import { BarChart } from "@/components/admin/bar-chart";
import { ChartDownload } from "@/components/admin/chart-download";

/** The harvest-only figures on Reports. */
export function HarvestReport({ report, today }: { report: Awaited<ReturnType<typeof harvestReport>>; today: string }) {
  const charts = [
    { title: "Harvests per month", file: "harvests", unit: "", header: "Harvests", about: "Published harvests that have taken place.", value: (m: (typeof report.months)[number]) => m.harvests },
    { title: "Harvest hours per month", file: "harvest-hours", unit: " h", header: "Hours", about: "Scheduled hours of everyone marked as attended.", value: (m: (typeof report.months)[number]) => Math.round(m.hours) },
    { title: "Pickers turned out per month", file: "harvest-pickers", unit: "", header: "Attendances", about: "Each person at each harvest counts once.", value: (m: (typeof report.months)[number]) => m.attended },
  ];
  return (
    <section className="flex flex-col gap-4" aria-labelledby="harvest-h">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="harvest-h" className="text-2xl text-ink">Harvests, last 12 months</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">The current month is partial.{report.unmarked > 0 ? ` ${report.unmarked} ${report.unmarked === 1 ? "place is" : "places are"} not marked yet, so not counted in hours.` : ""}</p>
        </div>
        <Button variant="outline" className="h-10" nativeButton={false} render={<a href="/admin/reports/harvests.csv" download />}>
          <Download className="size-4" aria-hidden /> Harvest attendance CSV
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-4 @xl/admin:grid-cols-2 @5xl/admin:grid-cols-4">
        <StatTile label="Harvests" value={report.harvests} hint="Held in the last 12 months" icon={CalendarDays} />
        <StatTile label="Harvest hours" value={Math.round(report.hours)} hint="Volunteer hours picking" icon={Clock} />
        <StatTile label="Different pickers" value={report.pickers} hint="Attended at least once" icon={Users} />
        <StatTile label="Harvest no-shows" value={report.noShows} hint="Signed up and did not come" icon={Sprout} />
      </div>
      <div className="grid grid-cols-1 gap-6 @4xl/admin:grid-cols-2">
        {charts.map((c) => (
          <section key={c.file} className="rounded-2xl border border-border bg-card p-5">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-xl text-ink">{c.title}</h3>
              <ChartDownload label={c.title.toLowerCase()} filename={`${c.file}-${today}`} header={["Month", c.header]} rows={report.months.map((m) => [formatMonth(m.m), c.value(m)])} />
            </div>
            <p className="mb-4 text-sm text-muted-foreground">{c.about}</p>
            <BarChart title={c.title} labelHeader="Month" valueHeader={c.header} unit={c.unit} data={report.months.map((m) => ({ label: formatMonthShort(m.m), sublabel: formatMonth(m.m), value: c.value(m), muted: m.isCurrent }))} />
          </section>
        ))}
      </div>
    </section>
  );
}
