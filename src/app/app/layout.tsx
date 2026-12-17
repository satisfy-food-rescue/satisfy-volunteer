import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireVolunteer } from "@/lib/session";
import { homePath, PATH_HEADER, staffMayVisit } from "@/lib/auth-shared";
import type { NavAudience } from "@/components/app/nav";
import { dateToISO, formatMonth, todayISO } from "@/lib/dates";
import { ORG } from "@/lib/brand";
import { consentAnswered, harvestOnly, volunteerRolesOf } from "@/lib/domain";
import { coverGaps, coverableGaps, shiftMoment, trainingContext } from "@/lib/volunteer-data";
import { offersAttendance } from "@/lib/attendance";
import { BottomNav } from "@/components/app/bottom-nav";
import { AppHeader } from "@/components/app/app-header";
import { AppSidebar } from "@/components/app/app-sidebar";
import { BrandFooter } from "@/components/brand/logo";
import { RouteTransition } from "@/components/shared/route-transition";

export const dynamic = "force-dynamic";

// Phones get the teal header and the tab bar. From 1024px the sidebar takes
// over. Pages lay themselves out against the width of <main> (@container/app),
// not the window, so they read the same beside the sidebar or without it.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireVolunteer();
  const staff = me.role === "STAFF";
  // Employees read the roster and do their training; the volunteer pages
  // (booking, cover, slots, induction) are only theirs if they volunteer too.
  if (staff) {
    const path = ((await headers()).get(PATH_HEADER) ?? "").split("?")[0]!;
    if (!staffMayVisit(path, me.alsoVolunteers)) redirect(homePath("STAFF"));
  }
  const today = todayISO();
  const [gaps, training, attendance, moment] = await Promise.all([coverGaps(me.id, today), trainingContext(me, today), offersAttendance(me, today), shiftMoment(me.id, today)]);
  const coverable = coverableGaps(gaps, { me, statuses: training.statuses, induction: training.induction, ...moment });
  const attention = training.summary.overdue + training.summary.notStarted;
  // The photo and video question counts too, though it blocks nothing.
  const inductionSteps = training.induction.outstanding + (consentAnswered(me) ? 0 : 1);
  const badges = {
    "/app/gaps": coverable.length || undefined,
    "/app/training": attention || undefined,
    "/app/induction": inductionSteps || undefined,
    // Agreements to sign count here too. On a phone it sits behind the Me tab.
    "/app/profile": inductionSteps || undefined,
  };
  // Only what the chrome shows: a client component's props are sent to the
  // browser whole, and the full record holds the coordinator's notes.
  const person = { firstName: me.firstName, lastName: me.lastName };
  const audience: NavAudience = staff ? "staff" : harvestOnly(me) ? "harvest" : "volunteer";
  // An employee who volunteers too has the induction to do for those roles,
  // and one whose Ministry of Justice check is tracked has that.
  const { moj } = training.induction;
  const mojCheck = staff && (moj.required || moj.checkedISO !== null);
  const staffSteps = me.alsoVolunteers ? inductionSteps : training.induction.outstanding;
  const staffBadges = { "/app/training": attention || undefined, ...(me.alsoVolunteers || mojCheck ? { "/app/induction": staffSteps || undefined, "/app/profile": staffSteps || undefined } : {}) };
  const volunteerRoles = staff ? volunteerRolesOf(me) : undefined;
  return (
    <div className="flex min-h-dvh flex-1">
      <AppSidebar
        person={person}
        since={`${staff ? "With Satisfy" : "Volunteer"} since ${formatMonth(dateToISO(me.joinedAt))}`}
        badges={staff ? staffBadges : badges}
        audience={audience}
        attendance={attendance}
        volunteerRoles={volunteerRoles}
        mojCheck={mojCheck}
        coordinatorEmail={ORG.coordinatorEmail}
        className="hidden lg:flex"
      />
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-0">
        <AppHeader person={person} home={homePath(me.role)} className="lg:hidden" />
        <RouteTransition as="main" id="main" className="@container/app flex flex-1 flex-col">{children}</RouteTransition>
        <BrandFooter className="mt-4 pb-4" />
        <BottomNav badges={staff ? staffBadges : badges} audience={audience} attendance={attendance} volunteerRoles={volunteerRoles} mojCheck={mojCheck} className="lg:hidden" />
      </div>
    </div>
  );
}
