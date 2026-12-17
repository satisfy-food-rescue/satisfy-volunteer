// The automatic messages. Each is a template: default wording with
// {placeholders}, written once here, and a builder that works out the values
// (dates, names, the sentence that depends on the case) and fills it in.
// Coordinators can replace the wording of any of them from Admin > Emails
// (EmailTemplate rows); queueEmail() swaps their wording in when the message
// is sent, using the values the builder recorded on the draft. Nothing here
// touches the database, so the seed and the server actions share one source
// of truth for what volunteers would receive.
//
// The text rules, for the defaults and for coordinators' wording alike:
// paragraphs are separated by a blank line, a single line break stays inside
// a paragraph, and a paragraph with an empty placeholder is left out, so a
// detail that is not there (no note, no phone number) takes its sentence
// with it.
import type { Channel, EmailKind } from "./domain";
import { formatDate, formatDay, formatDayLong, formatInstant, formatTimeRange } from "./dates";

export type EmailDraft = {
  kind: EmailKind;
  /** Defaults to EMAIL. A PUSH draft is a phone notification: the subject is
   *  the title and the preview is the one-line message. */
  channel?: Channel;
  subject: string;
  preview: string;
  body: string;
  ctaLabel?: string;
  ctaHref?: string;
  /** The template it came from and the values for its placeholders, so a
   *  coordinator's wording can replace the default when it is sent. */
  template?: { key: TemplateKey; values: Record<string, string> };
};

/** Who reads it, which also picks the email footer. */
export type TemplateAudience = "volunteer" | "coordinator" | "applicant";

/** The editable parts of a message. */
export type TemplateText = { subject: string; preview: string; body: string; ctaLabel?: string };

export type TemplateSpec = TemplateText & {
  key: string;
  kind: EmailKind;
  channel: Channel;
  /** What coordinators call it in the admin. */
  name: string;
  audience: TemplateAudience;
  /** When it is sent, for the admin. */
  when: string;
  /** Each placeholder and what it is filled with. */
  placeholders: Record<string, string>;
  /** Values for the admin preview. */
  sample: Record<string, string>;
};

const SIGN_OFF = "Ngā mihi nui,\nThe Satisfy volunteer team";
const COORDINATOR_SIGN_OFF = "Satisfy volunteer system";

/** Free text typed by the coordinator, ended like a sentence. */
export function sentence(text: string): string {
  return /[.!?]["')]?$/.test(text) ? text : `${text}.`;
}

const PLACEHOLDER = /\{(\w+)\}/g;

/** The placeholders a piece of text uses, in order, once each. */
export function placeholdersIn(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]!))];
}

function fillLine(text: string, values: Record<string, string>): string {
  return text.replace(PLACEHOLDER, (whole, name: string) => (name in values ? values[name]! : whole));
}

/** Fills a message body: paragraphs with an empty placeholder are left out. */
function fillBody(text: string, values: Record<string, string>): string {
  return text
    .split(/\r?\n\s*\r?\n/)
    .filter((p) => !placeholdersIn(p).some((name) => values[name] === ""))
    .map((p) => fillLine(p.trim(), values))
    .filter(Boolean)
    .join("\n\n");
}

/** The message a template's text makes with these values. */
export function renderText(text: TemplateText, values: Record<string, string>): TemplateText {
  return {
    subject: fillLine(text.subject, values).trim(),
    preview: fillLine(text.preview, values).trim(),
    body: fillBody(text.body, values),
    ...(text.ctaLabel ? { ctaLabel: fillLine(text.ctaLabel, values).trim() } : {}),
  };
}

function spec<const K extends string, const P extends string>(s: Omit<TemplateSpec, "key" | "placeholders" | "sample"> & { key: K; placeholders: Record<P, string>; sample: Record<P, string> }) {
  return s;
}

type Values<S extends { placeholders: Record<string, string> }> = Record<keyof S["placeholders"], string>;

/** Builds a draft from a template's default wording. `ctaHref` is where the
 *  button goes (sign-in links are added when sent, so they have none);
 *  `button: false` drops the button for this message. */
function build<S extends TemplateSpec>(s: S, values: Values<S>, extra: { kind?: EmailKind; ctaHref?: string; button?: boolean } = {}): EmailDraft {
  const text = renderText(s, values);
  const button = extra.button !== false && text.ctaLabel;
  return {
    kind: extra.kind ?? s.kind,
    ...(s.channel === "PUSH" ? { channel: "PUSH" as const } : {}),
    subject: text.subject,
    preview: text.preview,
    body: text.body,
    ...(button ? { ctaLabel: text.ctaLabel } : {}),
    ...(button && extra.ctaHref ? { ctaHref: extra.ctaHref } : {}),
    template: { key: s.key as TemplateKey, values },
  };
}

// Placeholder descriptions used by several templates.
const FIRST_NAME = "The volunteer's first name";
const SHIFT_NAME = "The shift, e.g. Warehouse sorting (AM)";
const DAY = "The day, e.g. Tue 3 Nov";
const LONG_DATE = "The date in full, e.g. Tuesday 3 November";
const TIME = "The time, e.g. 9am - 12pm";
const SAMPLE_SHIFT = { shiftName: "Warehouse sorting (AM)", day: "Tue 10 Nov", date: "Tuesday 10 November", time: "9am - 12pm" };

// ---------------------------------------------------------------------------
// Training
// ---------------------------------------------------------------------------

const TRAINING_DUE_SOON = spec({
  key: "training-due-soon",
  kind: "TRAINING_DUE_SOON",
  channel: "EMAIL",
  name: "Training due soon",
  audience: "volunteer",
  when: "30 days before a module they need runs out.",
  placeholders: { firstName: FIRST_NAME, moduleName: "The module", dueDay: DAY, dueDate: "The expiry date in full", daysLeft: "Days until it runs out", howToRefresh: "How to refresh it: online in the app, or at an in-person session", button: "Complete the refresher, or See training sessions" },
  sample: { firstName: "Margaret", moduleName: "Manual Handling", dueDay: "Fri 4 Dec", dueDate: "4 December 2026", daysLeft: "30", howToRefresh: "It is an online module, so you can read and confirm it in the app in about ten minutes.", button: "Complete the refresher" },
  subject: "{moduleName} refresher due {dueDay}",
  preview: "Your {moduleName} training expires in {daysLeft} days.",
  body: `Kia ora {firstName},\n\nYour {moduleName} training is due for a refresh on {dueDate}, which is {daysLeft} days away.\n\n{howToRefresh}\n\nKeeping this current means you can keep booking shifts without interruption. Thanks for helping keep everyone safe at the warehouse and on the road.\n\n${SIGN_OFF}`,
  ctaLabel: "{button}",
});

export function trainingDueSoon(p: { firstName: string; moduleName: string; expiresISO: string; daysLeft: number; online: boolean }): EmailDraft {
  return build(
    TRAINING_DUE_SOON,
    {
      firstName: p.firstName,
      moduleName: p.moduleName,
      dueDay: formatDay(p.expiresISO),
      dueDate: formatDate(p.expiresISO),
      daysLeft: String(p.daysLeft),
      howToRefresh: p.online ? "It is an online module, so you can read and confirm it in the app in about ten minutes." : "Book into the next in-person session from the Training tab in the app.",
      button: p.online ? "Complete the refresher" : "See training sessions",
    },
    { ctaHref: "/app/training" },
  );
}

const TRAINING_OVERDUE = spec({
  key: "training-overdue",
  kind: "TRAINING_OVERDUE",
  channel: "EMAIL",
  name: "Training overdue",
  audience: "volunteer",
  when: "When a module runs out, then weekly until it is refreshed.",
  placeholders: { firstName: FIRST_NAME, moduleName: "The module", expiredDate: "The date it ran out", blocks: "What it blocks: new shifts, or route shifts", howToRefresh: "How to refresh it: online in the app, or at an in-person session", button: "Complete it now, or Book a session" },
  sample: { firstName: "Tony", moduleName: "Manual Handling", expiredDate: "20 October 2026", blocks: "new shifts", howToRefresh: "This one is quick: open the Training tab, read the short refresher and tick the confirmation box. Your record updates straight away.", button: "Complete it now" },
  subject: "Action needed: {moduleName} refresher is overdue",
  preview: "{moduleName} expired on {expiredDate}.",
  body: `Kia ora {firstName},\n\nYour {moduleName} training expired on {expiredDate}. Until it is refreshed you will not be able to book {blocks}. Your existing regular slot is not affected.\n\n{howToRefresh}\n\nWe send this reminder weekly while the training is overdue.\n\n${SIGN_OFF}`,
  ctaLabel: "{button}",
});

// Employees do not book shifts or hold a regular slot, so theirs leaves out
// what an overdue module blocks.
const TRAINING_OVERDUE_STAFF = spec({
  key: "training-overdue-staff",
  kind: "TRAINING_OVERDUE",
  channel: "EMAIL",
  name: "Training overdue (employee)",
  audience: "volunteer",
  when: "When an employee's module runs out, then weekly until it is refreshed.",
  placeholders: { firstName: FIRST_NAME, moduleName: "The module", expiredDate: "The date it ran out", howToRefresh: "How to refresh it: online in the app, or at an in-person session", button: "Complete it now, or Book a session" },
  sample: { firstName: "Dave", moduleName: "Manual Handling", expiredDate: "20 October 2026", howToRefresh: "This one is quick: open the Training tab, read the short refresher and tick the confirmation box. Your record updates straight away.", button: "Complete it now" },
  subject: "Action needed: {moduleName} refresher is overdue",
  preview: "{moduleName} expired on {expiredDate}.",
  body: `Kia ora {firstName},\n\nYour {moduleName} training expired on {expiredDate}. Please refresh it so your record stays current.\n\n{howToRefresh}\n\nWe send this reminder weekly while the training is overdue.\n\n${SIGN_OFF}`,
  ctaLabel: "{button}",
});

export function trainingOverdue(p: { firstName: string; moduleName: string; expiredISO: string; online: boolean; blocks: string }): EmailDraft {
  return build(
    TRAINING_OVERDUE,
    {
      firstName: p.firstName,
      moduleName: p.moduleName,
      expiredDate: formatDate(p.expiredISO),
      blocks: p.blocks,
      howToRefresh: p.online
        ? "This one is quick: open the Training tab, read the short refresher and tick the confirmation box. Your record updates straight away."
        : "Please book into the next in-person session from the Training tab, or reply to this email and we will find a time that suits.",
      button: p.online ? "Complete it now" : "Book a session",
    },
    { ctaHref: "/app/training" },
  );
}

export function trainingOverdueStaff(p: { firstName: string; moduleName: string; expiredISO: string; online: boolean }): EmailDraft {
  return build(
    TRAINING_OVERDUE_STAFF,
    {
      firstName: p.firstName,
      moduleName: p.moduleName,
      expiredDate: formatDate(p.expiredISO),
      howToRefresh: p.online
        ? "This one is quick: open the Training tab, read the short refresher and tick the confirmation box. Your record updates straight away."
        : "Please book into the next in-person session from the Training tab, or reply to this email and we will find a time that suits.",
      button: p.online ? "Complete it now" : "Book a session",
    },
    { ctaHref: "/app/training" },
  );
}

const TRAINING_OVERDUE_COORDINATOR = spec({
  key: "training-overdue-coordinator",
  kind: "TRAINING_OVERDUE_COORDINATOR",
  channel: "EMAIL",
  name: "Training three weeks overdue",
  audience: "coordinator",
  when: "When a volunteer's training is three weeks overdue.",
  placeholders: { volunteerName: "The volunteer's full name", moduleName: "The module", expiredDate: "The date it ran out", phone: "Their phone number, when they have one" },
  sample: { volunteerName: "Tony Ratana", moduleName: "Manual Handling", expiredDate: "20 October 2026", phone: "021 555 0142" },
  subject: "{volunteerName}: {moduleName} three weeks overdue",
  preview: "Expired {expiredDate}. Weekly reminders have not worked yet.",
  body: `{volunteerName}'s {moduleName} training expired on {expiredDate} and is still not refreshed after three weekly reminders.\n\nUntil it is done they cannot book the shifts it covers. Their regular slot is not affected. A quick call usually sorts it.\n\nTheir phone: {phone}\n\n${COORDINATOR_SIGN_OFF}`,
  ctaLabel: "Open their profile",
});

export function trainingOverdueCoordinator(p: { volunteerName: string; volunteerId: string; moduleName: string; expiredISO: string; phone: string | null }): EmailDraft {
  return build(
    TRAINING_OVERDUE_COORDINATOR,
    { volunteerName: p.volunteerName, moduleName: p.moduleName, expiredDate: formatDate(p.expiredISO), phone: p.phone ?? "" },
    { ctaHref: `/admin/volunteers/${p.volunteerId}` },
  );
}

const TRAINING_COMPLETED = spec({
  key: "training-completed",
  kind: "TRAINING_COMPLETED",
  channel: "EMAIL",
  name: "Training completed",
  audience: "volunteer",
  when: "When they complete a module, or you record it for them.",
  placeholders: { firstName: FIRST_NAME, moduleName: "The module", completedWhen: "today, or as of the date it happened", nextRefresher: "When the next refresher is due, or that none is needed", expiryNote: "The sentence about expiry" },
  sample: { firstName: "Jess", moduleName: "Manual Handling", completedWhen: "today", nextRefresher: "Next refresher due 5 November 2027.", expiryNote: "Your next refresher will be due on 5 November 2027. We will remind you 30 days beforehand." },
  subject: "{moduleName} recorded as complete",
  preview: "{nextRefresher}",
  body: `Kia ora {firstName},\n\nYour {moduleName} training has been recorded as complete {completedWhen}.\n\n{expiryNote}\n\n${SIGN_OFF}`,
  ctaLabel: "View my training",
});

export function trainingCompleted(p: { firstName: string; moduleName: string; /** Omitted when completed today. */ completedISO?: string; expiresISO: string | null }): EmailDraft {
  return build(
    TRAINING_COMPLETED,
    {
      firstName: p.firstName,
      moduleName: p.moduleName,
      completedWhen: p.completedISO ? `as of ${formatDate(p.completedISO)}` : "today",
      nextRefresher: p.expiresISO ? `Next refresher due ${formatDate(p.expiresISO)}.` : "No refresher needed.",
      expiryNote: p.expiresISO ? `Your next refresher will be due on ${formatDate(p.expiresISO)}. We will remind you 30 days beforehand.` : "This module does not expire.",
    },
    { ctaHref: "/app/training" },
  );
}

const SESSION_CONFIRMED = spec({
  key: "session-confirmed",
  kind: "SESSION_CONFIRMED",
  channel: "EMAIL",
  name: "Training session booked",
  audience: "volunteer",
  when: "When they book into a training session.",
  placeholders: { firstName: FIRST_NAME, moduleName: "The module", when: "The day and time", location: "Where it is" },
  sample: { firstName: "Jess", moduleName: "Route and Vehicle Safety", when: "Thu 12 Nov, 10:30am", location: "Satisfy warehouse, Rangiora" },
  subject: "You are booked: {moduleName}, {when}",
  preview: "At {location}.",
  body: `Kia ora {firstName},\n\nYou are booked into the {moduleName} session on {when} at {location}.\n\nAttendance is marked by the coordinator on the day and your training record updates automatically.\n\n${SIGN_OFF}`,
  ctaLabel: "View my training",
});

export function sessionConfirmed(p: { firstName: string; moduleName: string; startsAt: Date; location: string }): EmailDraft {
  return build(SESSION_CONFIRMED, { firstName: p.firstName, moduleName: p.moduleName, when: formatInstant(p.startsAt), location: p.location }, { ctaHref: "/app/training" });
}

const SESSION_CHANGED = spec({
  key: "session-changed",
  kind: "SESSION_CHANGED",
  channel: "EMAIL",
  name: "Training session changed",
  audience: "volunteer",
  when: "When you change the time or place of a session they are booked into.",
  placeholders: { firstName: FIRST_NAME, moduleName: "The module", when: "The new day and time", location: "Where it is now", changedBy: "Your first name" },
  sample: { firstName: "Jess", moduleName: "T2 Sorting", when: "Fri 13 Nov, 10:30am", location: "Satisfy warehouse, Rangiora", changedBy: "Phillipa" },
  subject: "{moduleName} has moved: now {when}",
  preview: "At {location}.",
  body: `Kia ora {firstName},\n\n{changedBy} has changed the {moduleName} session you are booked into. It is now on {when} at {location}.\n\nYou are still booked in. If the new time does not suit, let us know from your training page so the place can go to someone else.\n\n${SIGN_OFF}`,
  ctaLabel: "View my training",
});

export function sessionChanged(p: { firstName: string; moduleName: string; startsAt: Date; location: string; changedBy: string }): EmailDraft {
  return build(SESSION_CHANGED, { firstName: p.firstName, moduleName: p.moduleName, when: formatInstant(p.startsAt), location: p.location, changedBy: p.changedBy }, { ctaHref: "/app/training" });
}

const SESSION_CANCELLED = spec({
  key: "session-cancelled",
  kind: "SESSION_CANCELLED",
  channel: "EMAIL",
  name: "Training session cancelled",
  audience: "volunteer",
  when: "When you cancel a session they are booked into.",
  placeholders: { firstName: FIRST_NAME, moduleName: "The module", when: "The day and time it was", cancelledBy: "Your first name", reason: "Your note, if you wrote one" },
  sample: { firstName: "Jess", moduleName: "T2 Sorting", when: "Fri 13 Nov, 10:30am", cancelledBy: "Phillipa", reason: "The trainer is unwell." },
  subject: "{moduleName} on {when} is cancelled",
  preview: "Please do not come in for it.",
  body: `Kia ora {firstName},\n\nSorry to say the {moduleName} session on {when} has been cancelled, so please do not come in for it.\n\nA note from {cancelledBy}: {reason}\n\nWhen another session is scheduled, you can book it from your training page.\n\n${SIGN_OFF}`,
  ctaLabel: "View my training",
});

export function sessionCancelled(p: { firstName: string; moduleName: string; startsAt: Date; cancelledBy: string; reason: string | null }): EmailDraft {
  return build(SESSION_CANCELLED, { firstName: p.firstName, moduleName: p.moduleName, when: formatInstant(p.startsAt), cancelledBy: p.cancelledBy, reason: p.reason ? sentence(p.reason) : "" }, { ctaHref: "/app/training" });
}

const INITIAL_VISIT_BOOKED = spec({
  key: "initial-visit-booked",
  kind: "SESSION_CONFIRMED",
  channel: "EMAIL",
  name: "Initial visit booked",
  audience: "volunteer",
  when: "When you book someone's initial visit for them, from their profile.",
  placeholders: { firstName: FIRST_NAME, when: "The day and time", location: "Where it is", bookedBy: "Your first name" },
  sample: { firstName: "Jess", when: "Mon 9 Nov, 10am", location: "Satisfy warehouse, Rangiora", bookedBy: "Phillipa" },
  subject: "Your initial visit: {when}",
  preview: "At {location}.",
  body: `Kia ora {firstName},\n\n{bookedBy} has booked your initial visit to Satisfy for {when} at {location}.\n\nWe will show you around the warehouse, go through health and safety, and answer any questions. Wear closed-toe shoes and bring a warm layer. If the time no longer suits, reply to this email and we will find another.\n\n${SIGN_OFF}`,
  ctaLabel: "View my training",
});

export function initialVisitBooked(p: { firstName: string; startsAt: Date; location: string; bookedBy: string }): EmailDraft {
  return build(INITIAL_VISIT_BOOKED, { firstName: p.firstName, when: formatInstant(p.startsAt), location: p.location, bookedBy: p.bookedBy }, { ctaHref: "/app/training" });
}

// ---------------------------------------------------------------------------
// Induction: Ministry of Justice check, agreements and policies
// ---------------------------------------------------------------------------

const MOJ_CHECK_RECORDED = spec({
  key: "moj-check-recorded",
  kind: "MOJ_CHECK_RECORDED",
  channel: "EMAIL",
  name: "Ministry of Justice check recorded",
  audience: "volunteer",
  when: "When you record a volunteer's Ministry of Justice check.",
  placeholders: { firstName: FIRST_NAME, checkedDate: "The date on the check", renewalDate: "When it needs renewing, three years on", nextStep: "What they can do next" },
  sample: { firstName: "Jess", checkedDate: "2 November 2026", renewalDate: "2 November 2029", nextStep: "Your induction is complete, so you can start your training." },
  subject: "Your Ministry of Justice check is recorded",
  preview: "Thanks. It is valid until {renewalDate}.",
  body: `Kia ora {firstName},\n\nThanks for sending your Ministry of Justice check. We have recorded it, dated {checkedDate}. It needs renewing every three years, so we will remind you before {renewalDate}.\n\n{nextStep}\n\n${SIGN_OFF}`,
  ctaLabel: "Open the volunteer app",
});

export function mojCheckRecorded(p: { firstName: string; checkedISO: string; renewsISO: string; inductionComplete: boolean }): EmailDraft {
  return build(
    MOJ_CHECK_RECORDED,
    {
      firstName: p.firstName,
      checkedDate: formatDate(p.checkedISO),
      renewalDate: formatDate(p.renewsISO),
      nextStep: p.inductionComplete ? "Your induction is complete, so you can start your training." : "There is a little more to do before your training: open the app to see what is left.",
    },
    { ctaHref: "/app/induction" },
  );
}

const MOJ_RENEWAL_DUE = spec({
  key: "moj-renewal-due",
  kind: "MOJ_CHECK_RENEWAL",
  channel: "EMAIL",
  name: "Ministry of Justice check due for renewal",
  audience: "volunteer",
  when: "60 days before their check is three years old.",
  placeholders: { firstName: FIRST_NAME, renewalDate: "When it needs renewing", checkUrl: "The Ministry's page for requesting your own check" },
  sample: { firstName: "Margaret", renewalDate: "4 January 2027", checkUrl: "https://www.justice.govt.nz/criminal-records/get-your-own/" },
  subject: "Time to renew your Ministry of Justice check",
  preview: "Your check needs renewing by {renewalDate}.",
  body: `Kia ora {firstName},\n\nYour Ministry of Justice check is three years old on {renewalDate}, so it is time to request a new one. It is free, done online, and the Ministry can take up to 20 working days to send it back, so it is worth starting now.\n\nRequest it at {checkUrl} and forward the result to us when it arrives.\n\nNo computer or scanner? That is fine: talk to the volunteer coordinator and we will do it together.\n\n${SIGN_OFF}`,
  ctaLabel: "How to renew it",
});

export function mojRenewalDue(p: { firstName: string; renewsISO: string; checkUrl: string }): EmailDraft {
  return build(MOJ_RENEWAL_DUE, { firstName: p.firstName, renewalDate: formatDate(p.renewsISO), checkUrl: p.checkUrl }, { ctaHref: "/app/induction" });
}

const MOJ_EXPIRED = spec({
  key: "moj-expired",
  kind: "MOJ_CHECK_RENEWAL",
  channel: "EMAIL",
  name: "Ministry of Justice check expired",
  audience: "volunteer",
  when: "When their check turns three years old without a new one.",
  placeholders: { firstName: FIRST_NAME, renewalDate: "When it ran out", checkUrl: "The Ministry's page for requesting your own check" },
  sample: { firstName: "Margaret", renewalDate: "4 November 2026", checkUrl: "https://www.justice.govt.nz/criminal-records/get-your-own/" },
  subject: "Action needed: your Ministry of Justice check has run out",
  preview: "Your check ran out on {renewalDate}.",
  body: `Kia ora {firstName},\n\nYour Ministry of Justice check ran out on {renewalDate}. Until we have a new one you will not be able to book new shifts. Your existing regular slot is not affected.\n\nRequest it at {checkUrl} and forward the result to us when it arrives.\n\nNo computer or scanner? That is fine: talk to the volunteer coordinator and we will do it together.\n\n${SIGN_OFF}`,
  ctaLabel: "How to renew it",
});

export function mojExpired(p: { firstName: string; renewsISO: string; checkUrl: string }): EmailDraft {
  return build(MOJ_EXPIRED, { firstName: p.firstName, renewalDate: formatDate(p.renewsISO), checkUrl: p.checkUrl }, { ctaHref: "/app/induction" });
}

const MOJ_RENEWAL_COORDINATOR = spec({
  key: "moj-renewal-coordinator",
  kind: "MOJ_CHECK_RENEWAL_COORDINATOR",
  channel: "EMAIL",
  name: "Ministry of Justice check due (to you)",
  audience: "coordinator",
  when: "60 days before a volunteer's check is three years old, and again if it runs out.",
  placeholders: { volunteerName: "The volunteer's full name", status: "due for renewal on a date, or ran out on a date", phone: "Their phone number, when they have one" },
  sample: { volunteerName: "Margaret Fairweather", status: "is due for renewal on 4 January 2027", phone: "021 555 0101" },
  subject: "{volunteerName}: Ministry of Justice check renewal",
  preview: "Their check {status}.",
  body: `{volunteerName}'s Ministry of Justice check {status}. They have been emailed how to request a new one.\n\nWhen it arrives, record the new date on their profile. Some volunteers need a hand with the online form or scanning: a quick call helps.\n\nTheir phone: {phone}\n\n${COORDINATOR_SIGN_OFF}`,
  ctaLabel: "Open their profile",
});

export function mojRenewalCoordinator(p: { volunteerName: string; volunteerId: string; renewsISO: string; expired: boolean; phone: string | null }): EmailDraft {
  return build(
    MOJ_RENEWAL_COORDINATOR,
    { volunteerName: p.volunteerName, status: p.expired ? `ran out on ${formatDate(p.renewsISO)}` : `is due for renewal on ${formatDate(p.renewsISO)}`, phone: p.phone ?? "" },
    { ctaHref: `/admin/volunteers/${p.volunteerId}` },
  );
}

const DOCUMENT_PLACEHOLDERS = {
  firstName: FIRST_NAME,
  title: "The document's title",
  note: "What changed, as you wrote it when publishing",
  by: "When it is needed: before their next booking, or by the end of the grace period you gave",
  deadline: "What happens until then: new bookings stop until they do it, or carry on as normal until the date",
};

/** When an agreement is needed, and what happens until then. */
function deadlineValues(dueISO: string | null) {
  return dueISO
    ? { by: `by ${formatDate(dueISO)}`, deadline: "Your bookings and regular slot carry on as normal until then." }
    : { by: "before your next booking", deadline: "Until you do, you will not be able to book new shifts. Your existing regular slot is not affected." };
}

const AGREEMENT_UPDATED = spec({
  key: "agreement-updated",
  kind: "DOCUMENT_UPDATED",
  channel: "EMAIL",
  name: "Agreement to sign",
  audience: "volunteer",
  when: "When you add an agreement or publish a new version, and choose to tell volunteers.",
  placeholders: DOCUMENT_PLACEHOLDERS,
  sample: { firstName: "Margaret", title: "Volunteer Agreement", note: "We have added a section on photos at events.", ...deadlineValues("2027-02-10") },
  subject: "Please sign: {title}",
  preview: "Sign it in the app {by}.",
  body: `Kia ora {firstName},\n\nWe have published the latest {title}.\n\n{note}\n\nPlease read it and sign it in the volunteer app {by}. {deadline}\n\n${SIGN_OFF}`,
  ctaLabel: "Read and sign",
});

const AGREEMENT_UPDATED_PUSH = spec({
  key: "agreement-updated-push",
  kind: "DOCUMENT_UPDATED",
  channel: "PUSH",
  name: "Agreement to sign (push)",
  audience: "volunteer",
  when: "With the email, to volunteers with the app on their phone.",
  placeholders: DOCUMENT_PLACEHOLDERS,
  sample: AGREEMENT_UPDATED.sample,
  subject: "Please sign: {title}",
  preview: "Sign it in the app {by}.",
  body: "We have published the latest {title}. Please read it and sign it in the app {by}.\n\n{note}",
  ctaLabel: "Read and sign",
});

const INDUCTION_READ_UPDATED = spec({
  key: "induction-read-updated",
  kind: "DOCUMENT_UPDATED",
  channel: "EMAIL",
  name: "Induction document to read",
  audience: "volunteer",
  when: "When you add a read-and-understood agreement, such as the job description, or publish a new version, and choose to tell volunteers.",
  placeholders: DOCUMENT_PLACEHOLDERS,
  sample: { firstName: "Margaret", title: "Volunteer Job Description", note: "We have added what to expect on a driver help shift.", ...deadlineValues("2027-02-10") },
  subject: "Please read: {title}",
  preview: "Read it in the app {by}.",
  body: `Kia ora {firstName},\n\nWe have published the latest {title}.\n\n{note}\n\nPlease read it in the volunteer app and tick to say you have read and understood it, {by}. {deadline}\n\n${SIGN_OFF}`,
  ctaLabel: "Read it now",
});

const INDUCTION_READ_UPDATED_PUSH = spec({
  key: "induction-read-updated-push",
  kind: "DOCUMENT_UPDATED",
  channel: "PUSH",
  name: "Induction document to read (push)",
  audience: "volunteer",
  when: "With the email, to volunteers with the app on their phone.",
  placeholders: DOCUMENT_PLACEHOLDERS,
  sample: INDUCTION_READ_UPDATED.sample,
  subject: "Please read: {title}",
  preview: "Read it in the app {by}.",
  body: "We have published the latest {title}. Please read it in the app and tick to say you have read and understood it, {by}.\n\n{note}",
  ctaLabel: "Read it now",
});

/** An agreement accepted during induction: signed, or read and understood.
 *  `dueISO`: the end of the grace period they have, else they need it
 *  before their next booking. */
type DocumentUpdatedParams = { firstName: string; title: string; note: string | null; as: "sign" | "read"; dueISO?: string | null };

const documentValues = (p: DocumentUpdatedParams) => ({ firstName: p.firstName, title: p.title, note: p.note ? sentence(p.note) : "", ...deadlineValues(p.dueISO ?? null) });

export function documentUpdated(p: DocumentUpdatedParams): EmailDraft {
  return build(p.as === "sign" ? AGREEMENT_UPDATED : INDUCTION_READ_UPDATED, documentValues(p), { ctaHref: "/app/induction" });
}

export function documentUpdatedPush(p: DocumentUpdatedParams): EmailDraft {
  return build(p.as === "sign" ? AGREEMENT_UPDATED_PUSH : INDUCTION_READ_UPDATED_PUSH, documentValues(p), { ctaHref: "/app/induction" });
}

const RESOURCE_PLACEHOLDERS = { firstName: FIRST_NAME, title: "The resource's title", summary: "Its one-line summary" };

const RESOURCE_ADDED = spec({
  key: "resource-added",
  kind: "RESOURCE_ADDED",
  channel: "EMAIL",
  name: "New resource",
  audience: "volunteer",
  when: "When you add a resource and choose to tell volunteers, to those without the app on their phone.",
  placeholders: RESOURCE_PLACEHOLDERS,
  sample: { firstName: "Margaret", title: "How to book and swap shifts (video)", summary: "A two-minute walk-through of the volunteer app." },
  subject: "New in Resources: {title}",
  preview: "{summary}",
  body: `Kia ora {firstName},\n\nWe have added {title} to Resources in the volunteer app.\n\n{summary}\n\nHave a look when you have a moment. Nothing to sign or tick.\n\n${SIGN_OFF}`,
  ctaLabel: "Have a look",
});

const RESOURCE_ADDED_PUSH = spec({
  key: "resource-added-push",
  kind: "RESOURCE_ADDED",
  channel: "PUSH",
  name: "New resource (push)",
  audience: "volunteer",
  when: "Instead of the email, to volunteers with the app on their phone.",
  placeholders: RESOURCE_PLACEHOLDERS,
  sample: RESOURCE_ADDED.sample,
  subject: "New in Resources: {title}",
  preview: "{summary}",
  body: "{summary} Tap to have a look.",
  ctaLabel: "Have a look",
});

type ResourceAddedParams = { firstName: string; title: string; summary: string; documentId: string };

export function resourceAdded(p: ResourceAddedParams): EmailDraft {
  return build(RESOURCE_ADDED, { firstName: p.firstName, title: p.title, summary: sentence(p.summary) }, { ctaHref: `/app/resources/${p.documentId}` });
}

export function resourceAddedPush(p: ResourceAddedParams): EmailDraft {
  return build(RESOURCE_ADDED_PUSH, { firstName: p.firstName, title: p.title, summary: sentence(p.summary) }, { ctaHref: `/app/resources/${p.documentId}` });
}

// ---------------------------------------------------------------------------
// Shifts
// ---------------------------------------------------------------------------

const SHIFT_REMINDER = spec({
  key: "shift-reminder",
  kind: "SHIFT_REMINDER",
  channel: "EMAIL",
  name: "Shift reminder",
  audience: "volunteer",
  when: "4pm the day before each shift.",
  placeholders: { firstName: FIRST_NAME, shiftName: SHIFT_NAME, day: DAY, date: LONG_DATE, time: TIME, place: "Where it is" },
  sample: { firstName: "Margaret", ...SAMPLE_SHIFT, place: "Satisfy warehouse, Rangiora" },
  subject: "Reminder: {shiftName} tomorrow, {time}",
  preview: "See you {day} at {place}.",
  body: `Kia ora {firstName},\n\nA quick reminder that you are on {shiftName} tomorrow, {date}, {time} at {place}.\n\nWear closed-toe shoes and bring a warm layer. If you can no longer make it, mark yourself away in the app so the shift shows as needing cover.\n\n${SIGN_OFF}`,
  ctaLabel: "View shift",
});

export function shiftReminder(p: { firstName: string; shiftName: string; dateISO: string; start: string; end: string; shiftId: string; where: string }): EmailDraft {
  return build(
    SHIFT_REMINDER,
    { firstName: p.firstName, shiftName: p.shiftName, day: formatDay(p.dateISO), date: formatDayLong(p.dateISO), time: formatTimeRange(p.start, p.end), place: p.where },
    { ctaHref: `/app/shifts/${p.shiftId}` },
  );
}

const SHIFT_REMINDER_PUSH = spec({
  key: "shift-reminder-push",
  kind: "SHIFT_REMINDER",
  channel: "PUSH",
  name: "Shift reminder (push notification)",
  audience: "volunteer",
  when: "4pm the day before each shift, beside the email, for volunteers using the app.",
  placeholders: { shiftName: SHIFT_NAME, time: TIME, place: "Where it is" },
  sample: { shiftName: "Apple picking", time: "9am - 12pm", place: "Loburn orchard" },
  subject: "Tomorrow: {shiftName}",
  preview: "{time} at {place}. See you there.",
  body: "You are on {shiftName} tomorrow, {time} at {place}. If you can no longer make it, let us know in the app.",
});

export function shiftReminderPush(p: { shiftName: string; start: string; end: string; shiftId: string; where: string }): EmailDraft {
  return build(SHIFT_REMINDER_PUSH, { shiftName: p.shiftName, time: formatTimeRange(p.start, p.end), place: p.where }, { ctaHref: `/app/shifts/${p.shiftId}` });
}

const ABSENCE_CONFIRMED = spec({
  key: "absence-confirmed",
  kind: "ABSENCE_CONFIRMED",
  channel: "EMAIL",
  name: "Absence confirmed",
  audience: "volunteer",
  when: "When they mark themselves away, or you record it for them.",
  placeholders: { firstName: FIRST_NAME, dates: "The day or days away", reason: "holiday, sick or other", releasedCount: "How many shifts were released", released: "The sentence about released shifts", closing: "Get well soon, or Enjoy the break" },
  sample: { firstName: "Margaret", dates: "Tue 10 Nov to Fri 13 Nov", reason: "holiday", releasedCount: "2", released: "2 of your regular shifts have been released so other volunteers can cover.", closing: "Enjoy the break." },
  subject: "You are marked away {dates}",
  preview: "{releasedCount} of your shifts have been released for cover.",
  body: `Kia ora {firstName},\n\nWe have you marked away ({reason}) {dates}. {released}\n\nYour regular slot picks up again automatically when you are back. If your plans change, you can shorten or remove the absence in the app.\n\n{closing}\n\n${SIGN_OFF}`,
  ctaLabel: "View my slot",
});

export function absenceConfirmed(p: { firstName: string; startISO: string; endISO: string; reasonLabel: string; releasedCount: number }): EmailDraft {
  return build(
    ABSENCE_CONFIRMED,
    {
      firstName: p.firstName,
      dates: p.startISO === p.endISO ? formatDayLong(p.startISO) : `${formatDay(p.startISO)} to ${formatDay(p.endISO)}`,
      reason: p.reasonLabel.toLowerCase(),
      releasedCount: String(p.releasedCount),
      released: p.releasedCount === 0 ? "None of your regular shifts fall in that period." : `${p.releasedCount} of your regular ${p.releasedCount === 1 ? "shift has" : "shifts have"} been released so other volunteers can cover.`,
      closing: p.reasonLabel === "Sick" ? "Look after yourself and get well soon." : "Enjoy the break.",
    },
    { ctaHref: "/app/slot" },
  );
}

const COVER_CONFIRMED = spec({
  key: "cover-confirmed",
  kind: "COVER_CONFIRMED",
  channel: "EMAIL",
  name: "Cover confirmed",
  audience: "volunteer",
  when: "When they take a shift that needed cover.",
  placeholders: { firstName: FIRST_NAME, shiftName: SHIFT_NAME, day: DAY, date: LONG_DATE, time: TIME },
  sample: { firstName: "Tony", ...SAMPLE_SHIFT },
  subject: "Thanks for covering {shiftName} on {day}",
  preview: "You are confirmed {time}.",
  body: `Kia ora {firstName},\n\nKa pai, you are confirmed to cover {shiftName} on {date}, {time}.\n\nStepping in when someone is away is what keeps the kai moving. Thank you.\n\n${SIGN_OFF}`,
  ctaLabel: "View shift",
});

export function coverConfirmed(p: { firstName: string; shiftName: string; dateISO: string; start: string; end: string; shiftId: string }): EmailDraft {
  return build(
    COVER_CONFIRMED,
    { firstName: p.firstName, shiftName: p.shiftName, day: formatDay(p.dateISO), date: formatDayLong(p.dateISO), time: formatTimeRange(p.start, p.end) },
    { ctaHref: `/app/shifts/${p.shiftId}` },
  );
}

type ShiftCancelledParams = {
  firstName: string;
  shiftName: string;
  dateISO: string;
  start: string;
  end: string;
  shiftId: string;
  /** Their regular weekly slot, so the email can say the slot carries on. */
  regular: boolean;
  /** The coordinator's first name. */
  cancelledBy: string;
  reason?: string;
};

const CANCELLED_PLACEHOLDERS = { firstName: FIRST_NAME, shiftName: SHIFT_NAME, day: DAY, date: LONG_DATE, time: TIME, cancelledBy: "Your first name", reason: "Your reason, when you gave one", afterNote: "That their regular slot carries on, or that other shifts may be open" };
const CANCELLED_SAMPLE = { firstName: "Margaret", ...SAMPLE_SHIFT, cancelledBy: "Phillipa", reason: "The chiller is being repaired.", afterNote: "This only affects this one shift. Your regular weekly slot carries on as usual." };

const SHIFT_CANCELLED = spec({
  key: "shift-cancelled",
  kind: "SHIFT_CANCELLED",
  channel: "EMAIL",
  name: "Shift cancelled",
  audience: "volunteer",
  when: "When you cancel a shift they are booked on.",
  placeholders: CANCELLED_PLACEHOLDERS,
  sample: CANCELLED_SAMPLE,
  subject: "{shiftName} on {day} is cancelled",
  preview: "Your {time} shift is not going ahead. Please do not come in.",
  body: `Kia ora {firstName},\n\nSorry to say {shiftName} on {date}, {time}, has been cancelled, so please do not come in.\n\nA note from {cancelledBy}: {reason}\n\n{afterNote}\n\nThanks for being ready to help, and sorry for the change of plans.\n\n${SIGN_OFF}`,
  ctaLabel: "See other shifts",
});

const SHIFT_CANCELLED_PUSH = spec({
  key: "shift-cancelled-push",
  kind: "SHIFT_CANCELLED",
  channel: "PUSH",
  name: "Shift cancelled (push)",
  audience: "volunteer",
  when: "With the email, to volunteers with the app on their phone.",
  placeholders: CANCELLED_PLACEHOLDERS,
  sample: CANCELLED_SAMPLE,
  subject: "Shift cancelled: {day}",
  preview: "{shiftName}, {time} is not going ahead. Please do not come in.",
  body: "{shiftName} on {date}, {time} is not going ahead. Please do not come in.\n\nA note from {cancelledBy}: {reason}",
  ctaLabel: "Open the shift",
});

function cancelledValues(p: ShiftCancelledParams) {
  return {
    firstName: p.firstName,
    shiftName: p.shiftName,
    day: formatDay(p.dateISO),
    date: formatDayLong(p.dateISO),
    time: formatTimeRange(p.start, p.end),
    cancelledBy: p.cancelledBy,
    reason: p.reason ? sentence(p.reason) : "",
    afterNote: p.regular ? "This only affects this one shift. Your regular weekly slot carries on as usual." : "If you would still like to help this week, there may be other shifts open in the app.",
  };
}

/** Sent to everyone booked on a shift the coordinator cancels, alongside
 *  shiftCancelledPush. The email reaches volunteers without the app and
 *  carries the coordinator's reason. */
export function shiftCancelled(p: ShiftCancelledParams): EmailDraft {
  return build(SHIFT_CANCELLED, cancelledValues(p), { ctaHref: "/app/shifts" });
}

export function shiftCancelledPush(p: ShiftCancelledParams): EmailDraft {
  return build(SHIFT_CANCELLED_PUSH, cancelledValues(p), { ctaHref: `/app/shifts/${p.shiftId}` });
}

type ShiftCalloutParams = {
  firstName: string;
  /** "Harvest" for the harvest pool, else the shift type, e.g. "Driver help". */
  kindLabel: string;
  harvest: boolean;
  name: string;
  dateISO: string;
  start: string;
  end: string;
  location: string;
  notes: string | null;
  spotsLeft: number;
  shiftId: string;
};

const CALLOUT_PLACEHOLDERS = { firstName: FIRST_NAME, name: "The shift's title, e.g. Apple picking", kind: "The kind of shift, e.g. driver help", day: DAY, date: LONG_DATE, time: TIME, location: "Where it is", notes: "Your notes for volunteers, when there are some", places: "Places left, e.g. 3 places" };
const CALLOUT_SAMPLE = { firstName: "Margaret", name: "Apple picking", kind: "harvest", day: "Sat 14 Nov", date: "Saturday 14 November", time: "9am - 12pm", location: "Loburn orchard, 112 Hodgsons Road", notes: "Park by the shed.", places: "6 places" };

const HARVEST_CALLOUT = spec({
  key: "harvest-callout",
  kind: "HARVEST_CALLOUT",
  channel: "EMAIL",
  name: "Harvest callout",
  audience: "volunteer",
  when: "When you publish a harvest with a callout, to the whole harvest pool.",
  placeholders: CALLOUT_PLACEHOLDERS,
  sample: CALLOUT_SAMPLE,
  subject: "Harvest: {name}, {day}",
  preview: "{time} at {location}. {places} to fill.",
  body: `Kia ora {firstName},\n\nWe have a harvest on and would love your help: {name} on {date}, {time}, at {location}.\n\n{notes}\n\nBring a hat, sunscreen and water. If it is your first harvest, we will run through a short induction on the day. Harvest training needs to be done in the app before you can sign up.\n\nPlaces go to whoever signs up first. If it is not for you this time, no need to reply.\n\n${SIGN_OFF}`,
  ctaLabel: "Sign up",
});

const HARVEST_CALLOUT_PUSH = spec({
  key: "harvest-callout-push",
  kind: "HARVEST_CALLOUT",
  channel: "PUSH",
  name: "Harvest callout (push)",
  audience: "volunteer",
  when: "With the email, to harvest pool members with the app on their phone.",
  placeholders: CALLOUT_PLACEHOLDERS,
  sample: CALLOUT_SAMPLE,
  subject: "Harvest: {day}",
  preview: "{name}, {time} at {location}. Tap to sign up.",
  body: "{name} on {date}, {time} at {location}. Tap to sign up.",
  ctaLabel: "Open the shift",
});

const SHIFT_PUBLISHED = spec({
  key: "shift-published",
  kind: "SHIFT_PUBLISHED",
  channel: "EMAIL",
  name: "New shift callout",
  audience: "volunteer",
  when: "When you publish a one-off shift with a callout, to everyone with the role.",
  placeholders: CALLOUT_PLACEHOLDERS,
  sample: { ...CALLOUT_SAMPLE, name: "Extra sorting morning", kind: "warehouse sorting", location: "Satisfy warehouse, Rangiora", notes: "", places: "4 places" },
  subject: "New shift: {name}, {day}",
  preview: "{time} at {location}. {places} to fill.",
  body: `Kia ora {firstName},\n\nA new {kind} shift is up: {name} on {date}, {time}, at {location}.\n\n{notes}\n\nPlaces go to whoever signs up first. If it is not for you this time, no need to reply.\n\n${SIGN_OFF}`,
  ctaLabel: "Sign up",
});

const SHIFT_PUBLISHED_PUSH = spec({
  key: "shift-published-push",
  kind: "SHIFT_PUBLISHED",
  channel: "PUSH",
  name: "New shift callout (push)",
  audience: "volunteer",
  when: "With the email, to volunteers with the app on their phone.",
  placeholders: CALLOUT_PLACEHOLDERS,
  sample: SHIFT_PUBLISHED.sample,
  subject: "New shift: {day}",
  preview: "{name}, {time} at {location}. Tap to sign up.",
  body: "{name} on {date}, {time} at {location}. Tap to sign up.",
  ctaLabel: "Open the shift",
});

function calloutValues(p: ShiftCalloutParams) {
  return {
    firstName: p.firstName,
    name: p.name,
    kind: p.kindLabel.toLowerCase(),
    day: formatDay(p.dateISO),
    date: formatDayLong(p.dateISO),
    time: formatTimeRange(p.start, p.end),
    location: p.location,
    notes: p.notes ? sentence(p.notes) : "",
    places: `${p.spotsLeft} ${p.spotsLeft === 1 ? "place" : "places"}`,
  };
}

/** Sent when a coordinator publishes a one-off shift and asks for a callout:
 *  to every active volunteer who holds the role (for a harvest, the whole
 *  harvest pool, trained or not, since the email says how to get ready). */
export function shiftCallout(p: ShiftCalloutParams): EmailDraft {
  return build(p.harvest ? HARVEST_CALLOUT : SHIFT_PUBLISHED, calloutValues(p), { ctaHref: `/app/shifts/${p.shiftId}` });
}

export function shiftCalloutPush(p: ShiftCalloutParams): EmailDraft {
  return build(p.harvest ? HARVEST_CALLOUT_PUSH : SHIFT_PUBLISHED_PUSH, calloutValues(p), { ctaHref: `/app/shifts/${p.shiftId}` });
}

type ShiftAddedParams = {
  firstName: string;
  shiftName: string;
  dateISO: string;
  start: string;
  end: string;
  location: string;
  shiftId: string;
  /** The coordinator's first name. */
  addedBy: string;
  /** Filling a gap rather than an open place. */
  covering: boolean;
};

const ADDED_PLACEHOLDERS = { firstName: FIRST_NAME, shiftName: SHIFT_NAME, day: DAY, date: LONG_DATE, time: TIME, location: "Where it is", addedBy: "Your first name", coverNote: "A thank you for covering, when it fills a gap" };
const ADDED_SAMPLE = { firstName: "Tony", ...SAMPLE_SHIFT, location: "Satisfy warehouse, Rangiora", addedBy: "Phillipa", coverNote: "You are covering for someone who is away. Stepping in is what keeps the kai moving, thank you." };

const SHIFT_ADDED = spec({
  key: "shift-added",
  kind: "SHIFT_ADDED",
  channel: "EMAIL",
  name: "Added to a shift",
  audience: "volunteer",
  when: "When you put them on a shift.",
  placeholders: ADDED_PLACEHOLDERS,
  sample: ADDED_SAMPLE,
  subject: "You're on {shiftName}, {day}",
  preview: "{addedBy} added you: {time} at {location}.",
  body: `Kia ora {firstName},\n\n{addedBy} has added you to {shiftName} on {date}, {time}, at {location}.\n\n{coverNote}\n\nIf you can no longer make it, cancel it in the app or reply to this email so we can find someone else.\n\n${SIGN_OFF}`,
  ctaLabel: "View shift",
});

const SHIFT_ADDED_PUSH = spec({
  key: "shift-added-push",
  kind: "SHIFT_ADDED",
  channel: "PUSH",
  name: "Added to a shift (push)",
  audience: "volunteer",
  when: "With the email, to volunteers with the app on their phone.",
  placeholders: ADDED_PLACEHOLDERS,
  sample: ADDED_SAMPLE,
  subject: "You're on {day}",
  preview: "{addedBy} added you to {shiftName}, {time}.",
  body: "{addedBy} added you to {shiftName} on {date}, {time}, at {location}.",
  ctaLabel: "Open the shift",
});

function addedValues(p: ShiftAddedParams) {
  return {
    firstName: p.firstName,
    shiftName: p.shiftName,
    day: formatDay(p.dateISO),
    date: formatDayLong(p.dateISO),
    time: formatTimeRange(p.start, p.end),
    location: p.location,
    addedBy: p.addedBy,
    coverNote: p.covering ? "You are covering for someone who is away. Stepping in is what keeps the kai moving, thank you." : "",
  };
}

/** Sent when a coordinator puts a volunteer on a shift, usually after a phone
 *  call, so the booking is in writing and on their phone. */
export function shiftAdded(p: ShiftAddedParams): EmailDraft {
  return build(SHIFT_ADDED, addedValues(p), { kind: p.covering ? "COVER_CONFIRMED" : "SHIFT_ADDED", ctaHref: `/app/shifts/${p.shiftId}` });
}

export function shiftAddedPush(p: ShiftAddedParams): EmailDraft {
  return build(SHIFT_ADDED_PUSH, addedValues(p), { kind: p.covering ? "COVER_CONFIRMED" : "SHIFT_ADDED", ctaHref: `/app/shifts/${p.shiftId}` });
}

// ---------------------------------------------------------------------------
// Harvest leads and site inductions
// ---------------------------------------------------------------------------

const HARVEST_PLACEHOLDERS = { firstName: FIRST_NAME, shiftName: "The harvest, e.g. Apple picking at Loburn", day: DAY, date: LONG_DATE, time: TIME, location: "Where it is" };
const HARVEST_SAMPLE = { firstName: "Emma", shiftName: "Apple picking at Loburn", day: "Sat 12 Dec", date: "Saturday 12 December", time: "9am - 12pm", location: "Loburn orchard, 112 Hodgsons Road" };

const HARVEST_LEAD = spec({
  key: "harvest-lead",
  kind: "HARVEST_LEAD",
  channel: "EMAIL",
  name: "Harvest lead",
  audience: "volunteer",
  when: "When you make someone the lead for a harvest.",
  placeholders: HARVEST_PLACEHOLDERS,
  sample: HARVEST_SAMPLE,
  subject: "You're leading {shiftName}, {day}",
  preview: "Mark who turns up from your phone on the day.",
  body: `Kia ora {firstName},\n\nThank you for leading {shiftName} on {date}, {time}, at {location}.\n\nYou can see the crew and their phone numbers under Harvest attendance in the app or on the website. On the day, mark who turned up and who didn't, right there on your phone.\n\nIf you can no longer lead it, reply to this email so we can find someone else.\n\n${SIGN_OFF}`,
  ctaLabel: "See the crew",
});

const HARVEST_LEAD_PUSH = spec({
  key: "harvest-lead-push",
  kind: "HARVEST_LEAD",
  channel: "PUSH",
  name: "Harvest lead (push)",
  audience: "volunteer",
  when: "With the email, to volunteers with the app on their phone.",
  placeholders: HARVEST_PLACEHOLDERS,
  sample: HARVEST_SAMPLE,
  subject: "You're leading {shiftName}",
  preview: "{day}, {time}. Tap to see the crew.",
  body: "You're the lead for {shiftName} on {date}, {time}. Tap to see the crew; on the day, mark who turned up.",
  ctaLabel: "See the crew",
});

const SITE_INDUCTION_UPDATED = spec({
  key: "site-induction-updated",
  kind: "SITE_INDUCTION_UPDATED",
  channel: "EMAIL",
  name: "Site induction updated",
  audience: "volunteer",
  when: "When you change the site induction of a harvest people are signed up for.",
  placeholders: HARVEST_PLACEHOLDERS,
  sample: HARVEST_SAMPLE,
  subject: "Site induction updated: {shiftName}, {day}",
  preview: "Please read it again and tick that you accept it.",
  body: `Kia ora {firstName},\n\nThe site induction for {shiftName} on {date}, {time}, at {location} has changed.\n\nIt covers health and safety on site, so please read it again and tick that you accept it before the day. You are still signed up.\n\n${SIGN_OFF}`,
  ctaLabel: "Read the site induction",
});

const SITE_INDUCTION_UPDATED_PUSH = spec({
  key: "site-induction-updated-push",
  kind: "SITE_INDUCTION_UPDATED",
  channel: "PUSH",
  name: "Site induction updated (push)",
  audience: "volunteer",
  when: "With the email, to volunteers with the app on their phone.",
  placeholders: HARVEST_PLACEHOLDERS,
  sample: HARVEST_SAMPLE,
  subject: "Site induction updated",
  preview: "{shiftName}, {day}. Please read it again.",
  body: "The site induction for {shiftName} on {date} has changed. Please read it again and tick that you accept it.",
  ctaLabel: "Read it",
});

type HarvestParams = { firstName: string; shiftName: string; dateISO: string; start: string; end: string; location: string; shiftId: string };

function harvestValues(p: HarvestParams) {
  return { firstName: p.firstName, shiftName: p.shiftName, day: formatDay(p.dateISO), date: formatDayLong(p.dateISO), time: formatTimeRange(p.start, p.end), location: p.location };
}

export function harvestLead(p: HarvestParams): EmailDraft {
  return build(HARVEST_LEAD, harvestValues(p), { ctaHref: `/app/attendance/${p.shiftId}` });
}

export function harvestLeadPush(p: HarvestParams): EmailDraft {
  return build(HARVEST_LEAD_PUSH, harvestValues(p), { ctaHref: `/app/attendance/${p.shiftId}` });
}

export function siteInductionUpdated(p: HarvestParams): EmailDraft {
  return build(SITE_INDUCTION_UPDATED, harvestValues(p), { ctaHref: `/app/shifts/${p.shiftId}` });
}

export function siteInductionUpdatedPush(p: HarvestParams): EmailDraft {
  return build(SITE_INDUCTION_UPDATED_PUSH, harvestValues(p), { ctaHref: `/app/shifts/${p.shiftId}` });
}

const LAST_MINUTE_CALLOUT = spec({
  key: "last-minute-callout",
  kind: "LAST_MINUTE_CALLOUT",
  channel: "PUSH",
  name: "Last-minute cover (push)",
  audience: "volunteer",
  when: "When a gap opens inside the shift type's last-minute window, to last-minute volunteers who are free.",
  placeholders: { shiftName: SHIFT_NAME, day: DAY, date: LONG_DATE, time: TIME },
  sample: SAMPLE_SHIFT,
  subject: "Can you help {day}?",
  preview: "{shiftName}, {time} needs cover. Tap to take it.",
  body: "{shiftName} on {date}, {time} needs cover. Tap to take it.",
  ctaLabel: "Open the shift",
});

export function lastMinuteCallout(p: { shiftName: string; dateISO: string; start: string; end: string; shiftId: string }): EmailDraft {
  return build(
    LAST_MINUTE_CALLOUT,
    { shiftName: p.shiftName, day: formatDay(p.dateISO), date: formatDayLong(p.dateISO), time: formatTimeRange(p.start, p.end) },
    { ctaHref: `/app/shifts/${p.shiftId}` },
  );
}

const GAP_PLACEHOLDERS = { shiftName: SHIFT_NAME, day: DAY, date: LONG_DATE, time: TIME, cause: "Why it is short, e.g. Brian Tweedie away" };
const GAP_SAMPLE = { ...SAMPLE_SHIFT, cause: "Brian Tweedie away (holiday)" };

const GAP_ALERT = spec({
  key: "gap-alert",
  kind: "GAP_ALERT",
  channel: "EMAIL",
  name: "Coverage gap alert",
  audience: "coordinator",
  when: "As soon as an absence or cancellation leaves a shift short.",
  placeholders: GAP_PLACEHOLDERS,
  sample: GAP_SAMPLE,
  subject: "Cover needed: {shiftName}, {day}",
  preview: "{cause}",
  body: `{shiftName} on {date} ({time}) now needs cover.\n\nCause: {cause}.\n\nThe shift is listed under Open gaps for eligible volunteers. You can also assign someone from the roster.\n\n${COORDINATOR_SIGN_OFF}`,
  ctaLabel: "Open the roster",
});

export function gapAlert(p: { shiftName: string; dateISO: string; start: string; end: string; cause: string; shiftId: string }): EmailDraft {
  return build(
    GAP_ALERT,
    { shiftName: p.shiftName, day: formatDay(p.dateISO), date: formatDayLong(p.dateISO), time: formatTimeRange(p.start, p.end), cause: p.cause },
    { ctaHref: `/admin/roster/${p.shiftId}` },
  );
}

const GAP_ESCALATION = spec({
  key: "gap-escalation",
  kind: "GAP_ESCALATION",
  channel: "EMAIL",
  name: "Uncovered shift alert",
  audience: "coordinator",
  when: "When a shift is still short at the shift type's alert threshold.",
  placeholders: { ...GAP_PLACEHOLDERS, notified: "Who was sent a last-minute notification" },
  sample: { ...GAP_SAMPLE, notified: "3 last-minute volunteers were sent a push notification and nobody has taken it. The shift page lists who is free and eligible, with phone numbers." },
  subject: "Still uncovered: {shiftName}, {day}",
  preview: "Nobody has taken this shift yet. Time to pick up the phone.",
  body: `{shiftName} on {date} ({time}) is still uncovered.\n\nCause: {cause}.\n\n{notified}\n\n${COORDINATOR_SIGN_OFF}`,
  ctaLabel: "Find cover",
});

export function gapEscalation(p: { shiftName: string; dateISO: string; start: string; end: string; cause: string; notified: number; shiftId: string }): EmailDraft {
  return build(
    GAP_ESCALATION,
    {
      shiftName: p.shiftName,
      day: formatDay(p.dateISO),
      date: formatDayLong(p.dateISO),
      time: formatTimeRange(p.start, p.end),
      cause: p.cause,
      notified:
        p.notified > 0
          ? `${p.notified} last-minute ${p.notified === 1 ? "volunteer was" : "volunteers were"} sent a push notification and nobody has taken it. The shift page lists who is free and eligible, with phone numbers.`
          : "No eligible last-minute volunteers were free to notify. The shift page lists everyone else who is free and eligible, with phone numbers.",
    },
    { ctaHref: `/admin/roster/${p.shiftId}` },
  );
}

const HARVEST_SHORT = spec({
  key: "harvest-short",
  kind: "GAP_ALERT",
  channel: "EMAIL",
  name: "Harvest short of pickers",
  audience: "coordinator",
  when: "When someone drops out of a harvest and leaves it short, and again at the harvest type's alert threshold if it is still short.",
  placeholders: { shiftName: "The harvest, e.g. Apple picking", day: DAY, date: LONG_DATE, time: TIME, place: "Where it is", confirmed: "How many are on it", needed: "How many it needs", why: "What happened: who dropped out, or that it is soon" },
  sample: { shiftName: "Apple picking", day: "Sat 14 Nov", date: "Saturday 14 November", time: "9am - 12pm", place: "Loburn orchard, 112 Hodgsons Road", confirmed: "3", needed: "5", why: "Emma Whitcombe cancelled." },
  subject: "Harvest short of pickers: {shiftName}, {day}",
  preview: "{confirmed} of {needed} pickers. {why}",
  body: `{shiftName} on {date} ({time}) at {place} has {confirmed} of the {needed} pickers it needs.

{why}

Harvests are not offered to other volunteers as cover, so it is over to you: message the harvest pool from Announcements, or add someone from the harvest's page.

${COORDINATOR_SIGN_OFF}`,
  ctaLabel: "Open the harvest",
});

/** Why a harvest is short: someone dropped out, or it is close and still
 *  short at the harvest type's alert threshold. */
export type HarvestShortWhy = { kind: "dropped"; cause: string } | { kind: "soon"; hours: number };

export function harvestShort(p: { shiftName: string; dateISO: string; start: string; end: string; place: string; confirmed: number; needed: number; shiftId: string; why: HarvestShortWhy }): EmailDraft {
  const why = p.why.kind === "dropped" ? sentence(p.why.cause) : `It starts in less than ${p.why.hours} hours and is still short.`;
  return build(
    HARVEST_SHORT,
    { shiftName: p.shiftName, day: formatDay(p.dateISO), date: formatDayLong(p.dateISO), time: formatTimeRange(p.start, p.end), place: p.place, confirmed: String(p.confirmed), needed: String(p.needed), why },
    { kind: p.why.kind === "dropped" ? "GAP_ALERT" : "GAP_ESCALATION", ctaHref: `/admin/roster/${p.shiftId}` },
  );
}

// ---------------------------------------------------------------------------
// Announcements: the coordinator's own words, so not a template
// ---------------------------------------------------------------------------

type AnnouncementParams = {
  firstName: string;
  subject: string;
  /** Paragraphs separated by a blank line, as the coordinator typed them. */
  body: string;
  /** The coordinator's first name. */
  from: string;
  /** Set when it is about one shift, so the button opens it. */
  shiftId?: string;
};

export function announcement(p: AnnouncementParams): EmailDraft {
  const firstLine = p.body.split("\n").find((l) => l.trim()) ?? "";
  return {
    kind: "ANNOUNCEMENT",
    subject: p.subject,
    preview: firstLine.length > 120 ? `${firstLine.slice(0, 117).trimEnd()}...` : firstLine,
    body: [`Kia ora ${p.firstName},`, p.body.trim(), `Ngā mihi nui,\n${p.from} and the Satisfy volunteer team`].join("\n\n"),
    ...(p.shiftId ? { ctaLabel: "View shift", ctaHref: `/app/shifts/${p.shiftId}` } : {}),
  };
}

export function announcementPush(p: AnnouncementParams): EmailDraft {
  const email = announcement(p);
  return { ...email, channel: "PUSH", body: p.body.trim(), ctaLabel: p.shiftId ? "Open the shift" : undefined, ctaHref: p.shiftId ? `/app/shifts/${p.shiftId}` : undefined };
}

// ---------------------------------------------------------------------------
// Signing up and accounts
// ---------------------------------------------------------------------------

const APPLICATION_RECEIVED = spec({
  key: "application-received",
  kind: "APPLICATION_RECEIVED",
  channel: "EMAIL",
  name: "Application received",
  audience: "applicant",
  when: "When someone signs up on the volunteer form. Harvest only sign-ups get the Harvest only welcome instead.",
  placeholders: { firstName: "Their first name", interests: "The ways they said they would like to help" },
  sample: { firstName: "Aroha", interests: "Sorting, Distribution" },
  subject: "We have your volunteer application",
  preview: "Our volunteer coordinator will read it. Here is what happens next.",
  body: `Kia ora {firstName},\n\nThanks for applying to volunteer with Satisfy Food Rescue. Our volunteer coordinator reads every application and will be in touch soon.\n\nYou would like to help with: {interests}.\n\nThis is not a confirmed place yet. Once you are approved, we will email you a link to set up your account in the Satisfy volunteer app. Your first step there is the online induction. Once it is done, you book your initial visit to the warehouse in the app, where you meet the team and get shown around.\n\nIf anything changes in the meantime, just reply to this email.\n\n${SIGN_OFF}`,
});

/** Sent to someone who has just signed up to volunteer. They have no account
 *  until the coordinator approves them. */
export function applicationReceived(p: { firstName: string; interests: string[] }): EmailDraft {
  return build(APPLICATION_RECEIVED, { firstName: p.firstName, interests: p.interests.join(", ") });
}

const HARVEST_RECEIVED = spec({
  key: "harvest-received",
  kind: "APPLICATION_RECEIVED",
  channel: "EMAIL",
  name: "Harvest only sign-up waiting",
  audience: "applicant",
  when: "When someone who volunteered before signs up for harvests and nothing else. Their old account waits for you to bring it back.",
  placeholders: { firstName: "Their first name" },
  sample: { firstName: "Tom" },
  subject: "Harvest only: we have your sign-up",
  preview: "Our coordinator will check it, then you can sign up for harvests.",
  body: `Kia ora {firstName},\n\nThanks for your Harvest only sign-up with Satisfy Food Rescue. Our coordinator will take a quick look, and then we will email you a link to sign in.\n\nHarvest only means you help pick spare fruit and vegetables at local orchards, farms and gardens. It does not include a place at our warehouse or on our pickup routes.\n\nIf anything changes in the meantime, just reply to this email.\n\n${SIGN_OFF}`,
});

/** A Harvest only sign-up that could not be approved on the spot, because an
 *  account that is not active already uses the address. */
export function harvestReceived(p: { firstName: string }): EmailDraft {
  return build(HARVEST_RECEIVED, { firstName: p.firstName });
}

const NEXT_STEP = {
  HARVEST: "Would you like to help at harvests too? Sign in, open Harvest and choose Count me in for harvests. There is no need to sign up again.",
  REGULAR: "You are with us for harvests only at the moment. If you would like to help at the warehouse or on the road as well, sign in, open your profile and choose Ask to help regularly. Our volunteer coordinator will take it from there.",
} as const;

const ALREADY_REGISTERED = spec({
  key: "already-registered",
  kind: "ALREADY_REGISTERED",
  channel: "EMAIL",
  name: "Already has an account",
  audience: "volunteer",
  when: "When someone signs up with an email that already has an account.",
  placeholders: { firstName: FIRST_NAME, nextStep: "How to add what they asked for, when it is something they do not do yet: joining the harvest pool, or helping regularly" },
  sample: { firstName: "Margaret", nextStep: NEXT_STEP.HARVEST },
  subject: "You already have a Satisfy account",
  preview: "Sign in with this email address. There is nothing more to fill in.",
  body: `Kia ora {firstName},\n\nSomeone, hopefully you, just used the volunteer sign-up form with this email address. You already have a Satisfy account, so there is nothing more to fill in.\n\n{nextStep}\n\nSign in with this email address to see your shifts and training. If you have never set a password, or have forgotten it, choose "Forgot your password?" on the sign-in page and we will email you a link.\n\nNot you? You can ignore this email.\n\n${SIGN_OFF}`,
  ctaLabel: "Sign in",
});

/** Sent instead of a confirmation when someone signs up with an email address
 *  that already has an account, so the form never says which addresses do.
 *  `wants`: what they asked for that their account does not do yet. */
export function alreadyRegistered(p: { firstName: string; wants?: keyof typeof NEXT_STEP | null }): EmailDraft {
  return build(ALREADY_REGISTERED, { firstName: p.firstName, nextStep: p.wants ? NEXT_STEP[p.wants] : "" }, { ctaHref: "/sign-in" });
}

const APPLICATION_NEW = spec({
  key: "application-new",
  kind: "APPLICATION_NEW",
  channel: "EMAIL",
  name: "New application",
  audience: "coordinator",
  when: "When a new application is waiting for review.",
  placeholders: { name: "Their full name", suburb: "Their suburb", source: "website or app", interests: "The roles they are interested in", availability: "When they are free, as they wrote it", message: "Their message, when they left one" },
  sample: { name: "Aroha Ngata", suburb: "Kaiapoi", source: "website", interests: "Warehouse sorting, Harvest", availability: "Monday mornings.", message: "I used to work in a supermarket." },
  subject: "New volunteer application from {name}",
  preview: "{interests}. {availability}",
  body: `{name} from {suburb} signed up to volunteer on the {source}.\n\nInterested in: {interests}.\n\nAvailability: {availability}\n\nTheir message: "{message}"\n\nApproving the application creates their account and emails them an invite to sign in.\n\n${COORDINATOR_SIGN_OFF}`,
  ctaLabel: "Review the application",
});

/** Tells the coordinator a new application is waiting for review. */
export function applicationNew(p: { applicationId: string; name: string; source: "website" | "app"; suburb: string; interests: string[]; availability: string; message: string | null }): EmailDraft {
  return build(
    APPLICATION_NEW,
    { name: p.name, suburb: p.suburb, source: p.source, interests: p.interests.join(", "), availability: sentence(p.availability), message: p.message ?? "" },
    { ctaHref: `/admin/applications#${p.applicationId}` },
  );
}

// No phone call: new volunteers do the online induction first, then book
// their own initial visit in the app. Harvest only volunteers have no visit,
// and emails of their own that say "Harvest only" in the title and the text,
// so nobody takes one for a place at the warehouse.
const FIRST_STEP_INDUCTION = "Your first step is your online induction in the volunteer app: sign the agreements and complete the other steps listed under Induction.";
const FIRST_STEP_VISIT = `${FIRST_STEP_INDUCTION} Then book your initial visit to the warehouse from the Training tab, at a time that suits you. You meet the team and get shown around. Once your in-person training is complete you can book shifts, choose a regular slot, and join the harvest pool for seasonal picking.`;

const APPLICATION_APPROVED = spec({
  key: "application-approved",
  kind: "APPLICATION_APPROVED",
  channel: "EMAIL",
  name: "Application approved",
  audience: "volunteer",
  when: "When you approve their application. Harvest only sign-ups get the Harvest only welcome instead.",
  placeholders: { firstName: FIRST_NAME, firstStep: "Their first steps: the online induction, then the initial visit" },
  sample: { firstName: "Jess", firstStep: FIRST_STEP_VISIT },
  subject: "Welcome to Satisfy Food Rescue",
  preview: "Your volunteer application has been approved.",
  body: `Kia ora {firstName},\n\nGreat news, your application to volunteer with Satisfy has been approved. Nau mai, haere mai.\n\n{firstStep}\n\n${SIGN_OFF}`,
  ctaLabel: "Open the volunteer app",
});

export function applicationApproved(p: { firstName: string }): EmailDraft {
  return build(APPLICATION_APPROVED, { firstName: p.firstName, firstStep: FIRST_STEP_VISIT }, { ctaHref: "/app" });
}

const HARVEST_MORE_ROLES = "Would you like to help at the warehouse or on the road as well? That is a separate step: reply to this email and our volunteer coordinator will be in touch.";

const HARVEST_WELCOME = spec({
  key: "harvest-welcome",
  kind: "APPLICATION_APPROVED",
  channel: "EMAIL",
  name: "Harvest only welcome",
  audience: "volunteer",
  when: "Straight away when someone signs up on the Harvest only form.",
  placeholders: { firstName: FIRST_NAME, moreRoles: "Helping at the warehouse or on the road too: how to ask, or that their application for it is still with you" },
  sample: { firstName: "Tom", moreRoles: HARVEST_MORE_ROLES },
  subject: "Harvest only: welcome to the Satisfy harvest pool",
  preview: "Your Harvest only sign-up is confirmed. Here is how to get ready to pick.",
  body: `Kia ora {firstName},\n\nYour Harvest only sign-up is confirmed, and you are in our harvest pool. Nau mai, haere mai.\n\nHarvest only means you help pick spare fruit and vegetables at local orchards, farms and gardens. It does not include a place at our warehouse or on our pickup routes.\n\nTo get ready for your first harvest, do two things in the volunteer app, both online. First, your induction: sign the agreements and complete the other steps listed under Induction. Then the harvest training.\n\nAfter that, we let you know about each harvest as it comes up, and you sign up for the ones that suit you. There is no interview and no visit to book.\n\n{moreRoles}\n\n${SIGN_OFF}`,
  ctaLabel: "Open the volunteer app",
});

/** They are in the harvest pool, with its online training to do and no
 *  initial visit. `regularWaiting`: the roles of their application for the
 *  regular roles, when one is still with the coordinator, which this does
 *  not change. */
export function harvestWelcome(p: { firstName: string; regularWaiting?: readonly string[] }): EmailDraft {
  const waiting = p.regularWaiting ?? [];
  const moreRoles = waiting.length > 0 ? `Your application to help with ${waiting.join(", ")} is separate from this, and still with our volunteer coordinator. We will be in touch about it.` : HARVEST_MORE_ROLES;
  return build(HARVEST_WELCOME, { firstName: p.firstName, moreRoles }, { ctaHref: "/app" });
}

const HARVEST_SIGNUP = spec({
  key: "harvest-signup",
  kind: "HARVEST_SIGNUP",
  channel: "EMAIL",
  name: "New harvest volunteer",
  audience: "coordinator",
  when: "When someone signs up for harvests alone. They are approved straight away and join the harvest pool.",
  placeholders: { name: "Their full name", suburb: "Their suburb", source: "website or app", availability: "When they are free, as they wrote it", message: "Their message, when they left one" },
  sample: { name: "Tom Walker", suburb: "Oxford", source: "website", availability: "Most weekends.", message: "We have a feijoa tree too." },
  subject: "{name} joined the harvest pool",
  preview: "Signed up for harvests on the {source}. {availability}",
  body: `{name} from {suburb} signed up for harvests on the {source}, so they were approved straight away and are now in the harvest pool. They have been emailed an invite to sign in and do the harvest training.\n\nAvailability: {availability}\n\nTheir message: "{message}"\n\n${COORDINATOR_SIGN_OFF}`,
  ctaLabel: "Open their profile",
});

/** Tells the harvest coordinators about someone who joined the harvest pool
 *  by signing up for harvests alone. */
export function harvestSignup(p: { volunteerId: string; name: string; source: "website" | "app"; suburb: string; availability: string; message: string | null }): EmailDraft {
  return build(HARVEST_SIGNUP, { name: p.name, suburb: p.suburb, source: p.source, availability: sentence(p.availability), message: p.message ?? "" }, { ctaHref: `/admin/volunteers/${p.volunteerId}` });
}

const OUTCOME_PLACEHOLDERS = {
  firstName: "Their first name",
  note: "Your note to them, when you write one",
  harvestLink: "The Harvest only form, unless they are in the harvest pool already",
};
const SAMPLE_HARVEST_LINK = "https://volunteer.satisfyfoodrescue.org.nz/sign-up/harvest";

const APPLICATION_WAITLISTED = spec({
  key: "application-waitlisted",
  kind: "APPLICATION_WAITLISTED",
  channel: "EMAIL",
  name: "Application waitlisted",
  audience: "applicant",
  when: "When you put an application on the waiting list.",
  placeholders: OUTCOME_PLACEHOLDERS,
  sample: { firstName: "Aroha", note: "Saturday mornings fill up fast, so we'll call you as soon as a place comes up.", harvestLink: SAMPLE_HARVEST_LINK },
  subject: "You're on our volunteer waiting list",
  preview: "We don't have a place for you just yet, but we will be in touch.",
  body: `Kia ora {firstName},

Thank you so much for wanting to volunteer with Satisfy Food Rescue. Right now all our volunteer places for the roles you chose are filled, so we have put you on our waiting list.

{note}

We will be in touch as soon as a place comes up. If anything changes in the meantime, just reply to this email.

In the meantime, you are welcome to help at our harvests, picking spare fruit and vegetables at local orchards, farms and gardens. There is no waiting list for those: sign up with our Harvest only form at {harvestLink}

${SIGN_OFF}`,
});

/** To an applicant put on the waiting list. `harvestLink`: the Harvest only
 *  form, or null when they are in the harvest pool already. */
export function applicationWaitlisted(p: { firstName: string; note: string | null; harvestLink: string | null }): EmailDraft {
  return build(APPLICATION_WAITLISTED, { firstName: p.firstName, note: p.note ? sentence(p.note) : "", harvestLink: p.harvestLink ?? "" });
}

const APPLICATION_DECLINED = spec({
  key: "application-declined",
  kind: "APPLICATION_DECLINED",
  channel: "EMAIL",
  name: "Application not approved",
  audience: "applicant",
  when: "When you decline an application and choose to email them.",
  placeholders: OUTCOME_PLACEHOLDERS,
  sample: { firstName: "Aroha", note: "Our driver roles need a full licence, which you mentioned you are still working towards.", harvestLink: SAMPLE_HARVEST_LINK },
  subject: "Your volunteer application",
  preview: "Thank you for wanting to volunteer with Satisfy.",
  body: `Kia ora {firstName},

Thank you for wanting to volunteer with Satisfy Food Rescue, and for taking the time to sign up.

Unfortunately we are not able to offer you a volunteer place at the moment.

{note}

You are still welcome to help at our harvests, picking spare fruit and vegetables at local orchards, farms and gardens. To do that, sign up with our Harvest only form at {harvestLink}

We really appreciate your support for rescuing kai in our community. If you have any questions, just reply to this email.

${SIGN_OFF}`,
});

/** To an applicant whose application is declined, when the coordinator
 *  chooses to tell them. */
export function applicationDeclined(p: { firstName: string; note: string | null; harvestLink: string | null }): EmailDraft {
  return build(APPLICATION_DECLINED, { firstName: p.firstName, note: p.note ? sentence(p.note) : "", harvestLink: p.harvestLink ?? "" });
}

const INVITE_PLACEHOLDERS = { firstName: "Their first name", days: "How many days the link works" };

const ACCOUNT_INVITE = spec({
  key: "account-invite",
  kind: "ACCOUNT_INVITE",
  channel: "EMAIL",
  name: "Volunteer account invite",
  audience: "volunteer",
  when: "When a volunteer account is made for them. The button signs them in.",
  placeholders: INVITE_PLACEHOLDERS,
  sample: { firstName: "Jess", days: "7" },
  subject: "Set up your Satisfy volunteer account",
  preview: "Choose a password to sign in. The link works for {days} days.",
  body: `Kia ora {firstName},\n\nYour Satisfy volunteer account is ready. Choose a password to sign in and see your training, shifts and regular slot.\n\nThe link works once and for {days} days. If this address is your Google account, you can also just sign in with Google.\n\nNot expecting this? You can ignore it.\n\n${SIGN_OFF}`,
  ctaLabel: "Set up my account",
});

const HARVEST_INVITE = spec({
  key: "harvest-invite",
  kind: "ACCOUNT_INVITE",
  channel: "EMAIL",
  name: "Harvest only account invite",
  audience: "volunteer",
  when: "When an account is made for someone who volunteers for harvests and nothing else. The button signs them in.",
  placeholders: INVITE_PLACEHOLDERS,
  sample: { firstName: "Tom", days: "7" },
  subject: "Harvest only: set up your Satisfy account",
  preview: "Choose a password to sign in. The link works for {days} days.",
  body: `Kia ora {firstName},\n\nYour Harvest only account with Satisfy is ready. Choose a password to sign in, do your induction and harvest training, and sign up for harvests.\n\nThe link works once and for {days} days. If this address is your Google account, you can also just sign in with Google.\n\nNot expecting this? You can ignore it.\n\n${SIGN_OFF}`,
  ctaLabel: "Set up my account",
});

const COORDINATOR_INVITE = spec({
  key: "coordinator-invite",
  kind: "ACCOUNT_INVITE",
  channel: "EMAIL",
  name: "Coordinator account invite",
  audience: "volunteer",
  when: "When a coordinator account is made for someone. The button signs them in.",
  placeholders: INVITE_PLACEHOLDERS,
  sample: { firstName: "Aroha", days: "7" },
  subject: "Set up your Satisfy coordinator account",
  preview: "Choose a password to sign in. The link works for {days} days.",
  body: `Kia ora {firstName},\n\nYou have been given a coordinator account for the Satisfy volunteer system. Choose a password to sign in to the coordinator admin, where you run the roster, look after volunteers and their training, and send messages.\n\nThe link works once and for {days} days. If this address is your Google account, you can also just sign in with Google.\n\nNot expecting this? You can ignore it.\n\n${SIGN_OFF}`,
  ctaLabel: "Set up my account",
});

const STAFF_INVITE = spec({
  key: "staff-invite",
  kind: "ACCOUNT_INVITE",
  channel: "EMAIL",
  name: "Employee account invite",
  audience: "volunteer",
  when: "When an employee account is made for a member of staff. The button signs them in.",
  placeholders: INVITE_PLACEHOLDERS,
  sample: { firstName: "Sam", days: "7" },
  subject: "Set up your Satisfy staff account",
  preview: "Choose a password to sign in. The link works for {days} days.",
  body: `Kia ora {firstName},\n\nYou have a staff account for the Satisfy volunteer system. Choose a password to sign in, on the website or in the Satisfy volunteer app, to see the roster (including the days you drive, supervise or train) and to do your own training.\n\nThe link works once and for {days} days. If this address is your Google account, you can also just sign in with Google.\n\nNot expecting this? You can ignore it.\n\n${SIGN_OFF}`,
  ctaLabel: "Set up my account",
});

/** Sent when an admin creates an account. The button carries a single-use
 *  link that is never stored, so the logged copy has no link. Coordinator
 *  and employee accounts get their own wording, since they do not book
 *  shifts, and so do volunteers who are here for harvests alone. */
export function accountInvite(p: { firstName: string; expiresDays: number; coordinator?: boolean; staff?: boolean; harvestOnly?: boolean }): EmailDraft {
  return build(p.coordinator ? COORDINATOR_INVITE : p.staff ? STAFF_INVITE : p.harvestOnly ? HARVEST_INVITE : ACCOUNT_INVITE, { firstName: p.firstName, days: String(p.expiresDays) });
}

const RESET_PLACEHOLDERS = { firstName: FIRST_NAME, hours: "How many hours the link works" };

const PASSWORD_RESET = spec({
  key: "password-reset",
  kind: "PASSWORD_RESET",
  channel: "EMAIL",
  name: "Password reset",
  audience: "volunteer",
  when: "When someone with a password asks to reset it. The button signs them in.",
  placeholders: RESET_PLACEHOLDERS,
  sample: { firstName: "Margaret", hours: "2" },
  subject: "Reset your Satisfy volunteer password",
  preview: "The link works once and for {hours} hours.",
  body: `Kia ora {firstName},\n\nSomeone, hopefully you, asked to reset the password for your Satisfy volunteer account.\n\nThe button below works once and for {hours} hours. If you did not ask for this, ignore this email: your password has not changed.\n\n${SIGN_OFF}`,
  ctaLabel: "Choose a new password",
});

const PASSWORD_SET = spec({
  key: "password-set",
  kind: "PASSWORD_RESET",
  channel: "EMAIL",
  name: "Choose a password",
  audience: "volunteer",
  when: "When someone without a password asks for one (First time here?). The button signs them in.",
  placeholders: RESET_PLACEHOLDERS,
  sample: { firstName: "Jess", hours: "2" },
  subject: "Choose a password for Satisfy volunteers",
  preview: "The link works once and for {hours} hours.",
  body: `Kia ora {firstName},\n\nSomeone, hopefully you, asked to set up a password for your Satisfy volunteer account.\n\nThe button below works once and for {hours} hours. If you did not ask for this, ignore this email.\n\n${SIGN_OFF}`,
  ctaLabel: "Choose a password",
});

/** "Forgot password" and "first time here?" both send this. */
export function passwordReset(p: { firstName: string; expiresHours: number; hasPassword: boolean }): EmailDraft {
  return build(p.hasPassword ? PASSWORD_RESET : PASSWORD_SET, { firstName: p.firstName, hours: String(p.expiresHours) });
}

const ADMIN_ACCESS_GRANTED = spec({
  key: "admin-access-granted",
  kind: "ADMIN_ACCESS",
  channel: "EMAIL",
  name: "Made a coordinator",
  audience: "volunteer",
  when: "When a volunteer who already signs in is made a coordinator.",
  placeholders: { firstName: FIRST_NAME, grantedBy: "Your first name" },
  sample: { firstName: "Margaret", grantedBy: "Phillipa" },
  subject: "You are now a Satisfy coordinator",
  preview: "{grantedBy} gave you access to the coordinator admin.",
  body: `Kia ora {firstName},\n\n{grantedBy} has made you a coordinator in the Satisfy volunteer system. Sign in as usual and you will go straight to the coordinator admin, where you run the roster, look after volunteers and their training, and send messages.\n\nYou are still a volunteer too, so your regular slot, shifts and training carry on as before. The volunteer app is a click away in the admin.\n\nNot expecting this? Let {grantedBy} know.\n\n${SIGN_OFF}`,
  ctaLabel: "Open the coordinator admin",
});

/** Sent to someone who already signs in when they are made a coordinator.
 *  They keep volunteering. */
export function adminAccessGranted(p: { firstName: string; grantedBy: string }): EmailDraft {
  return build(ADMIN_ACCESS_GRANTED, { firstName: p.firstName, grantedBy: p.grantedBy }, { ctaHref: "/admin" });
}

const ADMIN_ACCESS_REMOVED = spec({
  key: "admin-access-removed",
  kind: "ADMIN_ACCESS",
  channel: "EMAIL",
  name: "Coordinator access removed",
  audience: "volunteer",
  when: "When a coordinator's access is removed.",
  placeholders: { firstName: FIRST_NAME, removedBy: "Your first name" },
  sample: { firstName: "Aroha", removedBy: "Phillipa" },
  subject: "Your Satisfy coordinator access has been removed",
  preview: "{removedBy} removed your access to the coordinator admin.",
  body: `Kia ora {firstName},\n\n{removedBy} has removed your coordinator access to the Satisfy volunteer system. Your account stays open as a volunteer account, so you can still sign in to the volunteer app.\n\nThink this is a mistake? Let {removedBy} know.\n\n${SIGN_OFF}`,
  ctaLabel: "Open the volunteer app",
});

/** Sent when a coordinator's access is removed. The account stays open as a
 *  volunteer account. */
export function adminAccessRemoved(p: { firstName: string; removedBy: string }): EmailDraft {
  return build(ADMIN_ACCESS_REMOVED, { firstName: p.firstName, removedBy: p.removedBy }, { ctaHref: "/app" });
}

const ROLES_CHANGED = spec({
  key: "roles-changed",
  kind: "ROLES_CHANGED",
  channel: "EMAIL",
  name: "Roles changed",
  audience: "coordinator",
  when: "When a coordinator changes a volunteer's roles.",
  placeholders: { volunteerName: "The volunteer's full name", changedBy: "Who changed them", changes: "What was added and removed", trainingNote: "Training the new roles need, if any" },
  sample: { volunteerName: "Tony Ratana", changedBy: "Phillipa Smith", changes: "added Volunteer driver", trainingNote: "Training now needed before they can book these shifts: Driver Licence Check." },
  subject: "Roles changed for {volunteerName}",
  preview: "{changedBy} {changes}.",
  body: `{changedBy} changed {volunteerName}'s roles: {changes}.\n\n{trainingNote}\n\n${COORDINATOR_SIGN_OFF}`,
  ctaLabel: "Open their profile",
});

export function rolesChanged(p: { volunteerName: string; volunteerId: string; changedBy: string; added: string[]; removed: string[]; trainingNeeded: string[] }): EmailDraft {
  const changes = [p.added.length ? `added ${p.added.join(", ")}` : "", p.removed.length ? `removed ${p.removed.join(", ")}` : ""].filter(Boolean).join(" and ");
  return build(
    ROLES_CHANGED,
    {
      volunteerName: p.volunteerName,
      changedBy: p.changedBy,
      changes,
      trainingNote: p.trainingNeeded.length ? `Training now needed before they can book these shifts: ${p.trainingNeeded.join(", ")}.` : "No extra training is needed for the new roles.",
    },
    { ctaHref: `/admin/volunteers/${p.volunteerId}` },
  );
}

const ROLE_CHANGE_REQUEST = spec({
  key: "role-change-request",
  kind: "ROLE_CHANGE_REQUEST",
  channel: "EMAIL",
  name: "Role change request",
  audience: "coordinator",
  when: "When a volunteer asks to change roles, or a harvest volunteer asks to help regularly, from the app or the website.",
  placeholders: { volunteerName: "The volunteer's full name", message: "What they asked for" },
  sample: { volunteerName: "Margaret Fairweather", message: "I would like to try driver help on Thursdays." },
  subject: "{volunteerName} would like to change roles",
  preview: "{message}",
  body: `{volunteerName} asked for a change to their volunteer roles:\n\n"{message}"\n\nRoles decide which shifts they can book and which training applies, so changes are made by a coordinator from their profile.\n\n${COORDINATOR_SIGN_OFF}`,
  ctaLabel: "Open their profile",
});

export function roleChangeRequest(p: { volunteerName: string; volunteerId: string; message: string }): EmailDraft {
  return build(ROLE_CHANGE_REQUEST, { volunteerName: p.volunteerName, message: p.message }, { ctaHref: `/admin/volunteers/${p.volunteerId}` });
}

const ACCOUNT_DELETED = spec({
  key: "account-deleted",
  kind: "ACCOUNT_DELETED",
  channel: "EMAIL",
  name: "Volunteer deleted their account",
  audience: "coordinator",
  when: "When a volunteer deletes their own account.",
  placeholders: { volunteerName: "Their name, for the last time", released: "What they came off, if anything" },
  sample: { volunteerName: "Sam Collins", released: "They came off 1 regular slot and 2 upcoming shifts, which now need cover." },
  subject: "{volunteerName} deleted their volunteer account",
  preview: "{released}",
  body: `{volunteerName} deleted their Satisfy volunteer account, from the app or the website.\n\n{released}\n\nTheir personal details have been removed and they have been signed out everywhere. The shifts and training they completed stay in the records without their name. If they would like to volunteer again, they can sign up afresh.\n\n${COORDINATOR_SIGN_OFF}`,
  ctaLabel: "Open the roster",
});

/** To the coordinator when a volunteer deletes their own account. Their
 *  details are already gone, so this names them one last time. */
export function accountDeleted(p: { volunteerName: string; releasedShifts: number; releasedSlots: number }): EmailDraft {
  const released = [
    p.releasedSlots > 0 && `${p.releasedSlots} regular ${p.releasedSlots === 1 ? "slot" : "slots"}`,
    p.releasedShifts > 0 && `${p.releasedShifts} upcoming ${p.releasedShifts === 1 ? "shift, which now needs" : "shifts, which now need"} cover`,
  ].filter(Boolean);
  return build(
    ACCOUNT_DELETED,
    { volunteerName: p.volunteerName, released: released.length ? `They came off ${released.join(" and ")}.` : "They were not on a regular slot or any upcoming shift." },
    { ctaHref: "/admin/roster", button: p.releasedShifts > 0 },
  );
}

// ---------------------------------------------------------------------------
// Staff on shifts and training sessions
// ---------------------------------------------------------------------------

const STAFF_CHANGE_PLACEHOLDERS = { firstName: FIRST_NAME, shiftName: SHIFT_NAME, day: DAY, date: LONG_DATE, time: TIME, who: "Who they are with now, e.g. You'll be with Sarah Jones, your driver for the day." };
const STAFF_CHANGE_SAMPLE = { firstName: "Tony", shiftName: "Route 2: Rangiora and Woodend", day: "Tue 10 Nov", date: "Tuesday 10 November", time: "8:30am - 12:30pm", who: "You'll be with Sarah Jones, your driver for the day." };

const STAFF_CHANGED = spec({
  key: "staff-changed",
  kind: "STAFF_CHANGED",
  channel: "EMAIL",
  name: "Change of staff on a shift",
  audience: "volunteer",
  when: "When you change the staff member (driver or supervisor) on a shift they are booked on.",
  placeholders: STAFF_CHANGE_PLACEHOLDERS,
  sample: STAFF_CHANGE_SAMPLE,
  subject: "Change for {shiftName}, {day}",
  preview: "{who}",
  body: `Kia ora {firstName},

A quick heads-up about {shiftName} on {date}, {time}. {who}

Nothing else has changed, and you are still on the shift.

${SIGN_OFF}`,
  ctaLabel: "Open the shift",
});

const STAFF_CHANGED_PUSH = spec({
  key: "staff-changed-push",
  kind: "STAFF_CHANGED",
  channel: "PUSH",
  name: "Change of staff on a shift (push)",
  audience: "volunteer",
  when: "With the email, to volunteers with the app on their phone.",
  placeholders: STAFF_CHANGE_PLACEHOLDERS,
  sample: STAFF_CHANGE_SAMPLE,
  subject: "Change for {day}",
  preview: "{who}",
  body: "{shiftName}, {date}, {time}. {who}",
  ctaLabel: "Open the shift",
});

type StaffChangeParams = { firstName: string; shiftName: string; dateISO: string; start: string; end: string; shiftId: string; staffName: string | null; staffTitle: string };

function staffChangeValues(p: StaffChangeParams) {
  const who = p.staffName ? `You'll be with ${p.staffName}, your ${p.staffTitle} for the day.` : `Your ${p.staffTitle} for the day is still to be confirmed. We'll let you know.`;
  return { firstName: p.firstName, shiftName: p.shiftName, day: formatDay(p.dateISO), date: formatDayLong(p.dateISO), time: formatTimeRange(p.start, p.end), who };
}

/** To the crew of a shift when its staff member changes, so driver help
 *  know who they are riding with. */
export function staffChanged(p: StaffChangeParams): EmailDraft {
  return build(STAFF_CHANGED, staffChangeValues(p), { ctaHref: `/app/shifts/${p.shiftId}` });
}

export function staffChangedPush(p: StaffChangeParams): EmailDraft {
  return build(STAFF_CHANGED_PUSH, staffChangeValues(p), { ctaHref: `/app/shifts/${p.shiftId}` });
}

const STAFF_ASSIGNED_PLACEHOLDERS = { firstName: "The employee's first name", shiftName: SHIFT_NAME, day: DAY, date: LONG_DATE, time: TIME, staffTitle: "What they are on the shift: driver, supervisor", crew: "Who is on it, e.g. Working with Tony Ratana." , changedBy: "Your first name" };
const STAFF_ASSIGNED_SAMPLE = { firstName: "Sarah", shiftName: "Route 2: Rangiora and Woodend", day: "Tue 10 Nov", date: "Tuesday 10 November", time: "8:30am - 12:30pm", staffTitle: "driver", crew: "Working with Tony Ratana.", changedBy: "Phillipa" };

const STAFF_ASSIGNED = spec({
  key: "staff-assigned",
  kind: "STAFF_ASSIGNED",
  channel: "EMAIL",
  name: "Put on a shift as staff",
  audience: "volunteer",
  when: "When you put an employee on one day's shift as its driver or supervisor (not their usual weekly days).",
  placeholders: STAFF_ASSIGNED_PLACEHOLDERS,
  sample: STAFF_ASSIGNED_SAMPLE,
  subject: "You're on {shiftName}, {day}",
  preview: "{date}, {time}, as the {staffTitle}.",
  body: `Kia ora {firstName},

{changedBy} has put you on {shiftName} on {date}, {time}, as the {staffTitle}.

{crew}

The whole roster is in the app and on the website.

${SIGN_OFF}`,
  ctaLabel: "Open the roster",
});

const STAFF_ASSIGNED_PUSH = spec({
  key: "staff-assigned-push",
  kind: "STAFF_ASSIGNED",
  channel: "PUSH",
  name: "Put on a shift as staff (push)",
  audience: "volunteer",
  when: "With the email, to employees with the app on their phone.",
  placeholders: STAFF_ASSIGNED_PLACEHOLDERS,
  sample: STAFF_ASSIGNED_SAMPLE,
  subject: "You're on {shiftName}",
  preview: "{day}, {time}, as the {staffTitle}.",
  body: "{changedBy} has put you on {shiftName} on {date}, {time}, as the {staffTitle}. {crew}",
  ctaLabel: "Open the roster",
});

type StaffAssignedParams = { firstName: string; shiftName: string; dateISO: string; start: string; end: string; staffTitle: string; crew: string[]; changedBy: string };

function staffAssignedValues(p: StaffAssignedParams) {
  const crew = p.crew.length === 0 ? "Nobody is booked on it yet." : `Working with ${p.crew.length === 1 ? p.crew[0] : `${p.crew.slice(0, -1).join(", ")} and ${p.crew.at(-1)}`}.`;
  return { firstName: p.firstName, shiftName: p.shiftName, day: formatDay(p.dateISO), date: formatDayLong(p.dateISO), time: formatTimeRange(p.start, p.end), staffTitle: p.staffTitle, crew, changedBy: p.changedBy };
}

/** To an employee put on one day's shift, so a swap for sickness reaches
 *  them in writing and on their phone. */
export function staffAssigned(p: StaffAssignedParams): EmailDraft {
  return build(STAFF_ASSIGNED, staffAssignedValues(p), { ctaHref: `/app/roster?date=${p.dateISO}` });
}

export function staffAssignedPush(p: StaffAssignedParams): EmailDraft {
  return build(STAFF_ASSIGNED_PUSH, staffAssignedValues(p), { ctaHref: `/app/roster?date=${p.dateISO}` });
}

const SESSION_TRAINER_PLACEHOLDERS = { firstName: "The trainer's first name", moduleName: "The module", when: "The day and time", location: "Where it is", going: "How many are booked in, e.g. 4 people are booked in so far.", changedBy: "Your first name" };
const SESSION_TRAINER_SAMPLE = { firstName: "Sarah", moduleName: "T2 Sorting", when: "Fri 13 Nov, 10:30am", location: "Satisfy warehouse, Rangiora", going: "4 people are booked in so far.", changedBy: "Phillipa" };

const SESSION_TRAINER = spec({
  key: "session-trainer",
  kind: "SESSION_TRAINER",
  channel: "EMAIL",
  name: "Running a training session",
  audience: "volunteer",
  when: "When you make someone the trainer for an in-person training session.",
  placeholders: SESSION_TRAINER_PLACEHOLDERS,
  sample: SESSION_TRAINER_SAMPLE,
  subject: "You're running {moduleName}, {when}",
  preview: "At {location}.",
  body: `Kia ora {firstName},

{changedBy} has put you down to run the {moduleName} training session on {when} at {location}.

{going}

Who is booked in is on the roster in the app and on the website. If you can't make it, let the volunteer coordinator know so they can find someone else.

${SIGN_OFF}`,
  ctaLabel: "Open the roster",
});

const SESSION_TRAINER_PUSH = spec({
  key: "session-trainer-push",
  kind: "SESSION_TRAINER",
  channel: "PUSH",
  name: "Running a training session (push)",
  audience: "volunteer",
  when: "With the email, to trainers with the app on their phone.",
  placeholders: SESSION_TRAINER_PLACEHOLDERS,
  sample: SESSION_TRAINER_SAMPLE,
  subject: "You're running {moduleName}",
  preview: "{when}, at {location}.",
  body: "{changedBy} has put you down to run {moduleName} on {when} at {location}. {going}",
  ctaLabel: "Open the roster",
});

type SessionTrainerParams = { firstName: string; moduleName: string; startsAt: Date; dateISO: string; location: string; going: number; changedBy: string };

function sessionTrainerValues(p: SessionTrainerParams) {
  return { firstName: p.firstName, moduleName: p.moduleName, when: formatInstant(p.startsAt), location: p.location, going: p.going === 0 ? "Nobody is booked in yet." : `${p.going} ${p.going === 1 ? "person is" : "people are"} booked in so far.`, changedBy: p.changedBy };
}

export function sessionTrainer(p: SessionTrainerParams): EmailDraft {
  return build(SESSION_TRAINER, sessionTrainerValues(p), { ctaHref: `/app/roster?date=${p.dateISO}` });
}

export function sessionTrainerPush(p: SessionTrainerParams): EmailDraft {
  return build(SESSION_TRAINER_PUSH, sessionTrainerValues(p), { ctaHref: `/app/roster?date=${p.dateISO}` });
}

// ---------------------------------------------------------------------------
// Coordinators' wording
// ---------------------------------------------------------------------------

export type TextField = keyof TemplateText;

/** What is wrong with a coordinator's wording for a template, per field, or
 *  null when it can be saved: every part filled in, and only the
 *  template's own placeholders. */
export function wordingProblems(spec: Pick<TemplateSpec, "placeholders" | "ctaLabel">, text: TemplateText): Partial<Record<TextField, string>> | null {
  const problems: Partial<Record<TextField, string>> = {};
  const known = Object.keys(spec.placeholders);
  const limits: Record<TextField, number> = { subject: 150, preview: 200, body: 5000, ctaLabel: 40 };
  for (const field of ["subject", "preview", "body", "ctaLabel"] as const) {
    if (field === "ctaLabel" && !spec.ctaLabel) continue;
    const value = (text[field] ?? "").trim();
    if (!value) {
      problems[field] = "This cannot be empty.";
      continue;
    }
    if (value.length > limits[field]) {
      problems[field] = `Keep it under ${limits[field]} characters.`;
      continue;
    }
    const unknown = placeholdersIn(value).filter((p) => !known.includes(p));
    if (unknown.length) problems[field] = `${unknown.map((p) => `{${p}}`).join(", ")} ${unknown.length === 1 ? "is not a placeholder" : "are not placeholders"} this message has.`;
  }
  return Object.keys(problems).length ? problems : null;
}

// ---------------------------------------------------------------------------
// The registry, for Admin > Emails and the outbox
// ---------------------------------------------------------------------------

export const TEMPLATES = [
  SHIFT_REMINDER,
  SHIFT_REMINDER_PUSH,
  ABSENCE_CONFIRMED,
  COVER_CONFIRMED,
  LAST_MINUTE_CALLOUT,
  SHIFT_ADDED,
  SHIFT_ADDED_PUSH,
  HARVEST_LEAD,
  HARVEST_LEAD_PUSH,
  SITE_INDUCTION_UPDATED,
  SITE_INDUCTION_UPDATED_PUSH,
  STAFF_CHANGED,
  STAFF_CHANGED_PUSH,
  STAFF_ASSIGNED,
  STAFF_ASSIGNED_PUSH,
  SHIFT_CANCELLED,
  SHIFT_CANCELLED_PUSH,
  SHIFT_PUBLISHED,
  SHIFT_PUBLISHED_PUSH,
  HARVEST_CALLOUT,
  HARVEST_CALLOUT_PUSH,
  TRAINING_DUE_SOON,
  TRAINING_OVERDUE,
  TRAINING_OVERDUE_STAFF,
  TRAINING_COMPLETED,
  SESSION_CONFIRMED,
  SESSION_CHANGED,
  SESSION_CANCELLED,
  INITIAL_VISIT_BOOKED,
  SESSION_TRAINER,
  SESSION_TRAINER_PUSH,
  MOJ_CHECK_RECORDED,
  MOJ_RENEWAL_DUE,
  MOJ_EXPIRED,
  AGREEMENT_UPDATED,
  AGREEMENT_UPDATED_PUSH,
  INDUCTION_READ_UPDATED,
  INDUCTION_READ_UPDATED_PUSH,
  RESOURCE_ADDED,
  RESOURCE_ADDED_PUSH,
  APPLICATION_RECEIVED,
  HARVEST_RECEIVED,
  ALREADY_REGISTERED,
  APPLICATION_APPROVED,
  HARVEST_WELCOME,
  APPLICATION_WAITLISTED,
  APPLICATION_DECLINED,
  ACCOUNT_INVITE,
  HARVEST_INVITE,
  COORDINATOR_INVITE,
  STAFF_INVITE,
  PASSWORD_RESET,
  PASSWORD_SET,
  ADMIN_ACCESS_GRANTED,
  ADMIN_ACCESS_REMOVED,
  GAP_ALERT,
  GAP_ESCALATION,
  HARVEST_SHORT,
  APPLICATION_NEW,
  HARVEST_SIGNUP,
  TRAINING_OVERDUE_COORDINATOR,
  MOJ_RENEWAL_COORDINATOR,
  ROLE_CHANGE_REQUEST,
  ROLES_CHANGED,
  ACCOUNT_DELETED,
] as const satisfies readonly TemplateSpec[];

export type TemplateKey = (typeof TEMPLATES)[number]["key"];

export function templateByKey(key: string): TemplateSpec | null {
  return TEMPLATES.find((t) => t.key === key) ?? null;
}
