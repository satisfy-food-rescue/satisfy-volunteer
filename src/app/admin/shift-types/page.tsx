import { BellRing, Clock, Smartphone, UserRound, Users } from "lucide-react";
import { requireAdmin } from "@/lib/session";
import { db } from "@/lib/db";
import { formatTimeRange, formatWeekdays } from "@/lib/dates";
import { SHIFT_KIND_LABEL, isAdHocKind, isRoadKind, needsStaff, staffTitle } from "@/lib/domain";
import { staffOptions } from "@/lib/staff";
import { StaffSlotsEditor } from "@/components/admin/shift-admin-controls";
import { PageHeader } from "@/components/shared/page-header";
import { ShiftKindIcon, kindTileClass } from "@/components/app/shift-card";
import { NewShiftType, RetireShiftTypeButton, ShiftTypeEditor } from "@/components/admin/shift-type-editor";
import { cn } from "@/lib/utils";

export const metadata = { title: "Shift types" };

function hoursLabel(h: number) {
  if (h === 0) return "Off";
  return h % 24 === 0 ? `${h / 24} ${h === 24 ? "day" : "days"} before` : `${h} hours before`;
}

export default async function ShiftTypesPage() {
  await requireAdmin();
  const [all, routes, staff] = await Promise.all([
    db.shiftTemplate.findMany({ include: { route: true, staffSlots: true }, orderBy: { order: "asc" } }),
    db.route.findMany({ orderBy: { order: "asc" }, select: { id: true, name: true } }),
    staffOptions(),
  ]);
  const templates = all.filter((t) => t.active);
  const retired = all.filter((t) => !t.active);
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <PageHeader eyebrow="Set-up" title="Shift types" description="Names, days, times, routes, crew sizes, who volunteers work with and the usual driver or supervisor on each day. Route names and stops are set under Routes. Last-minute thresholds are set per shift type, so route shifts can call for cover earlier than the warehouse. Add your own, such as a harvest for one group, to plan and message them separately." />
      <NewShiftType routes={routes} />
      <div className="flex flex-col gap-3">
        {templates.map((t) => {
          // Ad hoc shifts (harvests) are made one at a time and are never
          // cover gaps, so they have no weekdays and no last-minute push:
          // only the alert to the harvest coordinators when one is short.
          const adHoc = isAdHocKind(t.kind);
          // Every weekly shift can have usual staff; some are fine without.
          const optional = !needsStaff(t.kind, t.route?.isVolunteerDriven ?? false);
          return (
            <article key={t.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start gap-4">
                <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl", kindTileClass(t.kind))}>
                  <ShiftKindIcon kind={t.kind} className="size-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl text-ink">{t.name}</h2>
                  <p className="text-sm text-muted-foreground">{adHoc ? "One-off shifts, planned from Harvests. These times and crew sizes are the defaults for a new one." : <>{SHIFT_KIND_LABEL[t.kind]}{t.route ? ` · ${t.route.name} route` : ""} · {formatWeekdays(t.weekdays)}</>}</p>
                  <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
                    <div className="inline-flex items-center gap-1.5"><dt className="sr-only">Time</dt><Clock className="size-4 text-sky" aria-hidden /><dd className="tabular">{formatTimeRange(t.startTime, t.endTime)}</dd></div>
                    <div className="inline-flex items-center gap-1.5"><dt className="sr-only">Crew</dt><Users className="size-4 text-sky" aria-hidden /><dd className="tabular">{t.needed === t.capacity ? `${t.needed} needed` : `${t.needed} to ${t.capacity} volunteers`}</dd></div>
                    <div className="inline-flex items-center gap-1.5"><dt className="sr-only">Working with</dt><UserRound className="size-4 text-sky" aria-hidden /><dd>{t.workingWith ? `With ${t.workingWith}` : <span className="text-muted-foreground">Nobody set</span>}</dd></div>
                  </dl>
                </div>
                <dl className={cn("grid w-full gap-2 @xl/admin:w-auto", adHoc ? "grid-cols-1" : "grid-cols-2")}>
                  {!adHoc && (
                    <div className="rounded-xl bg-muted px-3 py-2">
                      <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Smartphone className="size-3.5" aria-hidden /> Push to last-minute</dt>
                      <dd className="font-display text-base font-bold text-ink tabular">{hoursLabel(t.lastMinuteHours)}</dd>
                    </div>
                  )}
                  <div className="rounded-xl bg-muted px-3 py-2">
                    <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><BellRing className="size-3.5" aria-hidden /> {adHoc ? "Alert if short" : "Alert coordinators"}</dt>
                    <dd className="font-display text-base font-bold text-ink tabular">{hoursLabel(t.escalateHours)}</dd>
                  </div>
                </dl>
              </div>
              {!adHoc && (
                <div className="mt-4 border-t border-border pt-4">
                  <StaffSlotsEditor
                    templateId={t.id}
                    templateName={t.name}
                    title={staffTitle(t.kind)}
                    weekdays={t.weekdays}
                    slots={Object.fromEntries(t.staffSlots.map((s) => [s.weekday, s.staffId]))}
                    options={staff}
                    hint={!optional ? undefined : t.route?.isVolunteerDriven && t.kind === "DRIVERS_ASSISTANT" ? `The ${t.route.name} route is set as driven by a volunteer, so a day with nobody picked is fine. Pick someone for the days an employee or coordinator drives.` : "Optional: for when an employee or coordinator works alongside the volunteers."}
                  />
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <ShiftTypeEditor routes={isRoadKind(t.kind) ? routes : undefined} shiftType={{ id: t.id, name: t.name, routeId: t.routeId, workingWith: t.workingWith ?? "", startTime: t.startTime, endTime: t.endTime, capacity: t.capacity, needed: t.needed, weekdays: t.weekdays, lastMinuteHours: t.lastMinuteHours, escalateHours: t.escalateHours }} adHoc={adHoc} />
                <RetireShiftTypeButton id={t.id} name={t.name} active />
              </div>
            </article>
          );
        })}
      </div>
      {retired.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="retired-h">
          <h2 id="retired-h" className="text-xl text-ink">Retired</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-dashed border-border bg-card/60">
            {retired.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{t.name}</span>
                  <span className="block text-sm text-muted-foreground">{SHIFT_KIND_LABEL[t.kind]} · {formatTimeRange(t.startTime, t.endTime)}</span>
                </span>
                <RetireShiftTypeButton id={t.id} name={t.name} active={false} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
