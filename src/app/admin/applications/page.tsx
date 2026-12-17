import Link from "next/link";
import { CalendarCheck, Clock, Download, History, LifeBuoy, Link2, Mail, MapPin, Phone, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/lib/session";
import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { formatInstant } from "@/lib/dates";
import { INITIAL_VISIT_CODE, ROLE_SHORT, applicationSourceLabel, fullAddress, isRegularRole, type VolunteerRole } from "@/lib/domain";
import { canApproveFor, startingRoles } from "@/lib/applications";
import { PageHeader } from "@/components/shared/page-header";
import { AvatarBadge } from "@/components/shared/avatar-badge";
import { Chip } from "@/components/shared/status-chip";
import { ApplicationReview } from "@/components/admin/application-review";
import { DeleteApplicationButton } from "@/components/admin/delete-controls";
import type { Application, Volunteer } from "@/generated/prisma/client";

export const metadata = { title: "Applications" };

export default async function ApplicationsPage() {
  await requireAdmin();
  const [apps, induction] = await Promise.all([
    db.application.findMany({ orderBy: [{ submittedAt: "desc" }] }),
    db.trainingSession.findFirst({ where: { startsAt: { gte: new Date() }, module: { code: INITIAL_VISIT_CODE } }, orderBy: { startsAt: "asc" } }),
  ]);
  const pending = apps.filter((a) => a.status === "PENDING");
  // Oldest first: the first to sign up is the first offered a place.
  const waitlisted = apps.filter((a) => a.status === "WAITLISTED").reverse();
  const reviewed = apps.filter((a) => a.status === "APPROVED" || a.status === "DECLINED");
  // Someone signing up again after they stopped volunteering.
  const known = await db.volunteer.findMany({ where: { email: { in: [...pending, ...waitlisted].map((a) => a.email) } }, select: { id: true, email: true, status: true, role: true, roles: true } });
  const accountFor = new Map(known.map((v) => [v.email, v]));
  const forms = [
    { path: "/sign-up", name: "Volunteer form", note: "The warehouse and the road. Waits here for you to review. Also in the app, under Sign up to volunteer." },
    { path: "/sign-up/harvest", name: "Harvest only form", note: "Harvests. Approved straight away into the harvest pool, and the harvest coordinators are told. Someone can fill in both: waitlisting or declining their volunteer form does not affect their harvests." },
  ].map((f) => ({ ...f, url: new URL(f.path, env().APP_URL).toString() }));
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <PageHeader
        eyebrow="People"
        title="Applications"
        description="New volunteers who sign up on the website or in the app wait here for you to review."
        actions={
          <Button variant="outline" className="h-11" render={<a href="/admin/applications/applications.csv" download />}>
            <Download className="size-4" aria-hidden /> Download CSV
          </Button>
        }
      />

      <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
        <Link2 className="mt-0.5 size-5 shrink-0 text-sky" aria-hidden />
        <div className="min-w-0">
          <p className="font-bold text-ink">Share the sign-up forms</p>
          <dl className="mt-1 grid gap-x-6 gap-y-2 @2xl/admin:grid-cols-2">
            {forms.map((f) => (
              <div key={f.path}>
                <dt className="font-semibold text-ink">{f.name}</dt>
                <dd className="text-muted-foreground">
                  <a href={f.url} target="_blank" rel="noreferrer" className="block break-all font-semibold text-teal hover:underline">{f.url}</a>
                  {f.note}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-muted-foreground">
            Each one is emailed to you as well. Approving creates their account and emails them a sign-in invite. They do their online induction in the app, then book their own initial visit from the Training tab{induction ? ` (the next is ${formatInstant(induction.startsAt)})` : ""}.
          </p>
          {!induction && (
            <p className="mt-2 font-semibold text-status-warn">
              No initial visits are coming up, so new volunteers have nothing to book. <Link href="/admin/training" className="text-teal hover:underline">Add some under Training</Link>.
            </p>
          )}
        </div>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="pending-h">
        <h2 id="pending-h" className="text-2xl text-ink">Awaiting review <span className="font-sans text-base text-muted-foreground tabular">({pending.length})</span></h2>
        {pending.length === 0 && <p className="rounded-2xl border border-dashed border-border bg-card px-4 py-8 text-center text-muted-foreground">Queue is clear.</p>}
        {pending.map((a) => <ApplicationCard key={a.id} a={a} account={accountFor.get(a.email)} />)}
      </section>

      {waitlisted.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="waitlist-h">
          <div>
            <h2 id="waitlist-h" className="text-2xl text-ink">Waiting list <span className="font-sans text-base text-muted-foreground tabular">({waitlisted.length})</span></h2>
            <p className="mt-1 text-sm text-muted-foreground">Told there is no place for them yet. Approve them when one comes up, oldest first.</p>
          </div>
          {waitlisted.map((a) => <ApplicationCard key={a.id} a={a} account={accountFor.get(a.email)} waitlisted />)}
        </section>
      )}

      <section className="flex flex-col gap-3" aria-labelledby="rev-h">
        <h2 id="rev-h" className="text-2xl text-ink">Recently reviewed</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {reviewed.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">No applications reviewed yet.</li>}
          {reviewed.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <AvatarBadge person={a} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-ink">{a.firstName} {a.lastName}</span>
                <span className="block text-xs text-muted-foreground">{a.status === "APPROVED" ? "Approved" : "Declined"} {a.reviewedAt ? formatInstant(a.reviewedAt) : ""}{a.reviewNote ? ` · ${a.reviewNote}` : ""}</span>
              </span>
              {a.status === "APPROVED" ? <Chip tone="good" size="sm" icon={CalendarCheck}>Approved</Chip> : <Chip tone="neutral" size="sm" icon={XCircle}>Declined</Chip>}
              {a.status === "DECLINED" && <DeleteApplicationButton id={a.id} name={`${a.firstName} ${a.lastName}`} />}
              {a.volunteerId && <Link href={`/admin/volunteers/${a.volunteerId}`} className="text-sm font-semibold text-teal hover:underline">Profile</Link>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

type Account = Pick<Volunteer, "id" | "status" | "role" | "roles">;

/** One sign-up with what the coordinator needs to decide. */
function ApplicationCard({ a, account, waitlisted = false }: { a: Application; account: Account | undefined; waitlisted?: boolean }) {
  return (
    <article key={a.id} id={a.id} className="scroll-mt-6 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start gap-4">
        <AvatarBadge person={a} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="text-xl font-bold text-ink">{a.firstName} {a.lastName}</h3>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
            {fullAddress(a) && <span className="inline-flex items-center gap-1"><MapPin className="size-4 text-sky" aria-hidden />{fullAddress(a)}</span>}
            <span className="inline-flex items-center gap-1"><Mail className="size-4 text-sky" aria-hidden />{a.email}</span>
            {a.phone && <span className="inline-flex items-center gap-1 tabular"><Phone className="size-4 text-sky" aria-hidden />{a.phone}</span>}
          </p>
          <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm @2xl/admin:grid-cols-2">
            <div><dt className="font-display text-xs font-bold uppercase tracking-wide text-muted-foreground">Interested in</dt><dd className="mt-0.5 flex flex-wrap gap-1">{a.interests.map((r) => <Chip key={r} tone="good" size="sm">{ROLE_SHORT[r]}</Chip>)}</dd></div>
            <div><dt className="font-display text-xs font-bold uppercase tracking-wide text-muted-foreground">Availability</dt><dd className="mt-0.5 text-ink">{a.availability}</dd></div>
            {(a.emergencyName || a.emergencyPhone) && <div><dt className="font-display text-xs font-bold uppercase tracking-wide text-muted-foreground">Emergency contact</dt><dd className="mt-0.5 inline-flex flex-wrap items-center gap-x-2 text-ink"><LifeBuoy className="size-4 text-sky" aria-hidden />{a.emergencyName}{a.emergencyPhone && <span className="tabular">{a.emergencyPhone}</span>}</dd></div>}
            {a.message && <div className="@2xl/admin:col-span-2"><dt className="font-display text-xs font-bold uppercase tracking-wide text-muted-foreground">Message</dt><dd className="mt-0.5 text-ink">&ldquo;{a.message}&rdquo;</dd></div>}
          </dl>
          <p className="mt-3 text-sm text-ink-soft">{startingRolesNote(a.interests)}</p>
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="size-3.5" aria-hidden />Submitted {formatInstant(a.submittedAt)} · {applicationSourceLabel(a.source)}{waitlisted && a.reviewedAt ? ` · on the waiting list since ${formatInstant(a.reviewedAt)}` : ""}</p>
          {account && (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-status-info-bg px-3 py-2 text-sm text-status-info">
              <History className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {account.status === "ACTIVE"
                  ? canApproveFor(account, a.interests)
                    ? `Already volunteers with us (${account.roles.map((r) => ROLE_SHORT[r]).join(", ")}). Approving adds ${a.interests.some(isRegularRole) ? "training for the regular roles" : "the harvest pool"} to their account.`
                    : "Already has an active account with this email."
                  : account.role === "ADMIN"
                  ? "Was a coordinator. Approving reactivates their account as a volunteer, with their history and training. Coordinator access is only given back from Coordinators."
                  : "Volunteered with Satisfy before. Approving reactivates their account, with their history and training."}{" "}
                <Link href={`/admin/volunteers/${account.id}`} className="font-semibold underline underline-offset-2">Their profile</Link>
              </span>
            </p>
          )}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
        <ApplicationReview id={a.id} firstName={a.firstName} waitlisted={waitlisted} />
      </div>
    </article>
  );
}

/** What approving gives them, from what they are interested in. */
function startingRolesNote(interests: readonly VolunteerRole[]): string {
  const roles = startingRoles(interests);
  if (!roles.includes("TRAINING")) return "Approving puts them straight in the harvest pool: harvest volunteers skip the in-person training stages.";
  return roles.includes("HARVEST")
    ? "Approving starts them in training and adds them to the harvest pool. Give them a regular role once their training is done."
    : "Approving starts them in training. Give them a role once their training is done.";
}
