import { BookOpen, CalendarCheck, CalendarDays, CalendarRange, ClipboardCheck, ClipboardList, FileSignature, GraduationCap, HandHelping, Home, KeyRound, Sprout, UserRound, type LucideIcon } from "lucide-react";
import { AGREEMENTS_TITLE, HARVEST_ROLE, RESOURCES_TITLE, isRegularRole, type VolunteerRole } from "@/lib/domain";

// Where a volunteer can go, written once for the phone's tab bar and the
// sidebar on wider screens. On a phone the pages about the volunteer sit
// behind the Me tab; with a sidebar there is room to list them.

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  /** Other sections that light this item up. */
  also?: string[];
  /** What the count badge counts, for screen readers: one, then many. */
  badgeNoun?: [string, string];
};

const HOME: NavItem = { href: "/app", label: "Home", icon: Home, exact: true };
const TRAINING: NavItem = { href: "/app/training", label: "Training", icon: GraduationCap, badgeNoun: ["module needs doing", "modules need doing"] };
const HARVEST: NavItem = { href: "/app/harvest", label: "Harvest", icon: Sprout };
const SHIFTS: NavItem = { href: "/app/shifts", label: "Shifts", icon: CalendarDays };
const ROSTER: NavItem = { href: "/app/roster", label: "Roster", icon: CalendarRange };
/** For a harvest's lead, and coordinators. */
const ATTENDANCE: NavItem = { href: "/app/attendance", label: "Harvest attendance", icon: ClipboardList };

export const PRIMARY_NAV: NavItem[] = [
  HOME,
  SHIFTS,
  { href: "/app/gaps", label: "Cover", icon: HandHelping, badgeNoun: ["shift you can cover", "shifts you can cover"] },
  TRAINING,
];

/** The phone's last tab, which leads to the pages in YOU_NAV. */
export const ME_TAB: NavItem = { href: "/app/profile", label: "Me", icon: UserRound, badgeNoun: ["thing to do", "things to do"], also: ["/app/slot", "/app/harvest", "/app/attendance", "/app/security", "/app/induction", "/app/agreements", "/app/resources"] };

export const YOU_NAV: NavItem[] = [
  { href: "/app/slot", label: "Regular slot and away", icon: CalendarCheck },
  HARVEST,
  { href: "/app/induction", label: "Induction", icon: ClipboardCheck, badgeNoun: ["induction step to do", "induction steps to do"] },
  { href: "/app/agreements", label: AGREEMENTS_TITLE, icon: FileSignature },
  { href: "/app/resources", label: RESOURCES_TITLE, icon: BookOpen },
  { href: "/app/profile", label: "My profile", icon: UserRound },
  { href: "/app/security", label: "Sign-in and security", icon: KeyRound },
];

export type Nav = { primary: NavItem[]; me: NavItem; you: NavItem[] };

/** Who the navigation is for: a volunteer, a harvest-only volunteer, or an
 *  employee (paid staff, not in the volunteer pool). */
export type NavAudience = "volunteer" | "harvest" | "staff";

// Harvest is there so an employee can join the harvest pool. The induction
// and agreements are for volunteers, so only for an employee who is one too,
// or the induction for one whose Ministry of Justice check is tracked.
const STAFF_YOU = ["/app/harvest", "/app/resources", "/app/profile", "/app/security"];
const STAFF_VOLUNTEER_YOU = ["/app/induction", "/app/agreements"];
const STAFF_MOJ_YOU = ["/app/induction"];

/** What a volunteer's navigation holds. Harvest-only volunteers never book
 *  warehouse or driver shifts, cover or hold a regular slot, so they get
 *  Home, Harvest, Training and Me, with Harvest as a tab of its own. Harvest
 *  attendance is there for a harvest's lead and for coordinators. Employees
 *  get the roster, their training and Me. An employee who volunteers too
 *  (`volunteerRoles`) also gets Shifts for regular roles, Harvest as a tab
 *  when they are in the harvest pool, their induction, agreements and
 *  regular slot. `mojCheck`: an employee's check is tracked, so they get the
 *  induction page for it. */
export function navFor(audience: NavAudience, attendance = false, volunteerRoles: readonly VolunteerRole[] = [], mojCheck = false): Nav {
  if (audience === "staff") {
    const harvest = volunteerRoles.includes(HARVEST_ROLE);
    const regular = volunteerRoles.some(isRegularRole);
    const volunteering = volunteerRoles.length > 0;
    const paths = [...STAFF_YOU, ...(volunteering ? STAFF_VOLUNTEER_YOU : mojCheck ? STAFF_MOJ_YOU : []), ...(regular ? ["/app/slot"] : [])].filter((p) => !(harvest && p === HARVEST.href));
    const you = [...(attendance ? [ATTENDANCE] : []), ...YOU_NAV.filter((i) => paths.includes(i.href))];
    return {
      primary: [ROSTER, ...(regular ? [{ ...SHIFTS, also: ["/app/gaps"] }] : []), ...(harvest ? [{ ...HARVEST, also: regular ? [] : ["/app/shifts"] }] : []), TRAINING],
      me: { ...ME_TAB, badgeNoun: volunteering || mojCheck ? ME_TAB.badgeNoun : undefined, also: you.map((i) => i.href).filter((p) => p !== ME_TAB.href) },
      you,
    };
  }
  const harvestOnly = audience === "harvest";
  const you = attendance ? YOU_NAV.flatMap((i) => (i.href === HARVEST.href ? [i, ATTENDANCE] : [i])) : YOU_NAV;
  if (!harvestOnly) return { primary: PRIMARY_NAV, me: ME_TAB, you };
  return {
    // A harvest's own page is under /app/shifts.
    primary: [HOME, { ...HARVEST, also: ["/app/shifts"] }, TRAINING],
    me: { ...ME_TAB, also: ME_TAB.also!.filter((p) => p !== "/app/slot" && p !== "/app/harvest") },
    you: [...(attendance ? [ATTENDANCE] : []), ...YOU_NAV.filter((i) => i.href !== "/app/slot" && i.href !== "/app/harvest")],
  };
}

export function isActive(item: NavItem, pathname: string) {
  return item.exact ? pathname === item.href : [item.href, ...(item.also ?? [])].some((p) => pathname.startsWith(p));
}

/** "2 shifts you can cover", for the screen reader text beside a badge. */
export function badgeLabel(item: NavItem, count: number) {
  return `${count} ${item.badgeNoun?.[count === 1 ? 0 : 1] ?? ""}`.trim();
}

/** Badge counts keyed by href. */
export type NavBadges = Partial<Record<string, number>>;
