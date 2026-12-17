import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CalendarDays, CheckCircle2, ChevronLeft, GraduationCap, HandHeart, Mail, Phone, Power, Truck, UserRound, Warehouse, type LucideIcon } from "lucide-react";
import { APPLE } from "@/lib/apple";
import { GOOGLE } from "@/lib/oauth";
import { requireAdmin } from "@/lib/session";
import { shiftName } from "@/lib/roster";
import { db } from "@/lib/db";
import { addDays, dateToISO, formatDate, formatDay, formatDayRange, formatInstant, formatTimeRange, isoToDate, todayISO } from "@/lib/dates";
import { ROLE_SHORT, fullAddress, fullName, staffTitle, volunteerRolesOf } from "@/lib/domain";
import { inductionFor } from "@/lib/induction-data";
import { getSettings } from "@/lib/settings";
import { MojCheckRow } from "@/components/admin/moj-check-row";
import { moduleStatuses, trainingSummary } from "@/lib/training";
import { firstAidRecord } from "@/lib/first-aid";
import { usualDays } from "@/lib/staff";
import { AvatarBadge } from "@/components/shared/avatar-badge";
import { Chip, TrainingChip } from "@/components/shared/status-chip";
import { FirstAidMark } from "@/components/shared/first-aid-mark";
import { EmployeeVolunteering } from "@/components/admin/employee-volunteering";
import { ContactLogForm, FirstAidEditor, NotesEditor, ProfileEditor } from "@/components/admin/volunteer-admin-controls";
import { DeletePersonButton } from "@/components/admin/delete-controls";
import { EmployeeAccountControls } from "@/components/admin/employee-controls";
import { TrainingRecord } from "@/components/admin/training-record";
import { ContactTimeline } from "@/components/admin/contact-timeline";
import { Disclosure } from "@/components/admin/disclosure";
import { RecordAbsenceForm } from "@/components/admin/record-absence-form";
import { AbsenceReasonChip } from "@/components/admin/absence-reason-chip";

export const metadata = { title: "Employee" };

/** How far ahead the profile lists their shifts and sessions. */
const AHEAD_DAYS = 28;

export default async function EmployeeProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ history?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const { history: historyParam } = await searchParams;
  const today = todayISO();
  const now = new Date();
  const [e, modules] = await Promise.all([
    db.volunteer.findUnique({
      where: { id },
      include: {
        trainingRecords: { include: { session: true }, orderBy: { completedAt: "desc" } },
        staffSlots: { include: { template: true }, orderBy: [{ weekday: "asc" }] },
        staffShifts: { where: { date: { gte: isoToDate(today), lte: isoToDate(addDays(today, AHEAD_DAYS)) }, status: { not: "CANCELLED" } }, include: { template: true }, orderBy: [{ date: "asc" }, { startTime: "asc" }] },
        trainedSessions: { where: { startsAt: { gte: now } }, include: { module: true }, orderBy: { startsAt: "asc" } },
        absences: { orderBy: { startDate: "desc" } },
        emails: { select: { id: true, channel: true, kind: true, subject: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" } },
        passkeys: { select: { id: true } },
        oauthAccounts: { select: { provider: true } },
        contactLogs: { include: { author: { select: { id: true, firstName: true } } }, orderBy: { createdAt: "desc" } },
        mojChecks: { include: { recordedBy: { select: { firstName: true } } }, orderBy: [{ checkedOn: "desc" }, { createdAt: "desc" }] },
      },
    }),
    db.trainingModule.findMany({ orderBy: { order: "asc" } }),
  ]);
  if (!e) notFound();
  if (e.role !== "STAFF") redirect(`/admin/volunteers/${e.id}`);
  const [induction, settings] = await Promise.all([inductionFor(e, today), getSettings()]);
  const statuses = moduleStatuses(e, modules, e.trainingRecords, today);
  const summary = trainingSummary(statuses);
  const firstAid = firstAidRecord(e, today);
  const agreements = induction.agreements.filter((a) => a.required);
  const volunteerRoles = volunteerRolesOf(e);
  const active = e.status === "ACTIVE";
  const duties = [
    ...e.staffShifts.map((s) => ({ key: s.id, iso: dateToISO(s.date), time: s.startTime, href: `/admin/roster/${s.id}`, name: shiftName(s), what: staffTitle(s.template.kind), hours: formatTimeRange(s.startTime, s.endTime), draft: s.status === "DRAFT" })),
    ...e.trainedSessions.map((s) => ({ key: s.id, iso: todayISO(s.startsAt), time: formatInstant(s.startsAt), href: `/admin/training/sessions/${s.id}`, name: s.module.name, what: "trainer", hours: s.location, draft: false })),
  ].sort((a, b) => a.iso.localeCompare(b.iso) || a.time.localeCompare(b.time));
  const signInMethods = [
    e.passwordHash && "Password",
    e.oauthAccounts.some((a) => a.provider === GOOGLE) && "Google",
    e.oauthAccounts.some((a) => a.provider === APPLE) && "Apple",
    e.passkeys.length > 0 && `${e.passkeys.length} ${e.passkeys.length === 1 ? "passkey" : "passkeys"}`,
  ].filter((m): m is string => Boolean(m));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <Link href="/admin/employees" className="-ml-1 inline-flex min-h-11 items-center gap-1 self-start pr-2 text-sm font-semibold text-muted-foreground hover:text-ink"><ChevronLeft className="size-5" aria-hidden /> Employees</Link>

      <header className="flex flex-wrap items-start gap-5 rounded-2xl border border-border bg-card p-5">
        <AvatarBadge person={e} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl text-ink @4xl/admin:text-4xl">{fullName(e)}</h1>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
            {e.phone && <span className="inline-flex items-center gap-1 tabular"><Phone className="size-4 text-sky" aria-hidden />{e.phone}</span>}
            <span className="inline-flex items-center gap-1"><Mail className="size-4 text-sky" aria-hidden />{e.email}</span>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Chip tone="info" size="sm">Employee</Chip>
            {volunteerRoles.length > 0 && <Chip tone="info" size="sm" icon={HandHeart}>Also volunteers: {volunteerRoles.map((r) => ROLE_SHORT[r]).join(", ")}</Chip>}
            {!active && <Chip tone="muted" size="sm" icon={Power}>Inactive</Chip>}
            {summary.required > 0 && <TrainingChip status={summary.worst} size="sm" />}
            {firstAid.current && <Chip tone="good" size="sm"><FirstAidMark decorative className="size-3.5" /> First aider</Chip>}
            <span className="text-xs text-muted-foreground">Added {formatDate(dateToISO(e.joinedAt))}</span>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 @4xl/admin:grid-cols-5">
        <div className="flex flex-col gap-6 @4xl/admin:col-span-3">
          <section className="flex flex-col gap-3" aria-labelledby="up-h">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="up-h" className="text-2xl text-ink">Coming up</h2>
              <span className="text-sm text-muted-foreground">Next four weeks</span>
            </div>
            {duties.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">Not on any shifts or training sessions yet.</p>
            ) : (
              <div className="flex flex-col gap-2">
                <DutyList duties={duties.slice(0, DUTIES_SHOWN)} />
                {duties.length > DUTIES_SHOWN && (
                  <Disclosure label={`${duties.length - DUTIES_SHOWN} more in the next four weeks`} size="sm">
                    <div className="mt-2"><DutyList duties={duties.slice(DUTIES_SHOWN)} /></div>
                  </Disclosure>
                )}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="tr-h">
            <h2 id="tr-h" className="text-2xl text-ink">Training record</h2>
            <TrainingRecord person={{ id: e.id, firstName: e.firstName }} statuses={statuses} today={today} />
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="moj-h">
            <h2 id="moj-h" className="text-2xl text-ink">Ministry of Justice check</h2>
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <MojCheckRow person={e} checks={e.mojChecks} moj={induction.moj} mojCheckRoles={settings.mojCheckRoles} today={today} titled={false} />
            </div>
          </section>

          {agreements.length > 0 && (
            <section className="flex flex-col gap-3" aria-labelledby="ag-h">
              <h2 id="ag-h" className="text-2xl text-ink">Agreements and policies</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {agreements.map((a) => (
                  <li key={a.document.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-ink">{a.document.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {a.signedAt ? `${a.document.acceptance === "READ" ? "Read and understood" : "Signed"} ${formatDate(todayISO(a.signedAt))}` : a.document.acceptance === "READ" ? "Not read yet" : "Not signed yet"}
                        {a.status === "UPDATED" && ` · version ${a.document.version} to ${a.document.acceptance === "READ" ? "read" : "sign"}${a.dueISO ? ` by ${formatDate(a.dueISO)}` : ""}`}
                      </p>
                    </div>
                    {a.status === "SIGNED" ? <Chip tone="good" size="sm" icon={CheckCircle2}>{a.document.acceptance === "READ" ? "Read" : "Signed"}</Chip> : <Chip tone={a.status === "UPDATED" ? "warn" : "info"} size="sm">{a.status === "UPDATED" ? "New version" : a.document.acceptance === "READ" ? "To read" : "To sign"}</Chip>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="flex flex-col gap-3" aria-labelledby="comm-h">
            <h2 id="comm-h" className="text-2xl text-ink">Communication history</h2>
            <ContactLogForm volunteerId={e.id} firstName={e.firstName} />
            <ContactTimeline
              emails={e.emails}
              logs={e.contactLogs.map((l) => ({ ...l, authorIsVolunteer: l.author?.id === e.id }))}
              absences={e.absences}
              limit={historyParam === "all" ? null : 8}
              showAllHref={`/admin/employees/${e.id}?history=all#comm-h`}
            />
          </section>
        </div>

        <div className="flex flex-col gap-6 @4xl/admin:col-span-2">
          <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="contact-h">
            <h2 id="contact-h" className="text-xl text-ink">Contact</h2>
            <div className="mt-3">
              <ProfileEditor
                staff
                volunteerId={e.id}
                initial={{ phone: e.phone ?? "", streetAddress: e.streetAddress ?? "", suburb: e.suburb ?? "", postcode: e.postcode ?? "", emergencyName: e.emergencyName ?? "", emergencyPhone: e.emergencyPhone ?? "", availabilityNote: e.availabilityNote ?? "", lastMinuteOk: e.lastMinuteOk, photoConsent: e.photoConsent, videoConsent: e.videoConsent }}
              >
                <dl className="grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-2 text-sm">
                  <dt className="font-semibold text-muted-foreground">Mobile</dt><dd className="text-ink tabular">{e.phone ?? <span className="text-muted-foreground">Not provided</span>}</dd>
                  <dt className="font-semibold text-muted-foreground">Address</dt><dd className="text-ink">{fullAddress(e) ?? <span className="text-muted-foreground">Not provided</span>}</dd>
                  <dt className="font-semibold text-muted-foreground">Emergency</dt>
                  <dd className="text-ink">{e.emergencyName ?? <span className="text-status-warn">Not provided</span>}{e.emergencyPhone && <span className="block text-ink-soft tabular">{e.emergencyPhone}</span>}</dd>
                </dl>
              </ProfileEditor>
            </div>
          </section>

          <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4" aria-labelledby="usual-h">
            <h2 id="usual-h" className="inline-flex items-center gap-2 text-xl text-ink"><CalendarDays className="size-5 text-sky" aria-hidden /> Usual days</h2>
            {e.staffSlots.length === 0 ? (
              <p className="text-sm text-muted-foreground">Not the usual driver or supervisor on any day.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {usualDays(e.staffSlots).map((u) => (
                  <li key={u.templateId} className="leading-snug">
                    <span className="block font-semibold text-ink">{u.name}</span>
                    <span className="text-ink-soft">{u.detail}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/admin/shift-types" className="self-start text-sm font-semibold text-teal hover:underline">Change on Shift types</Link>
          </section>

          <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4" aria-labelledby="vol-h">
            <h2 id="vol-h" className="inline-flex items-center gap-2 text-xl text-ink"><HandHeart className="size-5 text-sky" aria-hidden /> Volunteering</h2>
            <p className="text-sm text-ink-soft">
              {volunteerRoles.length > 0
                ? `${e.firstName} volunteers too, beside their job: they get the callouts for these roles and sign up in the app like any volunteer, once the induction and training for them are done.`
                : `Employees can volunteer too, such as in the harvest pool. Pick a role and ${e.firstName} gets its callouts and can sign up in the app. They can also join the harvest pool themselves.`}
            </p>
            <EmployeeVolunteering employeeId={e.id} firstName={e.firstName} roles={volunteerRoles} />
          </section>

          <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4" aria-labelledby="fa-h">
            <div className="flex items-center justify-between gap-2">
              <h2 id="fa-h" className="inline-flex items-center gap-2 text-xl text-ink">First aid {firstAid.current && <FirstAidMark className="size-5" />}</h2>
              {firstAid.current ? <Chip tone="good" size="sm" icon={CheckCircle2}>Current</Chip> : firstAid.expiresISO ? <Chip tone="warn" size="sm">Expired</Chip> : null}
            </div>
            <p className="text-sm text-ink-soft">
              {firstAid.onISO || firstAid.expiresISO
                ? [firstAid.onISO && `Gained ${formatDate(firstAid.onISO)}`, firstAid.expiresISO ? `${firstAid.current ? "expires" : "ran out"} ${formatDate(firstAid.expiresISO)}` : "no expiry recorded"].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase())
                : "No certificate recorded."}
            </p>
            <FirstAidEditor volunteerId={e.id} firstName={e.firstName} onISO={firstAid.onISO} expiresISO={firstAid.expiresISO} today={today} />
          </section>

          <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="notes-h">
            <h2 id="notes-h" className="text-xl text-ink">Coordinator notes</h2>
            <div className="mt-2"><NotesEditor volunteerId={e.id} initial={e.notes ?? ""} /></div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="abs-h">
            <h2 id="abs-h" className="text-xl text-ink">Absences</h2>
            <p className="mt-1 text-xs text-muted-foreground">Recording one takes {e.firstName} off the shifts and sessions in those days, so you can pick someone else.</p>
            {e.absences.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">None recorded.</p> : (
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {e.absences.slice(0, 6).map((a) => <li key={a.id} className="flex items-center justify-between gap-2"><span className="tabular">{formatDayRange(dateToISO(a.startDate), dateToISO(a.endDate))}</span><AbsenceReasonChip reason={a.reason} /></li>)}
              </ul>
            )}
            {active && (
              <Disclosure label={`Record an absence for ${e.firstName}`} className="mt-3">
                <div className="mt-3"><RecordAbsenceForm today={today} defaultVolunteerId={e.id} volunteers={[{ id: e.id, name: fullName(e) }]} /></div>
              </Disclosure>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4" aria-labelledby="acct-h">
            <h2 id="acct-h" className="text-xl text-ink">Account</h2>
            <dl className="grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-2 text-sm">
              <dt className="font-semibold text-muted-foreground">Status</dt>
              <dd className="text-ink">{active ? "Active" : "Inactive: cannot sign in"}</dd>
              <dt className="font-semibold text-muted-foreground">Last sign-in</dt>
              <dd className="text-ink">{e.lastSignInAt ? formatInstant(e.lastSignInAt) : <span className="text-muted-foreground">Not yet</span>}</dd>
              <dt className="font-semibold text-muted-foreground">Signs in with</dt>
              <dd className="text-ink">{signInMethods.length ? signInMethods.join(", ") : <span className="text-muted-foreground">Nothing set up yet</span>}</dd>
            </dl>
            <EmployeeAccountControls
              employee={{ id: e.id, firstName: e.firstName, active, hasSignedIn: Boolean(e.lastSignInAt || e.passwordHash) }}
              duties={duties.length}
              usualDays={e.staffSlots.length}
            />
            <DeletePersonButton person={{ id: e.id, firstName: e.firstName, name: fullName(e), active }} listHref="/admin/employees" />
          </section>
        </div>
      </div>
    </div>
  );
}

const DUTY_ICON: Record<string, LucideIcon> = { driver: Truck, supervisor: Warehouse, trainer: GraduationCap };

/** A working week's worth; the rest of the four weeks folds away. */
const DUTIES_SHOWN = 5;

type Duty = { key: string; iso: string; href: string; name: string; what: string; hours: string; draft: boolean };

function DutyList({ duties }: { duties: Duty[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
      {duties.map((d) => (
        <li key={d.key} className="relative flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted/40">
          <span className="w-24 shrink-0 text-muted-foreground tabular">{formatDay(d.iso)}</span>
          <span className="min-w-0 flex-1">
            <Link href={d.href} className="block truncate font-semibold text-ink after:absolute after:inset-0 hover:underline">{d.name}</Link>
            <span className="block truncate text-xs text-muted-foreground tabular">{d.hours}</span>
          </span>
          {d.draft && <Chip tone="muted" size="sm">Draft</Chip>}
          <Chip tone={d.what === "trainer" ? "info" : "neutral"} size="sm" icon={DUTY_ICON[d.what] ?? UserRound}>{d.what.charAt(0).toUpperCase() + d.what.slice(1)}</Chip>
        </li>
      ))}
    </ul>
  );
}
