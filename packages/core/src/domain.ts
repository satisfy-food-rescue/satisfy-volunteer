// Domain vocabulary shared by the web app and the native app. Each union
// matches a Postgres enum in prisma/schema.prisma; src/lib/domain.ts fails the
// web build if the two drift apart, so a new value needs a label here first.

export const VOLUNTEER_ROLES = [
  "TRAINING",
  "WAREHOUSE",
  "DISTRIBUTION",
  "SITE_SUPPORT",
  "VOLUNTEER_DRIVER",
  "DRIVERS_ASSISTANT",
  "HARVEST",
  "STAFF",
] as const;
export type VolunteerRole = (typeof VOLUNTEER_ROLES)[number];

export const ROLE_LABEL: Record<VolunteerRole, string> = {
  TRAINING: "In training",
  WAREHOUSE: "Sorting",
  DISTRIBUTION: "Distribution",
  SITE_SUPPORT: "Site support",
  VOLUNTEER_DRIVER: "Volunteer driver",
  DRIVERS_ASSISTANT: "Driver help",
  HARVEST: "Harvest",
  STAFF: "Employee",
};

export const ROLE_SHORT: Record<VolunteerRole, string> = {
  TRAINING: "Trainee",
  WAREHOUSE: "Sorting",
  DISTRIBUTION: "Distribution",
  SITE_SUPPORT: "Site support",
  VOLUNTEER_DRIVER: "Driver",
  DRIVERS_ASSISTANT: "Driver help",
  HARVEST: "Harvest",
  STAFF: "Employee",
};

/** What each role involves, for someone signing up. */
export const ROLE_DESCRIPTION: Record<VolunteerRole, string> = {
  TRAINING: "Induction and the in-person training stages, before the coordinator gives you a role.",
  WAREHOUSE: "Sort and pack rescued kai at the warehouse in Rangiora.",
  DISTRIBUTION: "Help get rescued kai out to the community groups and people who need it.",
  SITE_SUPPORT: "Lend a hand around the warehouse site: tidying, loading bays, and whatever the day needs.",
  VOLUNTEER_DRIVER: "Drive a pickup route. Needs a current full driver licence.",
  DRIVERS_ASSISTANT: "Ride along on a pickup route and help the driver load and deliver.",
  HARVEST: "Pick fruit from local trees and orchards when it is in season.",
  STAFF: "Paid Satisfy staff: training, the roster to look at, and the shifts and sessions they are on.",
};

/** The harvest pool is the HARVEST role. Unlike the other roles, volunteers
 *  join and leave it themselves. */
export const HARVEST_ROLE: VolunteerRole = "HARVEST";

/** Every new volunteer starts in training: the induction and the in-person
 *  stages. Once they are done, a coordinator gives them a regular role.
 *  Harvest-only volunteers skip it. It is not a kind of shift, so a trainee
 *  cannot book shifts, only training. */
export const TRAINING_ROLE: VolunteerRole = "TRAINING";

/** Every employee holds the Employee role, and only employees do, so
 *  training, agreements, resources and announcements can be aimed at staff
 *  with the same role pickers as volunteers. Never a kind of shift. */
export const STAFF_ROLE: VolunteerRole = "STAFF";

/** The roles a coordinator can give a volunteer: all but Employee, which
 *  comes with an employee account. */
export const VOLUNTEER_ROLE_CHOICES = VOLUNTEER_ROLES.filter((r) => r !== "STAFF");

/** The volunteer roles an employee can hold beside Employee, to volunteer
 *  too, most often in the harvest pool. Not In training: that is for new
 *  volunteers working towards a role. */
export const EMPLOYEE_VOLUNTEER_ROLES = VOLUNTEER_ROLES.filter((r) => r !== "STAFF" && r !== "TRAINING");

/** What someone volunteers as, leaving out Employee. */
export function volunteerRolesOf(v: { roles: readonly VolunteerRole[] }): VolunteerRole[] {
  return v.roles.filter((r) => r !== STAFF_ROLE);
}

/** An address on one line, from whatever parts are on file. */
export function fullAddress(v: { streetAddress: string | null; suburb: string | null; postcode: string | null }): string | null {
  return [v.streetAddress, [v.suburb, v.postcode].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null;
}

/** The roles a coordinator gives after training. */
export const REGULAR_ROLES = ["WAREHOUSE", "DISTRIBUTION", "SITE_SUPPORT", "VOLUNTEER_DRIVER", "DRIVERS_ASSISTANT"] as const satisfies readonly VolunteerRole[];

export function isRegularRole(role: VolunteerRole): boolean {
  return (REGULAR_ROLES as readonly VolunteerRole[]).includes(role);
}

/** The kinds of shift, and the ways to help someone signing up can pick: every
 *  role except training. Kept the same type as VolunteerRole, since a shift
 *  type's kind is stored as one. */
export type ShiftKind = VolunteerRole;
export const SHIFT_KINDS = VOLUNTEER_ROLES.filter((r) => r !== "TRAINING" && r !== "STAFF") as readonly Exclude<VolunteerRole, "TRAINING" | "STAFF">[];

export const SHIFT_KIND_LABEL: Record<ShiftKind, string> = {
  TRAINING: "Training",
  WAREHOUSE: "Sorting",
  DISTRIBUTION: "Distribution",
  SITE_SUPPORT: "Site support",
  VOLUNTEER_DRIVER: "Volunteer driver",
  DRIVERS_ASSISTANT: "Driver help",
  HARVEST: "Harvest",
  STAFF: "Staff",
};

/** Shifts that go out on the road in a van: the green/warehouse look is for
 *  everything else (sorting, distribution, site support and harvests). */
export function isRoadKind(kind: string): boolean {
  return kind === "DRIVERS_ASSISTANT" || kind === "VOLUNTEER_DRIVER";
}

/** What the staff member on a shift is to the crew: the driver on a route,
 *  the supervisor at the warehouse. */
export function staffTitle(kind: ShiftKind): string {
  return kind === "DRIVERS_ASSISTANT" ? "driver" : kind === "WAREHOUSE" ? "supervisor" : "staff member";
}

/** Shifts that run with a staff member beside the volunteers: a route with a
 *  staff driver (not a volunteer-driven one) and the warehouse. Without one
 *  picked, the coordinator sees the shift flagged. Any other weekly shift can
 *  have a staff member too, and is fine without. */
export function needsStaff(kind: ShiftKind, volunteerDriven: boolean): boolean {
  return (kind === "DRIVERS_ASSISTANT" && !volunteerDriven) || kind === "WAREHOUSE";
}

/** Ad hoc kinds are created one shift at a time, not from a weekly pattern.
 *  They have no regulars, so an unfilled place is not a gap to cover: it is
 *  just open, and stays out of the cover lists and last-minute pushes. */
export function isAdHocKind(kind: ShiftKind): boolean {
  return kind === "HARVEST";
}

/** Who else is on a harvest is kept from volunteers: harvests are often at
 *  private homes and orchards, and Satisfy does not share the pickers' names.
 *  They see how many are going, and themselves. Other shifts show the crew. */
export function crewNamesHidden(kind: ShiftKind): boolean {
  return kind === HARVEST_ROLE;
}

/** A harvest's lead, and coordinators, mark who turned up from their phone,
 *  from the day of the harvest until this many days after it. Coordinators
 *  can always change it in the admin. */
export const ATTENDANCE_DAYS_AFTER = 7;
/** Harvests a lead sees ahead of the day, to know their crew. */
export const LEAD_DAYS_AHEAD = 28;

/** STAFF: a paid employee (see STAFF_ROLE). Not in the volunteer pool. */
export type AccountRole = "ADMIN" | "VOLUNTEER" | "STAFF";
export const ACCOUNT_ROLE_LABEL: Record<AccountRole, string> = { ADMIN: "Coordinator", VOLUNTEER: "Volunteer", STAFF: "Employee" };

/** Which coordinator emails an admin gets. Every coordinator sees the whole
 *  admin; this only picks the alerts. */
export const COORDINATOR_TYPES = ["GLOBAL", "HARVEST", "VOLUNTEER"] as const;
export type CoordinatorType = (typeof COORDINATOR_TYPES)[number];
export const COORDINATOR_TYPE_LABEL: Record<CoordinatorType, string> = {
  GLOBAL: "Global coordinator",
  HARVEST: "Harvest coordinator",
  VOLUNTEER: "Supervisor coordinator",
};
export const COORDINATOR_TYPE_DESCRIPTION: Record<CoordinatorType, string> = {
  GLOBAL: "Every coordinator email and alert.",
  HARVEST: "Harvests and the harvest pool: harvests short of pickers, harvest sign-ups and harvest volunteers.",
  VOLUNTEER: "Warehouse and driver shifts, training and the volunteers in them: gaps, sign-ups, role requests and renewals.",
};
export type VolunteerStatus = "ACTIVE" | "INACTIVE" | "DELETED";

export type ShiftStatus = "DRAFT" | "SCHEDULED" | "CANCELLED";

export type AssignmentStatus =
  | "CONFIRMED"
  | "RELEASED"
  | "CANCELLED"
  | "ATTENDED"
  | "NO_SHOW";
export type AssignmentSource = "REGULAR" | "BOOKED" | "COVER" | "ADMIN";

export type AbsenceReason = "HOLIDAY" | "SICK" | "OTHER";
export const ABSENCE_REASON_LABEL: Record<AbsenceReason, string> = {
  HOLIDAY: "Holiday",
  SICK: "Sick",
  OTHER: "Other",
};

export type Delivery = "IN_PERSON" | "ONLINE_CONFIRM";
export const DELIVERY_LABEL: Record<Delivery, string> = {
  IN_PERSON: "In-person session",
  ONLINE_CONFIRM: "Online module",
};

export type TrainingStatus =
  | "COMPLETE"
  | "DUE_SOON"
  | "OVERDUE"
  | "NOT_STARTED"
  | "NOT_REQUIRED";

export const TRAINING_STATUS_LABEL: Record<TrainingStatus, string> = {
  COMPLETE: "Complete",
  DUE_SOON: "Due soon",
  OVERDUE: "Overdue",
  NOT_STARTED: "Not started",
  NOT_REQUIRED: "Not required",
};

/** NOT_APPLICABLE: a coordinator marked the module as not needed for this
 *  volunteer. It counts as done and never expires. */
export type TrainingMethod = "SESSION" | "ONLINE" | "COORDINATOR" | "NOT_APPLICABLE";
export type RsvpStatus = "GOING" | "DECLINED";

/** WAITLISTED: no role free yet. They are told, and stay on the list until
 *  approved or declined. */
export type ApplicationStatus = "PENDING" | "APPROVED" | "DECLINED" | "WAITLISTED";
export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = { PENDING: "Waiting for review", APPROVED: "Approved", DECLINED: "Not approved", WAITLISTED: "Waitlisted" };

/** Where someone signed up: the website or the app. A plain string column,
 *  not a Postgres enum. */
export type ApplicationSource = "WEBSITE" | "APP";
export const APPLICATION_SOURCE_LABEL: Record<ApplicationSource, string> = {
  WEBSITE: "Website sign-up",
  APP: "App sign-up",
};

export function applicationSourceLabel(source: string): string {
  return APPLICATION_SOURCE_LABEL[source as ApplicationSource] ?? source;
}

export type EmailKind =
  | "TRAINING_DUE_SOON"
  | "TRAINING_OVERDUE"
  | "TRAINING_OVERDUE_COORDINATOR"
  | "SHIFT_REMINDER"
  | "ABSENCE_CONFIRMED"
  | "COVER_CONFIRMED"
  | "GAP_ALERT"
  | "APPLICATION_APPROVED"
  | "TRAINING_COMPLETED"
  | "SESSION_CONFIRMED"
  | "SESSION_CHANGED"
  | "SESSION_CANCELLED"
  | "HARVEST_CALLOUT"
  | "LAST_MINUTE_CALLOUT"
  | "GAP_ESCALATION"
  | "ROLES_CHANGED"
  | "ROLE_CHANGE_REQUEST"
  | "SHIFT_CANCELLED"
  | "SHIFT_ADDED"
  | "SHIFT_PUBLISHED"
  | "ANNOUNCEMENT"
  | "ACCOUNT_INVITE"
  | "PASSWORD_RESET"
  | "ADMIN_ACCESS"
  | "APPLICATION_RECEIVED"
  | "APPLICATION_NEW"
  | "ALREADY_REGISTERED"
  | "ACCOUNT_DELETED"
  | "MOJ_CHECK_RECORDED"
  | "MOJ_CHECK_RENEWAL"
  | "MOJ_CHECK_RENEWAL_COORDINATOR"
  | "DOCUMENT_UPDATED"
  | "RESOURCE_ADDED"
  | "HARVEST_LEAD"
  | "SITE_INDUCTION_UPDATED"
  | "APPLICATION_WAITLISTED"
  | "HARVEST_SIGNUP"
  | "APPLICATION_DECLINED"
  | "STAFF_CHANGED"
  | "STAFF_ASSIGNED"
  | "SESSION_TRAINER";

export const EMAIL_KIND_LABEL: Record<EmailKind, string> = {
  TRAINING_DUE_SOON: "Training due soon",
  TRAINING_OVERDUE: "Training overdue",
  TRAINING_OVERDUE_COORDINATOR: "Training overdue 3 weeks",
  SHIFT_REMINDER: "Shift reminder",
  ABSENCE_CONFIRMED: "Absence confirmed",
  COVER_CONFIRMED: "Cover confirmed",
  GAP_ALERT: "Coverage gap alert",
  APPLICATION_APPROVED: "Application approved",
  TRAINING_COMPLETED: "Training completed",
  SESSION_CONFIRMED: "Session RSVP confirmed",
  SESSION_CHANGED: "Session changed",
  SESSION_CANCELLED: "Session cancelled",
  HARVEST_CALLOUT: "Harvest callout",
  LAST_MINUTE_CALLOUT: "Last-minute cover",
  GAP_ESCALATION: "Uncovered shift alert",
  ROLES_CHANGED: "Roles changed",
  ROLE_CHANGE_REQUEST: "Role change request",
  SHIFT_CANCELLED: "Shift cancelled",
  SHIFT_ADDED: "Added to a shift",
  SHIFT_PUBLISHED: "New shift",
  ANNOUNCEMENT: "Announcement",
  ACCOUNT_INVITE: "Sign-in invite",
  PASSWORD_RESET: "Password reset",
  ADMIN_ACCESS: "Coordinator access",
  APPLICATION_RECEIVED: "Application received",
  APPLICATION_NEW: "New application",
  ALREADY_REGISTERED: "Already has an account",
  ACCOUNT_DELETED: "Account deleted",
  MOJ_CHECK_RECORDED: "MOJ check recorded",
  MOJ_CHECK_RENEWAL: "MOJ check renewal",
  MOJ_CHECK_RENEWAL_COORDINATOR: "MOJ check renewal (coordinator)",
  DOCUMENT_UPDATED: "Agreement updated",
  RESOURCE_ADDED: "New resource",
  HARVEST_LEAD: "Harvest lead",
  SITE_INDUCTION_UPDATED: "Site induction updated",
  APPLICATION_WAITLISTED: "Application waitlisted",
  HARVEST_SIGNUP: "New harvest volunteer",
  APPLICATION_DECLINED: "Application not approved",
  STAFF_CHANGED: "Change of staff on a shift",
  STAFF_ASSIGNED: "Put on a shift as staff",
  SESSION_TRAINER: "Running a training session",
};

export type Channel = "EMAIL" | "PUSH";

/** PENDING: recorded, not yet handed to the provider. CAPTURED: demo mode,
 *  recorded for the Outbox and never sent. */
export type DeliveryStatus = "PENDING" | "SENT" | "FAILED" | "CAPTURED";
export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  PENDING: "Sending",
  SENT: "Sent",
  FAILED: "Not delivered",
  CAPTURED: "Demo: not sent",
};

/** Who an announcement goes to. */
export type AnnouncementAudience = "ALL" | "ROLES" | "SHIFT" | "SHIFT_TYPE";

export type ContactLogKind =
  | "CALL"
  | "NOTE"
  | "PROFILE_UPDATED"
  | "ROLES_CHANGED"
  | "VISIT_BOOKED"
  | "ROLE_REQUEST"
  | "SHIFT_CANCELLED"
  | "ACCOUNT_CREATED"
  | "STATUS_CHANGED"
  | "ADMIN_ACCESS"
  | "MOJ_CHECK"
  | "AGREEMENT_SIGNED";
export const CONTACT_LOG_LABEL: Record<ContactLogKind, string> = {
  CALL: "Phone call",
  NOTE: "Note",
  PROFILE_UPDATED: "Profile updated",
  ROLES_CHANGED: "Roles changed",
  VISIT_BOOKED: "Initial visit booked",
  ROLE_REQUEST: "Asked to change roles",
  SHIFT_CANCELLED: "Shift cancelled",
  ACCOUNT_CREATED: "Account created",
  STATUS_CHANGED: "Status changed",
  ADMIN_ACCESS: "Coordinator access",
  MOJ_CHECK: "MOJ check recorded",
  AGREEMENT_SIGNED: "Agreements signed",
};

/** An agreement is accepted during induction. Everything else is a
 *  resource: there to look at whenever a volunteer likes, never ticked. */
export type DocumentKind = "AGREEMENT" | "HEALTH_SAFETY" | "POLICY" | "GUIDE" | "OTHER";
export const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = {
  AGREEMENT: "Agreement",
  HEALTH_SAFETY: "Health and safety",
  POLICY: "Policy",
  GUIDE: "Guide or video",
  OTHER: "More from Satisfy",
};

export type ResourceKind = Exclude<DocumentKind, "AGREEMENT">;
/** The sections of the Resources page, in order. */
export const RESOURCE_KINDS = ["HEALTH_SAFETY", "POLICY", "GUIDE", "OTHER"] as const satisfies readonly ResourceKind[];
export const RESOURCE_SECTION: Record<ResourceKind, { title: string; hint: string }> = {
  HEALTH_SAFETY: { title: "Health and safety", hint: "Keeping safe at the warehouse, on the road and at harvests." },
  POLICY: { title: "Policies", hint: "Conduct, privacy and how we work." },
  GUIDE: { title: "Guides and videos", hint: "How to use the volunteer app and website, and how-tos." },
  OTHER: { title: "More from Satisfy", hint: "The annual report, newsletters and more." },
};
/** Policies are many (Satisfy has over 30), so they sit on a page of their
 *  own, one tap from Resources, and do not crowd out the rest. The value is
 *  the page's path under Resources, on the website and in the app. */
export const RESOURCE_OWN_PAGE: Partial<Record<ResourceKind, string>> = { POLICY: "policies" };
export const isResourceKind = (kind: DocumentKind): kind is ResourceKind => kind !== "AGREEMENT";
/** A resource shows as new for this many days after it is added. */
export const RESOURCE_NEW_DAYS = 14;

/** How an induction document is accepted: signed ("I agree"), like the
 *  volunteer agreement, or read and understood, like the job description,
 *  which volunteers do not sign. */
export type DocumentAcceptance = "SIGN" | "READ";
export const DOCUMENT_ACCEPTANCE_LABEL: Record<DocumentAcceptance, string> = {
  SIGN: "Signed",
  READ: "Read and understood",
};

/** Where volunteers find what they accepted during induction, and what they
 *  can look at any time, on the web and in the app. */
export const AGREEMENTS_TITLE = "Agreements";
export const RESOURCES_TITLE = "Resources";

/** How often a regular slot comes round (see slots.ts). */
export type RegularFrequency = "WEEKLY" | "FORTNIGHTLY" | "MONTHLY";
export const REGULAR_FREQUENCIES = ["WEEKLY", "FORTNIGHTLY", "MONTHLY"] as const satisfies readonly RegularFrequency[];
export const REGULAR_FREQUENCY_LABEL: Record<RegularFrequency, string> = { WEEKLY: "Every week", FORTNIGHTLY: "Every second week", MONTHLY: "Once a month" };

/** Where a harvest's site form stands, as on Satisfy's paper template. */
export type SiteFormStatus = "DRAFT" | "IN_REVIEW" | "APPROVED" | "NEEDS_UPDATE";
export const SITE_FORM_STATUSES = ["DRAFT", "IN_REVIEW", "APPROVED", "NEEDS_UPDATE"] as const satisfies readonly SiteFormStatus[];
export const SITE_FORM_STATUS_LABEL: Record<SiteFormStatus, string> = { DRAFT: "Draft", IN_REVIEW: "In review", APPROVED: "Approved", NEEDS_UPDATE: "Needs update" };

/** A first aid certificate is recorded, not required: it marks trained
 *  first aiders on shifts and harvests while it is current. */
export function firstAidCurrent(v: { firstAidOn: string | null; firstAidExpiresOn: string | null }, today: string): boolean {
  if (v.firstAidOn === null && v.firstAidExpiresOn === null) return false;
  return v.firstAidExpiresOn === null || v.firstAidExpiresOn >= today;
}
export const FIRST_AID_LABEL = "First aider";

/** A Ministry of Justice check is renewed this often. */
export const MOJ_CHECK_YEARS = 3;
/** Days before renewal at which a check shows as due and reminders start.
 *  Longer than training's 30, since the Ministry can take up to 20 working
 *  days to send a check back. */
export const MOJ_RENEWAL_DAYS = 60;
/** Where a volunteer requests their own criminal record check. */
export const MOJ_CHECK_URL = "https://www.justice.govt.nz/criminal-records/get-your-own/";

/** The first in-person training stage. New volunteers cannot book shifts until
 *  it is done. They book it themselves, online, once their induction is done. */
export const INITIAL_VISIT_CODE = "INITIAL_VISIT";

/** Days before expiry at which a module flips from Complete to Due soon. */
export const DUE_SOON_DAYS = 30;

/** Keeps known roles only, de-duplicated, in display order. */
export function sortRoles(roles: readonly string[]): VolunteerRole[] {
  return VOLUNTEER_ROLES.filter((r) => roles.includes(r));
}

export function isVolunteerRole(value: string): value is VolunteerRole {
  return (VOLUNTEER_ROLES as readonly string[]).includes(value);
}

export function inHarvestPool(v: { roles: readonly VolunteerRole[] }): boolean {
  return v.roles.includes(HARVEST_ROLE);
}

/** A role ticked on or off in a coordinator's role picker. Giving someone a
 *  regular role ends their training, as the coordinator does once it is
 *  done; they can tick In training again if it is not. */
export function toggleRole(roles: readonly VolunteerRole[], role: VolunteerRole): VolunteerRole[] {
  if (roles.includes(role)) return roles.filter((r) => r !== role);
  const next = sortRoles([...roles, role]);
  return isRegularRole(role) ? next.filter((r) => r !== TRAINING_ROLE) : next;
}

export function inTraining(v: { roles: readonly VolunteerRole[] }): boolean {
  return v.roles.includes(TRAINING_ROLE);
}

/** Harvests only: no regular role and not in training. They can start
 *  training for a regular role themselves. */
export function harvestOnly(v: { roles: readonly VolunteerRole[] }): boolean {
  return v.roles.length > 0 && v.roles.every((r) => r === HARVEST_ROLE);
}

/** Whether someone is happy to appear in Satisfy's photos and videos, asked
 *  separately in the induction. Null until they answer. */
export type Consent = { photoConsent: boolean | null; videoConsent: boolean | null };

/** Both questions answered, either way. Unanswered counts as an induction
 *  step to do, but never blocks training or shifts. */
export function consentAnswered(v: Consent): boolean {
  return v.photoConsent !== null && v.videoConsent !== null;
}

/** Shown once both are answered: only a coordinator changes them after that. */
export const CONSENT_LOCKED = "To change your choice, talk to the volunteer coordinator.";

export function consentLabel(value: boolean | null): string {
  return value === null ? "Not answered" : value ? "Yes" : "No";
}

export function fullName(p: { firstName: string; lastName?: string | null }) {
  return p.lastName ? `${p.firstName} ${p.lastName}` : p.firstName;
}

export function initials(p: { firstName: string; lastName?: string | null }) {
  return `${p.firstName[0] ?? ""}${p.lastName?.[0] ?? ""}`.toUpperCase();
}

/** Emails are unique per person and compared case-insensitively. */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}
