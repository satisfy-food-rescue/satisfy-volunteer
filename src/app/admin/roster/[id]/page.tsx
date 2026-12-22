import Link from "next/link";
import { notFound } from "next/navigation";
import { Ban, ChevronLeft, ChevronRight, ClipboardList, Clock, ExternalLink, HandHelping, HardHat, Mail, MapPin, Megaphone, MessageSquareText, Navigation, Pencil, PencilLine, Smartphone, Store, UserRound, UserX, Users, CheckCircle2, XCircle } from "lucide-react";
import { moduleParagraphs } from "@satisfy/core/training";
import { documentSiteLabel } from "@satisfy/core/documents";
import { requireAdmin } from "@/lib/session";
import { db } from "@/lib/db";
import { ACTIVE_POOL } from "@/lib/pool";
import { formatDay, formatDayLong, formatInstant, formatTimeRange, relativeDay, todayISO, dateToISO, formatDayRange } from "@/lib/dates";
import { availableForShift, shiftById } from "@/lib/roster";
import { ABSENCE_REASON_LABEL, ROLE_LABEL, SITE_FORM_STATUS_LABEL, fullName, isAdHocKind, needsStaff, staffTitle } from "@/lib/domain";
import { isFirstAider } from "@/lib/first-aid";
import { notStarted } from "@/lib/regulars";
import { staffOptions } from "@/lib/staff";
import { siteFormSummary } from "@/lib/site-forms";
import { FirstAidMark } from "@/components/shared/first-aid-mark";
import { Button } from "@/components/ui/button";
import { AvatarBadge } from "@/components/shared/avatar-badge";
import { Chip } from "@/components/shared/status-chip";
import { ShiftKindIcon, kindTileClass } from "@/components/app/shift-card";
import { AddVolunteerPanel, AttendanceControls, CancelShiftButton, DeleteDraftButton, HarvestLeadPicker, PublishShiftButton, ShiftStaffPicker, SourceChip } from "@/components/admin/shift-admin-controls";
import { SignTimes } from "@/components/shared/sign-times";
import { leadCandidates } from "@/lib/harvest-admin";
import { readInductionImages } from "@/lib/site-image-lists";
import { SiteImageGallery } from "@/components/shared/site-image";
import { hasSiteInduction, siteInductionStatus } from "@/lib/site-induction";
import { cn } from "@/lib/utils";

export const metadata = { title: "Shift" };

export default async function AdminShiftPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const view = await shiftById(id, { drafts: true });
  if (!view) notFound();
  const today = todayISO();
  const isPast = view.iso < today;
  const cancelled = view.shift.status === "CANCELLED";
  const draft = view.isDraft;
  const adHoc = isAdHocKind(view.kind);
  const harvest = view.kind === "HARVEST";
  const back = harvest ? { href: "/admin/harvests", label: "Harvests" } : { href: "/admin/roster", label: "Roster" };
  const staffed = !harvest && needsStaff(view.kind, view.shift.template.route?.isVolunteerDriven ?? false);
  const staffChangeable = !harvest && !cancelled && notStarted(view.shift);
  const [candidates, donors, pushes, cancelNotices, callouts, roleHolders, leads, staff, siteForm] = await Promise.all([
    view.shift.status === "SCHEDULED" && !isPast ? availableForShift(view) : Promise.resolve([]),
    view.shift.template.routeId ? db.donor.findMany({ where: { routeId: view.shift.template.routeId } }) : Promise.resolve([]),
    db.email.findMany({ where: { ref: { startsWith: `last-minute:${id}:` } }, include: { volunteer: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: "asc" } }),
    cancelled
      ? db.email.findMany({ where: { ref: { startsWith: `shift-cancelled:${id}:` }, channel: "EMAIL" }, include: { volunteer: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: "asc" } })
      : Promise.resolve([]),
    db.email.findMany({ where: { ref: { startsWith: `callout:${id}:` }, channel: "EMAIL" }, select: { createdAt: true }, orderBy: { createdAt: "asc" } }),
    draft ? db.volunteer.findMany({ where: { ...ACTIVE_POOL, roles: { has: view.kind } }, select: { roles: true } }) : Promise.resolve([]),
    harvest && !cancelled && !isPast ? leadCandidates() : Promise.resolve([]),
    staffChangeable ? staffOptions({ iso: view.iso, shiftId: view.shift.id }) : Promise.resolve([]),
    harvest ? siteFormSummary(view.shift.id) : Promise.resolve(null),
  ]);
  const induction = hasSiteInduction(view.shift);
  const inductionImages = readInductionImages(view.shift.siteInductionImages);
  const inductionParagraphs = moduleParagraphs(view.shift.siteInduction);
  const crewToAccept = view.confirmed.filter((a) => a.status === "CONFIRMED");
  const accepted = crewToAccept.filter((a) => siteInductionStatus(view.shift, a.volunteerId)?.current).length;
  const holders = roleHolders.length;
  const pushedTo = pushes.flatMap((p) => (p.volunteer ? [fullName(p.volunteer)] : []));
  const toldOfCancellation = cancelNotices.flatMap((e) => (e.volunteer ? [fullName(e.volunteer)] : []));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <Link href={back.href} className="-ml-1 inline-flex min-h-11 items-center gap-1 self-start pr-2 text-sm font-semibold text-muted-foreground hover:text-ink">
        <ChevronLeft className="size-5" aria-hidden /> {back.label}
      </Link>

      {draft && (
        <p className="flex items-start gap-2 rounded-2xl border border-dashed border-teal/60 bg-teal-tint-soft px-4 py-3 text-ink">
          <PencilLine className="mt-0.5 size-5 shrink-0 text-teal" aria-hidden />
          <span><span className="font-bold">Draft.</span> Only coordinators can see this shift. Publish it to open it for bookings{harvest ? " and send the callout to the harvest pool" : ""}.</span>
        </p>
      )}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <span className={cn("flex size-14 shrink-0 items-center justify-center rounded-2xl", kindTileClass(view.kind))}>
            <ShiftKindIcon kind={view.kind} className="size-7" />
          </span>
          <div>
            <p className="eyebrow">{relativeDay(view.iso, today)}</p>
            <h1 className="mt-1 text-3xl text-ink @4xl/admin:text-4xl">{view.name}</h1>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-ink-soft">
              <span className="inline-flex items-center gap-1.5"><Clock className="size-4 text-sky" aria-hidden />{formatDayLong(view.iso)}, <span className="tabular">{formatTimeRange(view.shift.startTime, view.shift.endTime)}</span></span>
              <span className="inline-flex items-center gap-1.5"><MapPin className="size-4 text-sky" aria-hidden />{view.location}</span>
              {view.shift.mapUrl && (
                <a href={view.shift.mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-teal hover:underline">
                  <Navigation className="size-4" aria-hidden />Map<span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
              {harvest && view.shift.lead ? (
                <span className="inline-flex items-center gap-1.5"><UserRound className="size-4 text-sky" aria-hidden />Led by {fullName(view.shift.lead)}</span>
              ) : (
                view.workingWith && <span className="inline-flex items-center gap-1.5"><UserRound className="size-4 text-sky" aria-hidden />With {view.workingWith}</span>
              )}
              {donors.length > 0 && <span className="inline-flex items-center gap-1.5"><Store className="size-4 text-sky" aria-hidden />{donors.map((d) => d.name).join(", ")}</span>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {cancelled ? (
            <Chip tone="neutral" icon={Ban}>Cancelled</Chip>
          ) : draft ? (
            <Chip tone="info" icon={PencilLine}>Draft</Chip>
          ) : view.isGap ? (
            <Chip tone="warn" icon={HandHelping}>Needs {view.shortBy} more</Chip>
          ) : adHoc && view.shortBy > 0 ? (
            <Chip tone="warn" icon={Users}>{view.shortBy} to fill</Chip>
          ) : (
            <Chip tone="good" icon={CheckCircle2}>{adHoc ? "Filled" : "Covered"}</Chip>
          )}
          {draft && !isPast && <PublishShiftButton shiftId={view.shift.id} label={`${view.name} on ${formatDay(view.iso)}`} holders={holders} roleLabel={ROLE_LABEL[view.kind]} harvest={harvest} />}
          {!isPast && !cancelled && (
            <Button variant="outline" size="sm" className="h-10" render={<Link href={`/admin/roster/${view.shift.id}/edit`} />}>
              <Pencil className="size-4" /> Edit shift
            </Button>
          )}
          {!draft && !cancelled && view.confirmedCount > 0 && (
            <Button variant="outline" size="sm" className="h-10" render={<Link href={`/admin/announcements?shift=${view.shift.id}`} />}>
              <Megaphone className="size-4" /> Message crew
            </Button>
          )}
          {draft && <DeleteDraftButton shiftId={view.shift.id} back={back.href} />}
          {!isPast && view.shift.status === "SCHEDULED" && (
            <CancelShiftButton shiftId={view.shift.id} label={`${view.name} on ${formatDay(view.iso)}`} booked={view.shift.assignments.filter((a) => a.status === "CONFIRMED").length} />
          )}
        </div>
      </header>

      {!harvest && (staffed || staffChangeable || view.shift.staff) && (
        <section aria-labelledby="staff-h" className="grid gap-4 rounded-2xl border border-border bg-card p-4 @4xl/admin:grid-cols-2">
          <h2 id="staff-h" className="sr-only">Staff</h2>
          {staffChangeable && staff.length > 0 ? (
            <ShiftStaffPicker shiftId={view.shift.id} staffId={view.shift.staffId} title={staffTitle(view.kind)} options={staff} />
          ) : (
            <div>
              <p className="text-sm font-semibold text-ink">{staffTitle(view.kind).replace(/^./, (c) => c.toUpperCase())}</p>
              <p className="mt-1 text-ink-soft">{view.shift.staff ? fullName(view.shift.staff) : staffChangeable ? <>Nobody to pick yet. <Link href="/admin/employees" className="font-semibold text-teal hover:underline">Add employees</Link></> : "Nobody was picked."}</p>
            </div>
          )}
          {view.staffMissing && (
            <p className="flex items-start gap-2 self-center rounded-xl bg-orange-tint px-3 py-2 text-sm font-semibold text-orange-text">
              <UserX className="mt-0.5 size-4 shrink-0" aria-hidden />
              No {staffTitle(view.kind)} picked for this day yet. Volunteers on it see &ldquo;Working with {view.workingWith}&rdquo; until one is.
            </p>
          )}
        </section>
      )}

      {harvest && (
        <section aria-labelledby="onsite-h" className="grid gap-4 rounded-2xl border border-border bg-card p-4 @4xl/admin:grid-cols-2">
          <h2 id="onsite-h" className="sr-only">On site</h2>
          {leads.length > 0 ? (
            <HarvestLeadPicker shiftId={view.shift.id} leadId={view.shift.leadId} options={leads.map((l) => ({ id: l.id, name: fullName(l), coordinator: l.role === "ADMIN" }))} />
          ) : (
            <div>
              <p className="text-sm font-semibold text-ink">Harvest lead</p>
              <p className="mt-1 text-ink-soft">{view.shift.lead ? fullName(view.shift.lead) : "Nobody was picked."}</p>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink"><HardHat className="size-4 text-teal" aria-hidden /> Site induction</p>
            {induction ? (
              <>
                {(inductionParagraphs.length > 0 || inductionImages.length > 0) && (
                  <details className="group text-ink">
                    <summary className="cursor-pointer text-sm font-semibold text-teal hover:underline">Read what volunteers see</summary>
                    <div className="mt-2 flex flex-col gap-2">
                      {inductionParagraphs.map((p, i) => <p key={i} className="whitespace-pre-line text-sm leading-relaxed">{p}</p>)}
                      <SiteImageGallery images={inductionImages} />
                    </div>
                  </details>
                )}
                {view.shift.siteInductionUrl && (
                  <a href={view.shift.siteInductionUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 self-start text-sm font-semibold text-teal hover:underline">
                    {documentSiteLabel(view.shift.siteInductionUrl)} <ExternalLink className="size-3.5" aria-hidden /><span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
                {crewToAccept.length > 0 && (
                  <p className="text-sm text-muted-foreground tabular">Accepted by {accepted} of the {crewToAccept.length} signed up.</p>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">None. {!isPast && !cancelled && <Link href={`/admin/roster/${view.shift.id}/edit`} className="font-semibold text-teal hover:underline">Add one</Link>}</p>
            )}
          </div>
          {siteForm && (
            <Link href={`/admin/roster/${view.shift.id}/site-form`} className="group flex items-center gap-3 rounded-xl border border-border px-4 py-3 hover:border-teal/60 @4xl/admin:col-span-2">
              <ClipboardList className="size-5 shrink-0 text-teal" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">Site scope and induction form</span>
                <span className="block text-sm text-muted-foreground tabular">
                  {siteForm.status ? `${SITE_FORM_STATUS_LABEL[siteForm.status]} · ${siteForm.done} of ${siteForm.total} answered` : "Not started. Fill it in on the site visit, here or in the app."}
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground group-hover:text-ink" aria-hidden />
            </Link>
          )}
        </section>
      )}

      {(view.shift.notes || callouts.length > 0) && (
        <div className="flex flex-col gap-3">
          {view.shift.notes && (
            <section aria-labelledby="notes-h" className="rounded-2xl border border-border bg-card p-4">
              <h2 id="notes-h" className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
                <MessageSquareText className="size-4" aria-hidden /> Details for volunteers
              </h2>
              <p className="mt-2 whitespace-pre-line text-ink">{view.shift.notes}</p>
            </section>
          )}
          {callouts.length > 0 && (
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Megaphone className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>Callout emailed and sent as a push notification to {callouts.length} {callouts.length === 1 ? "volunteer" : "volunteers"}, {formatInstant(callouts[0].createdAt)}.</span>
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 @4xl/admin:grid-cols-5">
        <section className="flex flex-col gap-3 @4xl/admin:col-span-3" aria-labelledby="assigned-h">
          <div className="flex items-baseline justify-between">
            <h2 id="assigned-h" className="text-2xl text-ink">Assigned</h2>
            <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground tabular"><Users className="size-4" aria-hidden />{view.confirmedCount} of {view.shift.capacity} · minimum {view.shift.needed}</span>
          </div>
          {view.confirmed.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">Nobody rostered yet.</p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {view.confirmed.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <AvatarBadge person={a.volunteer} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Link href={`/admin/volunteers/${a.volunteerId}`} className="truncate text-sm font-bold text-ink hover:underline">{fullName(a.volunteer)}</Link>
                      {isFirstAider(a.volunteer, today) && <FirstAidMark />}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <SourceChip source={a.source} />
                      <SignTimes signedInAt={a.signedInAt} signedOutAt={a.signedOutAt} />
                      {a.volunteer.phone && <span className="tabular">{a.volunteer.phone}</span>}
                      {induction && a.status === "CONFIRMED" && <InductionChip status={siteInductionStatus(view.shift, a.volunteerId)} />}
                    </span>
                  </span>
                  {a.status === "ATTENDED" && <Chip tone="good" icon={CheckCircle2} size="sm">Attended</Chip>}
                  {a.status === "NO_SHOW" && <Chip tone="bad" icon={XCircle} size="sm">No-show</Chip>}
                  {view.shift.status === "SCHEDULED" && <AttendanceControls assignmentId={a.id} status={a.status} isPast={isPast || view.iso === today} />}
                </li>
              ))}
            </ul>
          )}

          {view.released.length > 0 && (
            <div className="rounded-2xl border border-orange/50 bg-orange-tint/50 p-4">
              <p className="text-sm font-bold text-orange-text">Released from this shift</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {view.released.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 text-sm text-ink">
                    <AvatarBadge person={r.volunteer} size="sm" className="size-7 text-[0.6875rem]" />
                    <span className="font-semibold">{fullName(r.volunteer)}</span>
                    <span className="text-muted-foreground">
                      away {r.absence ? `(${ABSENCE_REASON_LABEL[r.absence.reason].toLowerCase()}, ${formatDayRange(dateToISO(r.absence.startDate), dateToISO(r.absence.endDate))})` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <aside className="flex flex-col gap-3 @4xl/admin:col-span-2" aria-labelledby="add-h">
          <h2 id="add-h" className="text-2xl text-ink">{cancelled ? "Cancellation" : view.isGap ? "Find cover" : "Add a volunteer"}</h2>
          {draft && (
            <p className="rounded-2xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">Publish the shift first, then add volunteers or let them sign up.</p>
          )}
          {pushedTo.length > 0 && !cancelled && (
            <p className="flex items-start gap-2 rounded-xl bg-orange-tint/60 px-3 py-2.5 text-sm text-ink">
              <Smartphone className="mt-0.5 size-4 shrink-0 text-orange-text" aria-hidden />
              <span>Last-minute notification sent {formatInstant(pushes[0].createdAt)} to {pushedTo.join(", ")}.</span>
            </p>
          )}
          {cancelled && toldOfCancellation.length > 0 ? (
            <p className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2.5 text-sm text-ink">
              <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span>Emailed (and pushed to anyone using the app) {formatInstant(cancelNotices[0].createdAt)}: {toldOfCancellation.join(", ")}.</span>
            </p>
          ) : draft ? null : isPast || cancelled ? (
            <p className="rounded-2xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">This shift is {cancelled ? "cancelled" : "in the past"}.</p>
          ) : (
            <>
              <AddVolunteerPanel
                shiftId={view.shift.id}
                isGap={view.isGap}
                candidates={candidates.map((c) => ({ id: c.volunteer.id, firstName: c.volunteer.firstName, lastName: c.volunteer.lastName, phone: c.volunteer.phone, lastMinuteOk: c.volunteer.lastMinuteOk, coversBefore: c.coversBefore, roles: c.volunteer.roles }))}
              />
              <p className="text-xs text-muted-foreground">Only volunteers who hold the role, have current training, are not away and are not on another shift that day are listed.</p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function InductionChip({ status }: { status: ReturnType<typeof siteInductionStatus> }) {
  if (status?.current) return <Chip tone="good" icon={HardHat} size="sm">Induction accepted</Chip>;
  return <Chip tone="warn" icon={HardHat} size="sm">{status?.acceptedAt ? "Induction changed since" : "Induction not accepted"}</Chip>;
}
