import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock, HardHat, Info, LogOut, MapPin, Phone, UserRound, Users, XCircle } from "lucide-react";
import { requireVolunteer } from "@/lib/session";
import { formatDayLong, formatTimeRange, todayISO } from "@/lib/dates";
import { ATTENDANCE_DAYS_AFTER, fullName } from "@/lib/domain";
import { shiftById } from "@/lib/roster";
import { attendanceWindow, canSeeAttendance, headCount, leadsShift, unmarked } from "@/lib/attendance";
import { hasSiteInduction, siteInductionStatus } from "@/lib/site-induction";
import { AppPage, AppPageHeader } from "@/components/app/app-page-header";
import { AvatarBadge } from "@/components/shared/avatar-badge";
import { Chip } from "@/components/shared/status-chip";
import { EmptyState } from "@/components/shared/empty-state";
import { SignTimes } from "@/components/shared/sign-times";
import { AttendanceToggles } from "@/components/app/attendance-controls";

export const metadata = { title: "Harvest attendance" };

export default async function HarvestAttendancePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireVolunteer();
  const { id } = await params;
  const view = await shiftById(id);
  if (!view || !canSeeAttendance(me, view)) notFound();
  const today = todayISO();
  const stage = attendanceWindow(view, today);
  const induction = hasSiteInduction(view.shift);
  const toMark = unmarked(view);
  const onTheDay = view.iso === today;
  const heads = headCount(view);
  const leading = leadsShift(me, view);

  return (
    <AppPage width="reading" className="pt-3">
      <AppPageHeader back={{ href: "/app/attendance", label: "Harvest attendance" }} eyebrow={leading ? "You're leading" : "Harvest attendance"} title={view.name} />

      <dl className="grid gap-2 rounded-2xl border border-border bg-card p-4 text-ink">
        <div className="flex items-start gap-3">
          <dt><Clock className="mt-0.5 size-5 text-sky" aria-hidden /><span className="sr-only">When</span></dt>
          <dd>{formatDayLong(view.iso)}, <span className="tabular">{formatTimeRange(view.shift.startTime, view.shift.endTime)}</span></dd>
        </div>
        <div className="flex items-start gap-3">
          <dt><MapPin className="mt-0.5 size-5 text-sky" aria-hidden /><span className="sr-only">Where</span></dt>
          <dd>{view.location}</dd>
        </div>
        {!leading && (
          <div className="flex items-start gap-3">
            <dt><UserRound className="mt-0.5 size-5 text-sky" aria-hidden /><span className="sr-only">Lead</span></dt>
            <dd>{view.shift.lead ? `Led by ${fullName(view.shift.lead)}` : "No lead picked"}</dd>
          </div>
        )}
      </dl>

      {stage !== "open" && (
        <p className="flex items-start gap-2 rounded-xl bg-status-neutral-bg px-4 py-3 text-ink">
          <Info className="mt-0.5 size-5 shrink-0 text-status-neutral" aria-hidden />
          {stage === "before"
            ? "You can mark who turned up from the day of the harvest. Until then, here is who is coming."
            : `Attendance closed ${ATTENDANCE_DAYS_AFTER} days after the harvest. Ask a coordinator if something needs changing.`}
        </p>
      )}

      <section aria-labelledby="crew-h" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="crew-h" className="text-xl text-ink">Crew</h2>
          <span className="text-sm text-muted-foreground tabular">
            {view.confirmedCount} of {view.shift.capacity}
            {stage === "open" && view.confirmedCount > 0 ? `, ${toMark === 0 ? "all marked" : `${toMark} to mark`}` : ""}
          </span>
        </div>
        {onTheDay && view.confirmedCount > 0 && (
          <dl className="grid grid-cols-3 gap-2 text-center">
            {([["On site", heads.onSite], ["Signed out", heads.signedOut], ["Not marked", heads.toMark]] as const).map(([label, n]) => (
              <div key={label} className="flex flex-col-reverse rounded-xl border border-border bg-card px-2 py-3">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="font-display text-2xl font-bold text-ink tabular">{n}</dd>
              </div>
            ))}
          </dl>
        )}
        {view.confirmed.length === 0 ? (
          <EmptyState icon={Users} title="Nobody signed up yet" className="py-6" />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {view.confirmed.map((a) => {
              const status = induction ? siteInductionStatus(view.shift, a.volunteerId) : null;
              const name = fullName(a.volunteer);
              return (
                <li key={a.id} className="flex flex-col gap-3 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <AvatarBadge person={a.volunteer} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-bold text-ink">{a.volunteerId === me.id ? `${name} (you)` : name}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {/* Where they are now; the buttons below are only what can be done next. */}
                        {a.status === "ATTENDED" && (onTheDay ? a.signedOutAt ? <Chip tone="neutral" icon={LogOut} size="sm">Signed out</Chip> : <Chip tone="good" icon={CheckCircle2} size="sm">On site</Chip> : <Chip tone="good" icon={CheckCircle2} size="sm">Attended</Chip>)}
                        {a.status === "NO_SHOW" && <Chip tone="bad" icon={XCircle} size="sm">No-show</Chip>}
                        <SignTimes signedInAt={a.signedInAt} signedOutAt={a.signedOutAt} />
                        {status && (status.current ? <Chip tone="good" icon={HardHat} size="sm">Induction accepted</Chip> : <Chip tone="warn" icon={HardHat} size="sm">Induction not accepted</Chip>)}
                      </span>
                    </span>
                    {a.volunteer.phone && (
                      <a href={`tel:${a.volunteer.phone.replace(/[^\d+]/g, "")}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border text-teal hover:bg-teal-tint-soft" aria-label={`Call ${name}, ${a.volunteer.phone}`}>
                        <Phone className="size-5" aria-hidden />
                      </a>
                    )}
                  </div>
                  {stage === "open" && <AttendanceToggles assignmentId={a.id} status={a.status} signedOut={Boolean(a.signedOutAt)} onTheDay={onTheDay} name={name} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {induction && (
        <p className="text-sm text-muted-foreground">
          Anyone who has not accepted the <Link href={`/app/shifts/${view.shift.id}#site-induction`} className="font-semibold text-teal hover:underline">site induction</Link> can read it on the harvest&apos;s page before they start.
        </p>
      )}
    </AppPage>
  );
}
