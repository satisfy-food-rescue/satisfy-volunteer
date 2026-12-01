// The contract between the native app and /api/mobile/*. Types only, so the
// app and the server agree at compile time without sharing runtime code.
//
// Conventions:
// - Every request except sign-in carries `Authorization: Bearer <token>`.
//   A missing, unknown or expired token is a 401 and the app signs out.
// - Calendar dates are "YYYY-MM-DD" (NZ) and wall-clock times "HH:MM" (NZ);
//   the app formats them with @satisfy/core/dates. Instants (session times)
//   come pre-formatted in NZ time as well as ISO, so the app never needs a
//   time-zone database.
// - Reads return the payload type directly. Mutations return MutationOk on
//   success; any failure is a non-2xx status with ApiFailure, whose `error`
//   is written for the volunteer and shown as is.

import type { LinkKind } from "./documents";
import type { ModuleLink } from "./training";
import type {
  AbsenceReason,
  AssignmentSource,
  DocumentAcceptance,
  Delivery,
  ResourceKind,
  ShiftKind,
  TrainingStatus,
  VolunteerRole,
} from "./domain";

export type MutationOk = { message: string };
/** A 400 from a form can add `fields`, a message per request field, so the
 *  form can show each beside its field; `error` is then the first of them. */
export type ApiFailure = { error: string; fields?: Record<string, string> };

// Auth ----------------------------------------------------------------------
//
// Volunteers sign in to the app the same ways as the website: password,
// Google (in the system browser, handed back with a PKCE-bound code), Apple
// (natively on iOS; in the system browser like Google on Android) or a
// passkey (shared with the website: same relying party). Every sign-in
// returns SignInResult. Accounts are never created from the app: signing up
// sends an application, and the coordinator's approval creates the account.

/** GET /api/mobile/auth/config. Which sign-in methods this server offers,
 *  so the app only shows buttons that work. */
export type AuthConfig = {
  /** The demo deployment: show the persona picker instead. */
  demo: boolean;
  google: boolean;
  /** Sign in with Apple: natively on iOS, in the system browser on Android. */
  apple: boolean;
  /** Passkeys are set up for this platform (the app sends X-Platform). */
  passkeys: boolean;
  /** The website, for "Forgot your password?" and Sign-in and security. */
  webUrl: string;
};

/** POST /api/mobile/auth/password */
export type PasswordSignInInput = { email: string; password: string };

/** POST /api/mobile/auth/google, after the system browser returned to
 *  satisfy://auth?code=... (or ?error=<reason>&email=...). `verifier` is the
 *  PKCE verifier whose S256 challenge the app sent as ?app= when it opened
 *  /auth/google. */
export type GoogleSignInInput = { code: string; verifier: string };
/** The ?error= reasons the browser can hand back. */
export type GoogleSignInError =
  | "google_cancelled"
  | "google_failed"
  | "google_unavailable"
  | "google_unknown"
  | "google_unverified"
  | "inactive";

/** POST /api/mobile/auth/apple. On iOS, the native sign-in: the identity
 *  token Apple gave the app and the nonce whose S256 hash (base64url) the app
 *  passed to Apple. On Android, the browser handoff's code and verifier, as
 *  for Google (the system browser opens /auth/apple?app=<challenge>). A
 *  refusal is a 403 whose error says what to do. */
export type AppleSignInInput = { identityToken: string; nonce: string } | GoogleSignInInput;
/** The ?error= reasons the browser can hand back after Apple sign-in.
 *  `apple_private`: the person hid their email, which matches no volunteer. */
export type AppleSignInError = "apple_cancelled" | "apple_failed" | "apple_unavailable" | "apple_unknown" | "apple_private" | "inactive";

/** POST /api/mobile/auth/passkey/options (sign in) and
 *  POST /api/mobile/passkeys/options (add a passkey, signed in). `options`
 *  is the WebAuthn JSON to hand to the device; send `challengeId` back with
 *  its response. Valid for five minutes, once. */
export type PasskeyOptions<O> = { challengeId: string; options: O };
/** POST /api/mobile/auth/passkey */
export type PasskeySignInInput<R> = { challengeId: string; response: R };
/** POST /api/mobile/passkeys returns MutationOk. */
export type PasskeyRegisterInput<R> = { challengeId: string; response: R; name: string };

/** POST /api/mobile/auth/link: "Forgot your password?" or "First time
 *  here?". Emails a link to set a password on the website. The reply is the
 *  same whether or not the address has an account. Returns MutationOk. */
export type SignInLinkInput = { email: string };

/** POST /api/mobile/apply: the sign-up form, the same as /sign-up on the
 *  website. It sends an application to the coordinator, whose approval
 *  creates the account and emails an invite to set a password. The reply is
 *  the same whether or not the address already has an account (that person
 *  is emailed instead). Returns MutationOk; a 400 has `fields`. */
export type SignUpInput = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  suburb: string;
  birthYear: number | null;
  /** At least one. */
  interests: VolunteerRole[];
  availability: string;
  emergencyName: string;
  emergencyPhone: string;
  message: string;
  /** Has read the privacy policy. Must be true. */
  privacy: boolean;
};
export type SignUpField = keyof SignUpInput;

/** GET /api/mobile/auth/personas (demo only). The volunteer personas a
 *  demo user can sign in as. The coordinator persona is web-only. */
export type DemoPersona = {
  key: string;
  firstName: string;
  lastName: string | null;
  label: string;
  blurb: string;
};
export type DemoPersonas = { personas: DemoPersona[] };

/** POST /api/mobile/auth/demo with DemoSignInInput. */
export type DemoSignInInput = { personaKey: string };
export type SignInResult = { token: string; session: MobileSession };

/** DELETE /api/mobile/auth/session with SignOutInput signs this device out
 *  and forgets its push token. Returns MutationOk. */
export type SignOutInput = { pushToken?: string };

// Session -------------------------------------------------------------------

export type Me = {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string;
  phone: string | null;
  suburb: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  availabilityNote: string | null;
  lastMinuteOk: boolean;
  inHarvestPool: boolean;
  roles: VolunteerRole[];
  joinedISO: string;
  /** Happy to appear in Satisfy's photos and videos; null until answered. */
  photoConsent: boolean | null;
  videoConsent: boolean | null;
};

/** GET /api/mobile/session. Who is signed in, plus the tab badges. */
export type MobileSession = {
  me: Me;
  today: string;
  /** True on the demo deployment: the app shows "Switch persona". */
  demo: boolean;
  badges: {
    /** Open gaps in the next four weeks the volunteer could take now: not
     *  ones they caused, are already on, or are locked to them. */
    cover: number;
    /** Required modules overdue or not started. */
    training: number;
    /** Induction steps to do: the Ministry of Justice check, each agreement
     *  to sign (again), and the photo and video question if unanswered. */
    induction: number;
    /** Always 0: policies are no longer ticked. Kept for app builds up to
     *  1.0.3, which add it to the Me badge. */
    policies: number;
  };
  /** Offer Harvest attendance under Me: for coordinators, and for a
   *  volunteer while they lead a harvest. Read from app 1.0.5. */
  attendance: boolean;
};

// Shifts --------------------------------------------------------------------

export type CrewMember = {
  assignmentId: string;
  volunteerId: string;
  firstName: string;
  lastName: string | null;
  source: AssignmentSource;
  isMe: boolean;
};

/** What the volunteer can do with a shift, worked out on the server so the
 *  app never re-implements the booking rules. */
export type ShiftAction =
  | { kind: "PAST" }
  /** The coordinator cancelled it; nobody should turn up. */
  | { kind: "CANCELLED" }
  | { kind: "MINE"; assignmentId: string; source: AssignmentSource }
  /** `fix` says what unblocks it: finishing their induction (the Ministry of
   *  Justice check, agreements to sign), current training, a role the
   *  volunteer does not hold yet (only a coordinator can add one), or for a
   *  harvest, joining the harvest pool (which they do themselves). */
  | { kind: "BLOCKED"; reason: string; fix: "induction" | "training" | "role" | "harvestPool"; moduleCode: string | null }
  | { kind: "FULL" }
  /** `siteInduction`: a harvest with a site induction they have not
   *  accepted as it stands. Signing up then needs them to tick that they
   *  have read it (BookInput), so open the shift rather than book from a
   *  list. */
  | { kind: "BOOK"; cover: boolean; siteInduction: boolean };

export type ShiftSummary = {
  id: string;
  iso: string;
  kind: ShiftKind;
  name: string;
  startTime: string;
  endTime: string;
  location: string;
  capacity: number;
  needed: number;
  confirmedCount: number;
  spotsLeft: number;
  isFull: boolean;
  /** Confirmed crew below the minimum needed. */
  isGap: boolean;
  shortBy: number;
  /** Why the gap exists, e.g. "Brian Tweedie away". Empty unless isGap. Never
   *  says why someone is away. */
  causes: string[];
  /** Everyone on the shift, or on a harvest only the volunteer themselves:
   *  harvest crews are private (crewPrivate), and confirmedCount says how
   *  many are going. */
  crew: CrewMember[];
  crewPrivate: boolean;
  action: ShiftAction;
};

export type ShiftDetail = ShiftSummary & {
  /** Details from the coordinator, e.g. where to park at the orchard. */
  notes: string | null;
  workingWith: string | null;
  volunteerDriven: boolean;
  /** Donor stops for route shifts. */
  stops: string[];
  /** A harvest's own site induction, or null. Always shown, to look back
   *  over. */
  siteInduction: SiteInduction | null;
  /** Set when the volunteer can open this harvest's attendance: they lead
   *  it, or they are a coordinator. */
  attendance: { leading: boolean } | null;
};

/** On-site health and safety for one harvest, read and accepted before
 *  signing up. */
export type SiteInduction = {
  /** Words from the coordinator, paragraphs in order. */
  paragraphs: string[];
  /** A linked document as given, and what to open in the in-app browser:
   *  Google's viewer for a Drive document, else the link itself. */
  url: string | null;
  viewUrl: string | null;
  linkKind: LinkKind | null;
  /** When they last accepted it, even if it changed since. */
  acceptedISO: string | null;
  /** Accepted, and unchanged since. */
  current: boolean;
};

/** POST /api/mobile/shifts/:id/book. Builds up to 1.0.4 send no body. */
export type BookInput = {
  /** They ticked "I have read and accept the site induction". */
  acceptSiteInduction?: boolean;
};

/** POST /api/mobile/shifts/:id/site-induction accepts it once signed up
 *  (a coordinator put them on, or it changed since). Returns MutationOk. */

/** GET /api/mobile/shifts?week=YYYY-MM-DD (any day in the week; defaults to
 *  this week). Monday to Friday. */
/** A training session the volunteer has booked into, shown beside their
 *  shifts. Tapping it opens the Training tab. */
export type BookedSession = {
  id: string;
  moduleName: string;
  /** The NZ calendar day it is on. */
  iso: string;
  /** "Wed 21 Oct, 10am - 11:30am" */
  whenLabel: string;
  /** "Wed 21 Oct, 10am" */
  startLabel: string;
  /** "10am - 11:30am" */
  timeLabel: string;
  location: string;
};

export type ShiftsWeek = {
  today: string;
  monday: string;
  /** `sessions` are the training sessions the volunteer is booked into. */
  days: { iso: string; away: boolean; shifts: ShiftSummary[]; sessions: BookedSession[] }[];
};

/** GET /api/mobile/shifts/:id returns ShiftDetail.
 *  POST /api/mobile/shifts/:id/book returns MutationOk.
 *  POST /api/mobile/assignments/:id/cancel returns MutationOk. */

/** GET /api/mobile/cover. Gaps in the next four weeks, soonest first,
 *  excluding shifts the volunteer was released from. */
export type CoverList = {
  today: string;
  shifts: ShiftSummary[];
};

// Home ----------------------------------------------------------------------

export type Tone = "good" | "warn" | "bad" | "info" | "neutral";

/** `target` is where tapping it goes; the Training tab when omitted. */
export type HomeAlert = { tone: "bad" | "warn" | "info"; title: string; text: string; target?: "training" | "induction" };

/** GET /api/mobile/home */
export type Home = {
  today: string;
  next: ShiftSummary | null;
  /** Shown instead of the next shift when nothing is booked. "harvest" is
   *  for harvest-only volunteers, who have no Shifts tab. */
  empty: { text: string; cta: string; target: "training" | "shifts" | "induction" | "harvest" };
  alert: HomeAlert | null;
  /** The gaps counted by the Cover badge, and the soonest of them. */
  cover: { count: number; next: { iso: string; name: string } | null };
  /** For harvest pool members: the next harvest they are on, else the
   *  soonest with a place left. `id` is the shift id. */
  harvest: { id: string; title: string; iso: string; going: boolean } | null;
  /** Training sessions the volunteer is booked into, soonest first. */
  sessions: BookedSession[];
  /** A harvest they lead that is on today or still has people to mark.
   *  Read from app 1.0.5. */
  leading: { id: string; name: string; iso: string; crewCount: number; toMark: number } | null;
  impact: {
    kgRescued: number;
    meals: number;
    co2Tonnes: number;
    co2Period: string;
    yearsRunning: number;
  };
};

// Training ------------------------------------------------------------------

export type ModuleSummary = {
  id: string;
  code: string;
  name: string;
  description: string;
  delivery: Delivery;
  validityMonths: number | null;
  mandatoryBeforeFirstShift: boolean;
  status: TrainingStatus;
  required: boolean;
  /** A coordinator marked it as not needed for this volunteer. `status` is
   *  COMPLETE so it counts as done; show it as not applicable. */
  notApplicable: boolean;
  completedISO: string | null;
  expiresISO: string | null;
  /** Days until expiry; negative when overdue; null when no expiry applies. */
  daysLeft: number | null;
  /** Why it cannot be done yet, in the volunteer's words: their induction
   *  is not finished, an earlier stage comes first, or it is still in
   *  development. Null when it can. */
  lockedReason: string | null;
  /** What `lockedReason` is about, for its button: the module is still in
   *  development, the induction comes first, or `after` does. */
  lockKind: "development" | "induction" | "after" | null;
  /** The earlier stage that must be done first (T1 before T2). */
  after: { code: string; name: string; online: boolean } | null;
};

export type TrainingSessionItem = {
  id: string;
  moduleId: string;
  moduleName: string;
  /** Pre-formatted NZ time, e.g. "Tue 6 Oct, 10:30am to 12pm". */
  whenLabel: string;
  startsAt: string;
  location: string;
  capacity: number;
  going: number;
  mine: "GOING" | "DECLINED" | null;
  /** The volunteer needs this module and it is not complete. False only for
   *  a session they booked and no longer need. */
  relevant: boolean;
  full: boolean;
  /** Why they cannot book in yet (see ModuleSummary.lockedReason). Null when
   *  they can, or are already going. */
  lockedReason: string | null;
};

/** GET /api/mobile/training */
export type TrainingOverview = {
  today: string;
  summary: {
    overdue: number;
    dueSoon: number;
    notStarted: number;
    required: number;
    /** Required modules Complete or Due soon. */
    current: number;
    compliant: boolean;
  };
  required: ModuleSummary[];
  notRequired: ModuleSummary[];
  /** Modules still in development for the volunteer's roles: shown as
   *  coming soon, never required. */
  comingSoon: ModuleSummary[];
  /** Sessions the volunteer still needs, plus any they booked and no longer need, soonest first. */
  sessions: TrainingSessionItem[];
  /** Training opens once induction is done. `toDo` says what is still
   *  needed, e.g. "your Ministry of Justice check and your signature on the
   *  Volunteer Agreement", for "Training opens once we have {toDo}." */
  induction: { complete: boolean; toDo: string };
};

/** GET /api/mobile/training/modules/:code. For an online module, the app
 *  locks the confirmation until `paragraphs` are read to the end and every
 *  link is opened (completionGate in @satisfy/core/training). */
export type TrainingModuleDetail = {
  today: string;
  module: ModuleSummary;
  paragraphs: string[];
  /** Videos (usually YouTube) or pages such as an MPI course, in order. */
  links: ModuleLink[];
};

/** POST /api/mobile/training/modules/:id/complete returns MutationOk.
 *  POST /api/mobile/training/sessions/:id/rsvp with RsvpInput returns MutationOk. */
export type RsvpInput = { going: boolean };

// Induction, agreements and resources ---------------------------------------
//
// Before training or shifts a volunteer may need a current Ministry of
// Justice check (which a coordinator records once they have seen it) and to
// accept the agreements for their roles: sign them, or for the job
// description, tick to say they have read and understood it. Resources
// (policies, guides and videos, the annual report) are there to look at
// whenever they like and are never ticked. Documents live in Google Drive:
// `viewUrl` is Google's viewer, to open in the in-app browser, else the link
// itself.

export type MojStatus = "NOT_REQUIRED" | "NEEDED" | "CURRENT" | "RENEWAL_DUE" | "EXPIRED";

export type DocumentItem = {
  id: string;
  /** Always AGREEMENT, except from the old /api/mobile/policies. */
  kind: "AGREEMENT" | "POLICY";
  /** Agreements: signed ("I agree"), or read and understood. */
  acceptance: DocumentAcceptance;
  title: string;
  summary: string;
  /** The current version. Send it back when signing or confirming. */
  version: number;
  /** When the current version was published, and what changed. */
  versionISO: string;
  versionNote: string | null;
  /** The document in Drive, or null when it is all in `paragraphs`. */
  url: string | null;
  viewUrl: string | null;
  /** Words shown with it, paragraphs in order. */
  paragraphs: string[];
  /** The latest version they signed or confirmed reading, and the day. */
  readVersion: number | null;
  readISO: string | null;
  /** An agreement to sign or read (again). */
  needsAction: boolean;
};

/** GET /api/mobile/induction */
export type InductionOverview = {
  today: string;
  complete: boolean;
  /** What is still needed, as a phrase for "we need {toDo}"; empty when
   *  complete. */
  toDo: string;
  moj: {
    status: MojStatus;
    /** Their roles need one. */
    required: boolean;
    checkedISO: string | null;
    renewsISO: string | null;
    /** Where to request your own check. */
    requestUrl: string;
    /** Who to send it to, or ask for a hand. */
    coordinatorEmail: string;
  };
  /** The agreements their roles need, signed or not. */
  agreements: DocumentItem[];
  /** Happy to appear in photos and videos; null until answered. Asked in the
   *  induction, never blocks anything, and can be changed at any time. */
  consent: { photo: boolean | null; video: boolean | null };
};

/** PUT /api/mobile/profile/consent with ConsentInput returns MutationOk. */
export type ConsentInput = { photo: boolean; video: boolean };

/** POST /api/mobile/induction/agreements returns MutationOk. Each agreement
 *  at the version the volunteer read; a newer version is refused. */
export type SignAgreementsInput = { agreements: { id: string; version: number }[] };

/** GET /api/mobile/agreements: the agreements for the volunteer's roles,
 *  signed or not. GET /api/mobile/agreements/:id returns DocumentItem. */
export type AgreementList = { agreements: DocumentItem[] };

export type ResourceItem = {
  id: string;
  /** Which section of Resources it sits in. */
  kind: ResourceKind;
  title: string;
  summary: string;
  /** The link as the coordinator gave it, and what to open in the in-app
   *  browser: Google's viewer for a Drive document, else the link itself. */
  url: string | null;
  viewUrl: string | null;
  /** What the link opens, for the button's wording; null without a link. */
  linkKind: LinkKind | null;
  /** Words shown with it, paragraphs in order. */
  paragraphs: string[];
  /** The day it was added, and whether that was in the last two weeks. */
  addedISO: string;
  isNew: boolean;
};

/** GET /api/mobile/resources: in section order (RESOURCE_KINDS), then the
 *  coordinator's order. GET /api/mobile/resources/:id returns ResourceItem. */
export type ResourceList = { resources: ResourceItem[] };

/** GET /api/mobile/policies: agreements and policies, for app builds up to
 *  1.0.3. Policies there never need action.
 *  GET /api/mobile/policies/:id returns DocumentItem. */
export type PolicyList = { documents: DocumentItem[] };

/** POST /api/mobile/policies/:id/acknowledge returns MutationOk. Kept for
 *  app builds up to 1.0.3; policies are no longer ticked. */
export type AcknowledgeInput = { version: number };

// Regular slot and absences -------------------------------------------------

/** GET /api/mobile/slot */
export type SlotOverview = {
  today: string;
  slots: { id: string; weekday: number; name: string; startTime: string; endTime: string }[];
  absences: {
    id: string;
    startISO: string;
    endISO: string;
    reason: AbsenceReason;
    note: string | null;
    releasedCount: number;
    removable: boolean;
  }[];
  /** Confirmed shifts in the next 90 days, to preview what an absence releases. */
  upcoming: { iso: string; name: string }[];
};

/** POST /api/mobile/absences returns MutationOk.
 *  DELETE /api/mobile/absences/:id returns MutationOk. */
export type AwayInput = {
  startDate: string;
  endDate: string;
  reason: AbsenceReason;
  note?: string;
};

// Harvest -------------------------------------------------------------------

/** GET /api/mobile/harvest. Harvests are ordinary shifts of kind HARVEST:
 *  book and cancel them with the shift endpoints. Joining the pool (the
 *  HARVEST role) brings in the harvest training, and harvest shifts stay
 *  BLOCKED until it is done. */
export type HarvestOverview = {
  today: string;
  inPool: boolean;
  poolCount: number;
  /** Modules harvests need, with this volunteer's status as if in the pool,
   *  so someone thinking of joining sees what it involves. */
  training: ModuleSummary[];
  /** Every harvest training module is Complete or Due soon. */
  trained: boolean;
  /** Published harvests from today on, soonest first. */
  harvests: ShiftSummary[];
};

/** PUT /api/mobile/harvest/pool with HarvestPoolInput returns MutationOk. */
export type HarvestPoolInput = { inPool: boolean };

// Profile -------------------------------------------------------------------

/** PATCH /api/mobile/profile returns MutationOk. Empty strings clear a field. */
export type ProfileInput = {
  phone: string;
  suburb: string;
  emergencyName: string;
  emergencyPhone: string;
  availabilityNote: string;
  lastMinuteOk: boolean;
};

/** POST /api/mobile/profile/role-request returns MutationOk. A request to
 *  change roles, or from a harvest-only volunteer to help regularly: the
 *  coordinators are emailed and nothing changes until one of them acts. */
export type RoleRequestInput = { message: string };

/** POST /api/mobile/profile/start-training is kept for app builds up to
 *  1.0.2 only: it sends a role request saying they would like to help
 *  regularly. */

// Sign-in and security -----------------------------------------------------

/** GET /api/mobile/security. Passwords and Google are managed on the
 *  website; passkeys can be added and removed here, since a phone's passkey
 *  has to be created on the phone. Apple can be connected here on iOS, and
 *  disconnected on any phone. */
export type SecurityOverview = {
  hasPassword: boolean;
  google: { email: string | null } | null;
  /** `email` is null when they hid it (an Apple relay address). */
  apple: { email: string | null } | null;
  /** Whether this server offers Sign in with Apple. */
  appleAvailable: boolean;
  passkeys: { id: string; name: string; addedLabel: string; lastUsedLabel: string | null }[];
  /** Whether this server can register passkeys for the app's platform. */
  passkeysAvailable: boolean;
  /** Sign-in and security on the website. */
  manageUrl: string;
};
/** DELETE /api/mobile/passkeys/:id returns MutationOk. */

/** POST /api/mobile/apple connects Apple to the signed-in volunteer from the
 *  iOS app's native sign-in; DELETE disconnects it. Both return MutationOk. */
export type AppleConnectInput = { identityToken: string; nonce: string };

/** DELETE /api/mobile/account deletes the signed-in volunteer's account, at
 *  once and for good: signed out everywhere, personal details removed, taken
 *  off upcoming shifts. Returns MutationOk; the token that made the request
 *  is gone, so the app forgets it. 422 for a coordinator or a demo persona. */

// Push notifications --------------------------------------------------------

/** POST /api/mobile/push-tokens registers this device; DELETE with the same
 *  body forgets it. Both return MutationOk. */
export type PushTokenInput = {
  token: string;
  platform: "ios" | "android";
  deviceName?: string;
};

/** The `data` on every push the server sends. `url` is a web app path such as
 *  "/app/shifts/abc"; the app maps it to its own screen. */
export type PushData = { url?: string; kind: string };

// Harvest attendance ---------------------------------------------------------
//
// A harvest's lead, and coordinators, see the crew with phone numbers and
// mark who turned up, from the day of the harvest until ATTENDANCE_DAYS_AFTER
// days later.

/** "before": the crew can be seen, not marked yet. "closed": too long ago;
 *  a coordinator changes it in the admin. */
export type AttendanceStage = "before" | "open" | "closed";

export type AttendanceShift = {
  id: string;
  name: string;
  iso: string;
  startTime: string;
  endTime: string;
  location: string;
  crewCount: number;
  /** On the crew and not marked yet. */
  toMark: number;
  /** The volunteer leads it (otherwise they see it as a coordinator). */
  leading: boolean;
  stage: AttendanceStage;
};

/** GET /api/mobile/attendance: soonest first, from a week ago to four weeks
 *  ahead. 404 for anyone who neither leads a harvest nor coordinates. */
export type AttendanceList = { today: string; shifts: AttendanceShift[] };

export type AttendancePerson = {
  assignmentId: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  status: "CONFIRMED" | "ATTENDED" | "NO_SHOW";
  /** Null when the harvest has no site induction. */
  siteInductionAccepted: boolean | null;
  isMe: boolean;
};

/** GET /api/mobile/attendance/:id. */
export type AttendanceDetail = AttendanceShift & {
  capacity: number;
  /** For coordinators: who leads it. */
  leadName: string | null;
  crew: AttendancePerson[];
};

/** POST /api/mobile/attendance/:id. CONFIRMED clears a mark. Returns
 *  MutationOk. */
export type AttendanceInput = { assignmentId: string; status: "ATTENDED" | "NO_SHOW" | "CONFIRMED" };
