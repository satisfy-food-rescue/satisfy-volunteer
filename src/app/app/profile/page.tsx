import Link from "next/link";
import { BookOpen, CalendarCheck, ClipboardCheck, ClipboardList, FileSignature, KeyRound, LogOut, Sprout, ChevronRight } from "lucide-react";
import { requireVolunteer } from "@/lib/session";
import { inductionFor } from "@/lib/induction-data";
import { isDemo } from "@/lib/env";
import { formatDate, dateToISO, todayISO } from "@/lib/dates";
import { offersAttendance } from "@/lib/attendance";
import { AGREEMENTS_TITLE, RESOURCES_TITLE, ROLE_LABEL, fullName, harvestOnly, inTraining, volunteerRolesOf } from "@/lib/domain";
import { AvatarBadge } from "@/components/shared/avatar-badge";
import { Chip } from "@/components/shared/status-chip";
import { ProfileForm } from "@/components/app/profile-form";
import { navFor } from "@/components/app/nav";
import { LegalLinks } from "@/components/auth/auth-shell";
import { RoleChangeRequest } from "@/components/app/role-change-request";
import { ConsentForm } from "@/components/app/consent-form";
import { DeleteAccount } from "@/components/app/delete-account";
import { signOut } from "@/app/sign-in/actions";
import { Button } from "@/components/ui/button";
import { AppPage } from "@/components/app/app-page-header";
import { db } from "@/lib/db";
import { usualDays } from "@/lib/staff";

export const metadata = { title: "My profile" };

export default async function ProfilePage() {
  const me = await requireVolunteer();
  const demo = isDemo();
  const staff = me.role === "STAFF";
  const [induction, attendance, staffSlots] = await Promise.all([
    inductionFor(me),
    offersAttendance(me, todayISO()),
    staff ? db.staffSlot.findMany({ where: { staffId: me.id }, include: { template: true }, orderBy: { weekday: "asc" } }) : [],
  ]);
  const counts: Record<string, number> = { "/app/induction": induction.outstanding };
  return (
    <AppPage>
      <header className="flex items-center gap-4 @3xl/app:gap-6">
        <AvatarBadge person={me} size="lg" className="@3xl/app:size-20 @3xl/app:text-2xl" />
        <div className="min-w-0">
          <h1 className="break-words text-3xl leading-tight text-ink @3xl/app:text-4xl @6xl/app:text-[2.75rem]">{fullName(me)}</h1>
          <p className="text-sm text-muted-foreground @3xl/app:mt-1 @3xl/app:text-base">{staff ? "With Satisfy since" : "Volunteer since"} {formatDate(dateToISO(me.joinedAt))}</p>
        </div>
      </header>

      {/* One column on a phone, ending with sign out. With room, who you are
          and how you sign out sit on the left, your details on the right. */}
      <div className="flex flex-col gap-6 @4xl/app:grid @4xl/app:grid-cols-12 @4xl/app:items-start @4xl/app:gap-8">
        <div className="contents @4xl/app:col-span-5 @4xl/app:flex @4xl/app:flex-col @4xl/app:gap-6 @6xl/app:col-span-4">
          {staff ? (
            <section aria-labelledby="roles-h" className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 @3xl/app:p-5">
              <h2 id="roles-h" className="text-xl text-ink">Employee</h2>
              {staffSlots.length > 0 && (
                <ul className="flex flex-col gap-2 text-sm" aria-label="Your usual days">
                  {usualDays(staffSlots).map((u) => (
                    <li key={u.templateId} className="leading-snug">
                      <span className="block font-semibold text-ink">{u.name}</span>
                      <span className="text-ink-soft">{u.detail}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-sm text-ink-soft">You can see the <Link href="/app/roster" className="font-semibold text-teal hover:underline">roster</Link> and keep your <Link href="/app/training" className="font-semibold text-teal hover:underline">training</Link> up to date. Talk to a coordinator to change a shift or your usual days.</p>
            </section>
          ) : (
            <section aria-labelledby="roles-h" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 @3xl/app:p-5">
              <div>
                <h2 id="roles-h" className="text-xl text-ink">My roles</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">Your roles decide which shifts you can book and which training applies.</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {me.roles.map((r) => <Chip key={r} tone={r === "TRAINING" ? "info" : "good"}>{ROLE_LABEL[r]}</Chip>)}
              </div>
              {inTraining(me) && (
                <p className="text-sm text-ink-soft">
                  Once your induction and <Link href="/app/training" className="font-semibold text-teal hover:underline">training</Link> are done, the coordinator gives you a role and its shifts open.
                </p>
              )}
              <RoleChangeRequest harvestOnly={harvestOnly(me)} />
            </section>
          )}

          {/* The sidebar lists these from 1024px. */}
          <nav aria-label="Profile sections" className="overflow-hidden rounded-2xl border border-border bg-card lg:hidden">
            {(staff ? navFor("staff", attendance, volunteerRolesOf(me), induction.moj.required || induction.moj.checkedISO !== null).you.filter((i) => i.href !== "/app/profile") : [
              // Harvest-only volunteers have Harvest as a tab and no regular slot.
              ...(harvestOnly(me) ? [] : [{ href: "/app/slot", label: "My regular slot and absences", icon: CalendarCheck }, { href: "/app/harvest", label: "Harvest", icon: Sprout }]),
              ...(attendance ? [{ href: "/app/attendance", label: "Harvest attendance", icon: ClipboardList }] : []),
              { href: "/app/induction", label: "Induction", icon: ClipboardCheck },
              { href: "/app/agreements", label: AGREEMENTS_TITLE, icon: FileSignature },
              { href: "/app/resources", label: RESOURCES_TITLE, icon: BookOpen },
              { href: "/app/security", label: "Sign-in and security", icon: KeyRound },
            ]).map((l) => (
              <Link key={l.href} href={l.href} className="flex min-h-14 items-center gap-3 border-b border-border px-4 last:border-b-0 hover:bg-muted">
                <l.icon className="size-5 text-teal" aria-hidden />
                <span className="flex-1 font-semibold text-ink">{l.label}</span>
                {counts[l.href] ? <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-orange px-1.5 text-sm font-bold text-ink tabular">{counts[l.href]}<span className="sr-only"> to do</span></span> : null}
                <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
              </Link>
            ))}
          </nav>

          <form action={signOut} className="order-last flex flex-col gap-2 border-t border-border pt-5 @4xl/app:order-none">
            <Button type="submit" variant="outline" size="lg" className="h-12 text-base">
              <LogOut className="size-5" aria-hidden /> {demo ? "Switch persona" : "Sign out"}
            </Button>
            {demo && <p className="text-center text-xs text-muted-foreground">Demo only: returns to the persona picker.</p>}
          </form>

          <LegalLinks className="order-last @4xl/app:order-none @4xl/app:justify-start" />

          {/* Employees are taken off by a coordinator, not by themselves. */}
          {!demo && !staff && <DeleteAccount />}
        </div>

        <div className="flex flex-col gap-5 @4xl/app:col-span-7 @6xl/app:col-span-8">
          <ProfileForm
            email={me.email}
            staff={staff}
            initial={{ phone: me.phone ?? "", streetAddress: me.streetAddress ?? "", suburb: me.suburb ?? "", postcode: me.postcode ?? "", emergencyName: me.emergencyName ?? "", emergencyPhone: me.emergencyPhone ?? "", availabilityNote: me.availabilityNote ?? "", lastMinuteOk: me.lastMinuteOk }}
          />
          <section aria-labelledby="consent-h" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 @3xl/app:p-5">
            <h2 id="consent-h" className="text-xl text-ink">Photos and video</h2>
            <ConsentForm photo={me.photoConsent} video={me.videoConsent} idPrefix="profile-consent" />
          </section>
        </div>
      </div>
    </AppPage>
  );
}
