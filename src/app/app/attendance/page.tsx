import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, ClipboardList, Clock, MapPin, Users } from "lucide-react";
import { requireVolunteer } from "@/lib/session";
import { formatDay, formatTimeRange, relativeDay, todayISO } from "@/lib/dates";
import { ATTENDANCE_DAYS_AFTER } from "@/lib/domain";
import { attendanceShifts, attendanceWindow, leadsShift, offersAttendance, unmarked } from "@/lib/attendance";
import type { ShiftView } from "@/lib/roster";
import { AppPage, AppPageHeader } from "@/components/app/app-page-header";
import { Chip } from "@/components/shared/status-chip";
import { EmptyState } from "@/components/shared/empty-state";

export const metadata = { title: "Harvest attendance" };

export default async function AttendancePage() {
  const me = await requireVolunteer();
  const today = todayISO();
  if (!(await offersAttendance(me, today))) notFound();
  const shifts = await attendanceShifts(me, today);
  const coordinator = me.role === "ADMIN";
  const groups = [
    { key: "today", title: "Today", shifts: shifts.filter((s) => s.iso === today) },
    { key: "recent", title: "To finish marking", shifts: shifts.filter((s) => s.iso < today).reverse() },
    { key: "coming", title: "Coming up", shifts: shifts.filter((s) => s.iso > today) },
  ].filter((g) => g.shifts.length > 0);

  return (
    <AppPage width="reading" className="pt-3">
      <AppPageHeader
        back={{ href: "/app/profile", label: "Me", tabBarOnly: true }}
        eyebrow="Harvests"
        title="Harvest attendance"
        description={`${coordinator ? "Every harvest" : "The harvests you lead"}, with the crew and their phone numbers. Mark who turned up from the day of the harvest until ${ATTENDANCE_DAYS_AFTER} days after.`}
      />
      {groups.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No harvests right now" description={coordinator ? "Harvests show here from four weeks ahead until a week after." : "When a coordinator asks you to lead a harvest, it shows here."} />
      ) : (
        groups.map((g) => (
          <section key={g.key} aria-labelledby={`att-${g.key}`} className="flex flex-col gap-3">
            <h2 id={`att-${g.key}`} className="text-xl text-ink">{g.title}</h2>
            <ul className="flex flex-col gap-3">
              {g.shifts.map((view) => <AttendanceCard key={view.shift.id} view={view} today={today} leading={leadsShift(me, view)} />)}
            </ul>
          </section>
        ))
      )}
    </AppPage>
  );
}

function AttendanceCard({ view, today, leading }: { view: ShiftView; today: string; leading: boolean }) {
  const toMark = unmarked(view);
  const open = attendanceWindow(view, today) === "open";
  return (
    <li>
      <Link href={`/app/attendance/${view.shift.id}`} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 hover:border-teal/50">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-ink">{view.name}</span>
            {leading && <Chip tone="info" size="sm">You lead</Chip>}
            {open && view.confirmedCount > 0 && (toMark > 0 ? <Chip tone="warn" size="sm">{toMark} to mark</Chip> : <Chip tone="good" size="sm">All marked</Chip>)}
          </span>
          <span className="mt-1 flex flex-col gap-0.5 text-sm text-ink-soft">
            <span className="inline-flex items-center gap-1.5"><Clock className="size-4 shrink-0 text-sky" aria-hidden />{view.iso === today ? "Today" : `${relativeDay(view.iso, today)}, ${formatDay(view.iso)}`}, <span className="tabular">{formatTimeRange(view.shift.startTime, view.shift.endTime)}</span></span>
            <span className="inline-flex items-center gap-1.5"><MapPin className="size-4 shrink-0 text-sky" aria-hidden /><span className="truncate">{view.location}</span></span>
            <span className="inline-flex items-center gap-1.5"><Users className="size-4 shrink-0 text-sky" aria-hidden /><span className="tabular">{view.confirmedCount} on the crew</span></span>
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}
