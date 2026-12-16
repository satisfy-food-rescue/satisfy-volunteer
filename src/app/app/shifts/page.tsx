import Link from "next/link";
import { CalendarOff, ChevronDown, ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { redirect } from "next/navigation";
import { requireVolunteer } from "@/lib/session";
import { harvestOnly } from "@/lib/domain";
import { addDays, formatDayShort, isWeekday, nzClock, shiftEnded, todayISO, weekMonday, workWeek, WEEKDAY_LONG, weekdayOf, isoToDate, formatMonth } from "@/lib/dates";
import { shiftsBetween, type ShiftView } from "@/lib/roster";
import { sessionsBetween } from "@/lib/sessions";
import { SessionCard } from "@/components/app/session-card";
import { trainingContext } from "@/lib/volunteer-data";
import { eligibilityFor, lockFix } from "@/lib/training";
import { LockedShiftCard, ShiftCard } from "@/components/app/shift-card";
import { LockBanner } from "@/components/app/lock-banner";
import { AppPage, AppPageHeader } from "@/components/app/app-page-header";
import { Chip } from "@/components/shared/status-chip";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";
import { db } from "@/lib/db";

export const metadata = { title: "Shifts" };

export default async function ShiftsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const me = await requireVolunteer();
  // Harvest-only volunteers have no warehouse or driver shifts (see navFor).
  if (harvestOnly(me)) redirect("/app/harvest");
  const today = todayISO();
  const clock = nzClock(new Date());
  const { week } = await searchParams;
  // At the weekend the week worth showing is the coming one.
  const monday = weekMonday(week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : isWeekday(today) ? today : addDays(today, 2));
  const days = workWeek(monday);
  const [shifts, sessions, training, absences] = await Promise.all([
    shiftsBetween(days[0], days[4]),
    sessionsBetween(days[0], days[4], { volunteerId: me.id }),
    trainingContext(me, today),
    db.absence.findMany({ where: { volunteerId: me.id, startDate: { lte: isoToDate(days[4]) }, endDate: { gte: isoToDate(days[0]) } } }),
  ]);
  const eligibilityByKind = new Map([...new Set(shifts.map((s) => s.kind))].map((k) => [k, eligibilityFor(me, k, training.statuses, training.induction)] as const));
  const isAway = (iso: string) => absences.some((a) => a.startDate <= isoToDate(iso) && a.endDate >= isoToDate(iso));
  const thisWeek = weekMonday(today);
  // Why some shifts are locked, said once above the list rather than on every
  // card: only for kinds that actually appear on a day still to come.
  // Harvests are left out: their lock is the harvest pool, joined from the
  // Harvest page.
  const upcomingKinds = new Set(shifts.filter((s) => s.iso >= today && s.kind !== "HARVEST").map((s) => s.kind));
  const locks = [...eligibilityByKind.entries()].filter(([kind, e]) => upcomingKinds.has(kind) && !e.eligible).map(([kind, elig]) => ({ kind, elig }));
  // Nothing in the week is open to them (a trainee, or an induction to
  // finish): the banner says why and what to do, and the week folds away as
  // a preview rather than a column of locked days. A training session they
  // are going to keeps the week open: it is how a trainee unlocks shifts.
  const nothingOpen = upcomingKinds.size > 0 && [...upcomingKinds].every((k) => !eligibilityByKind.get(k)!.eligible) && !shifts.some((s) => s.confirmed.some((a) => a.volunteerId === me.id)) && !sessions.some((s) => s.iso >= today);
  // In the current week only: browsing back to an old week shows every day.
  // On a phone the days gone by fold away so the week opens on today; with
  // room for the whole week they stay in place, dimmed.
  const earlier = monday === thisWeek ? days.filter((iso) => iso < today) : [];

  // One day, laid out three ways by the width of <main>: stacked on a phone,
  // a row with the day on the left in the middle, a column of the week board
  // once all five fit side by side.
  const renderDay = (iso: string, idPrefix: string, className?: string) => {
    const dayShifts = shifts.filter((s) => s.iso === iso);
    const daySessions = sessions.filter((s) => s.iso === iso);
    const past = iso < today;
    const isToday = iso === today;
    const away = isAway(iso);
    const headingId = `${idPrefix}-${iso}`;
    // A shift is over once it has ended, even earlier today, as on its page.
    const over = (view: ShiftView) => shiftEnded(view.iso, view.shift.endTime, today, clock);
    // Same rule as the card's lock: never on a shift that is over, the
    // volunteer's own shift or a cancelled one.
    const isLocked = (view: ShiftView) =>
      !over(view) && view.shift.status !== "CANCELLED" && !view.confirmed.some((a) => a.volunteerId === me.id) && !eligibilityByKind.get(view.kind)!.eligible;
    const open = dayShifts.filter((v) => !isLocked(v));
    const locked = dayShifts.filter(isLocked);
    return (
      <section
        key={iso}
        aria-labelledby={headingId}
        className={cn(
          "@3xl/app:grid @3xl/app:grid-cols-[8.5rem_minmax(0,1fr)] @3xl/app:gap-6 @3xl/app:border-t @3xl/app:border-border @3xl/app:pt-5",
          "@6xl/app:flex @6xl/app:flex-col @6xl/app:gap-3 @6xl/app:rounded-3xl @6xl/app:border-t-0 @6xl/app:p-3",
          isToday ? "@6xl/app:bg-teal-tint-soft @6xl/app:ring-1 @6xl/app:ring-teal/25" : "@6xl/app:bg-muted/60",
          className,
        )}
      >
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 @3xl/app:mb-0 @3xl/app:flex-col @3xl/app:items-start @3xl/app:gap-1.5 @6xl/app:px-1.5 @6xl/app:pt-1">
          {/* Today sits beside the day's name so every column of the week
              board starts its cards at the same height. */}
          <span className="flex items-center gap-2">
            <h2 id={headingId} className={cn("text-lg @3xl/app:text-xl", isToday ? "text-teal" : past ? "text-muted-foreground" : "text-ink")}>
              {WEEKDAY_LONG[weekdayOf(iso)]}
            </h2>
            {isToday && <span className="rounded-full bg-teal px-2 py-0.5 text-xs font-bold text-white">Today</span>}
          </span>
          <span className={cn("text-sm text-muted-foreground tabular", past && "@3xl/app:opacity-80")}>{formatDayShort(iso)}</span>
          {away && <Chip tone="neutral" icon={CalendarOff} size="sm">You&apos;re away</Chip>}
        </div>
        {dayShifts.length === 0 && daySessions.length === 0 ? (
          <EmptyState title="No shifts scheduled" className="py-4 @6xl/app:border-transparent @6xl/app:bg-transparent" />
        ) : (
          <div className="flex flex-col gap-2.5 @4xl/app:gap-3">
            {daySessions.length > 0 && (
              <div className={cn("grid gap-2.5 @4xl/app:grid-cols-2 @4xl/app:gap-3 @6xl/app:grid-cols-1", past && "@3xl/app:opacity-75")}>
                {daySessions.map((v) => <SessionCard key={v.session.id} view={v} past={past} />)}
              </div>
            )}
            {open.length > 0 && (
              <div className={cn("grid gap-2.5 @4xl/app:grid-cols-2 @4xl/app:gap-3 @6xl/app:grid-cols-1", past && "@3xl/app:opacity-75")}>
                {open.map((view) => {
                  const e = eligibilityByKind.get(view.kind)!;
                  return <ShiftCard key={view.shift.id} view={view} meId={me.id} eligible={e.eligible} lock={lockFix(e, view.kind)} reason={e.reason} past={over(view)} />;
                })}
              </div>
            )}
            {locked.length > 0 && (
              // Shifts the volunteer cannot book fold away under the ones
              // they can, so a day of mostly locked shifts stays short.
              <details className="group/locked rounded-2xl border border-border bg-card/60">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3.5 text-sm font-semibold text-status-neutral [&::-webkit-details-marker]:hidden">
                  <Lock className="size-4 shrink-0" aria-hidden />
                  <span className="flex-1">
                    Locked<span className="@6xl/app:hidden"> for you</span> <span className="tabular">({locked.length})</span>
                  </span>
                  <ChevronDown className="size-4.5 shrink-0 transition-transform duration-300 ease-out-expo group-open/locked:rotate-180" aria-hidden />
                </summary>
                <div className="grid gap-2 px-2 pb-2 @4xl/app:grid-cols-2 @6xl/app:grid-cols-1">
                  {locked.map((view) => (
                    <LockedShiftCard key={view.shift.id} view={view} lock={lockFix(eligibilityByKind.get(view.kind)!, view.kind)} />
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </section>
    );
  };

  const weekNav = (
    <nav aria-label="Week" className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-card p-1.5 @3xl/app:min-w-[19rem]">
      <Link href={`/app/shifts?week=${addDays(monday, -7)}`} className="tap flex items-center justify-center rounded-xl text-ink hover:bg-muted" aria-label="Previous week">
        <ChevronLeft className="size-6" aria-hidden />
      </Link>
      <div className="text-center">
        <p className="font-bold text-ink tabular">
          {formatDayShort(days[0])} - {formatDayShort(days[4])}
        </p>
        <p className="font-display text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {monday === thisWeek ? "This week" : monday === addDays(thisWeek, 7) ? "Next week" : formatMonth(days[0])}
        </p>
      </div>
      <Link href={`/app/shifts?week=${addDays(monday, 7)}`} className="tap flex items-center justify-center rounded-xl text-ink hover:bg-muted" aria-label="Next week">
        <ChevronRight className="size-6" aria-hidden />
      </Link>
    </nav>
  );

  return (
    <AppPage className="gap-5">
      <AppPageHeader eyebrow="Monday to Friday" title="Shifts" aside={weekNav} />

      {locks.length > 0 && <LockBanner title={nothingOpen ? "None of these shifts are open to you yet" : "Some shifts are locked for you"} locks={locks} />}

      {nothingOpen ? (
        <details className="group rounded-2xl border border-border bg-card/60">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 font-semibold text-ink-soft [&::-webkit-details-marker]:hidden">
            Preview this week&apos;s shifts
            <ChevronDown className="size-5 transition-transform duration-300 ease-out-expo group-open:rotate-180" aria-hidden />
          </summary>
          <div className="flex flex-col gap-5 px-3 pb-4 pt-1 @6xl/app:grid @6xl/app:grid-cols-5 @6xl/app:items-start @6xl/app:gap-3">
            {days.map((iso) => renderDay(iso, "preview"))}
          </div>
        </details>
      ) : (
        <>
          {earlier.length > 0 && (
            <details className="group rounded-2xl border border-border bg-card/60 @3xl/app:hidden">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 font-semibold text-ink-soft [&::-webkit-details-marker]:hidden">
                Earlier this week ({earlier.length} {earlier.length === 1 ? "day" : "days"})
                <ChevronDown className="size-5 transition-transform duration-300 ease-out-expo group-open:rotate-180" aria-hidden />
              </summary>
              <div className="flex flex-col gap-5 px-3 pb-4 pt-1">{earlier.map((iso) => renderDay(iso, "earlier"))}</div>
            </details>
          )}

          <div className="flex flex-col gap-5 @6xl/app:grid @6xl/app:grid-cols-5 @6xl/app:items-start @6xl/app:gap-3">
            {days.map((iso) => renderDay(iso, "day", earlier.includes(iso) ? "hidden @3xl/app:grid @6xl/app:flex" : undefined))}
          </div>
        </>
      )}
    </AppPage>
  );
}
