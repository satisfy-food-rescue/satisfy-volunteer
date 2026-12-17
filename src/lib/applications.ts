import "server-only";
// Signing up to volunteer, shared by the website's /sign-up action and the
// native app's POST /api/mobile/apply so both follow the same rules. Signing
// up for the regular roles (the warehouse and the road) sends an application
// to the coordinator, and approving it (approveSignUp, from Admin >
// Applications) creates the account. Harvests are different: they are
// approved straight away into the harvest pool, as harvest volunteers need no
// interview or in-person training.
//
// There are two forms. The standard one is for the regular roles, and the
// Harvest only one (`form: "HARVEST"`) for harvests. People fill in both.
// Each is its own application, so waitlisting or declining someone for the
// warehouse never holds up their harvests. App builds before 1.0.11 still
// offer harvests on the standard form: that sign-up is split the same way.
import { z } from "zod";
import type { SignUpField, SignUpInput } from "@satisfy/core/api";
import type { Application, Prisma, Volunteer } from "@/generated/prisma/client";
import { db } from "./db";
import { HARVEST_ROLE, REGULAR_ROLES, ROLE_LABEL, SHIFT_KINDS, TRAINING_ROLE, fullName, harvestOnly as volunteersForHarvestOnly, isRegularRole, normaliseEmail, sortRoles, type ApplicationSource, type VolunteerRole } from "./domain";
import { changeRoles, openRolePeriods } from "./roles";
import { sendSignInLink } from "./auth";
import type { ActionResult } from "./volunteer-actions";
import { queueCoordinatorEmail, queueEmail } from "./emails";
import * as T from "./email-templates";
import { LIMITS, take } from "./rate-limit";
import { ORG } from "./brand";

const phone = (missing: string) =>
  z
    .string(missing)
    .trim()
    .min(1, missing)
    .max(30, "That phone number is too long.")
    .refine((v) => /^[\d\s()+-]+$/.test(v) && v.replace(/\D/g, "").length >= 7, "Enter a phone number with at least 7 digits.");

const required = (missing: string, max: number) => z.string(missing).trim().min(1, missing).max(max, `Keep this under ${max} characters.`);

export const signUpSchema = z.object({
  firstName: required("Enter your first name.", 60),
  lastName: required("Enter your last name.", 60),
  email: z.string("Enter your email address.").trim().min(1, "Enter your email address.").pipe(z.email("Enter a valid email address.")),
  phone: phone("Enter a phone number we can call you on."),
  // Missing (not blank) from app builds before 1.0.11, which do not ask.
  streetAddress: required("Enter your street address.", 120).optional(),
  suburb: required("Enter your suburb or town.", 60),
  postcode: z.string("Enter your postcode.").trim().min(1, "Enter your postcode.").regex(/^\d{4}$/, "Enter a postcode with 4 digits, like 7400.").optional(),
  interests: z.array(z.enum(SHIFT_KINDS, "Choose from the ways to help listed."), "Choose at least one way you would like to help.").min(1, "Choose at least one way you would like to help."),
  availability: required("Tell us when you are usually free.", 300),
  emergencyName: required("Enter your emergency contact's name.", 80),
  emergencyPhone: phone("Enter your emergency contact's phone number."),
  message: z.string("Keep your message under 1000 characters.").trim().max(1000, "Keep your message under 1000 characters.").default(""),
  privacy: z.literal(true, "Please confirm you have read the privacy policy."),
  form: z.enum(["STANDARD", "HARVEST"]).default("STANDARD"),
}) satisfies z.ZodType<SignUpInput>;

const FIELDS = Object.keys(signUpSchema.shape).filter((k) => k !== "form") as SignUpField[];
const isField = (k: unknown): k is SignUpField => typeof k === "string" && (FIELDS as string[]).includes(k);

/** A message for each field that needs fixing, in form order. */
export type SignUpErrors = Partial<Record<SignUpField, string>>;

export type SignUpResult =
  | { ok: true; message: string }
  /** `fields` is set when the form needs fixing; `error` is then its first message. */
  | { ok: false; status: 400 | 429; error: string; fields?: SignUpErrors };

/** Checks and records a sign-up from `ip`. The reply does not say whether the
 *  address already has an account: an active volunteer or coordinator is
 *  emailed to sign in instead, and a second sign-up while one is waiting
 *  updates it. Callers revalidate /admin on success. */
export async function submitSignUp(raw: unknown, source: ApplicationSource, ip: string): Promise<SignUpResult> {
  // The Harvest only form has nothing to choose, so what it sends as
  // interests never matters.
  const harvestForm = typeof raw === "object" && raw !== null && "form" in raw && raw.form === "HARVEST";
  const parsed = signUpSchema.safeParse(harvestForm ? { ...raw, interests: [HARVEST_ROLE] } : raw);
  if (!parsed.success) {
    const found: SignUpErrors = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (isField(key)) found[key] ??= issue.message;
    }
    const fields: SignUpErrors = Object.fromEntries(FIELDS.filter((f) => found[f]).map((f) => [f, found[f]]));
    const first = Object.values(fields)[0];
    return first ? { ok: false, status: 400, error: first, fields } : { ok: false, status: 400, error: "Please check the form." };
  }
  const d = parsed.data;
  const email = normaliseEmail(d.email);
  if (!take(`apply:email:${email}`, LIMITS.applyPerEmail) || !take(`apply:ip:${ip}`, LIMITS.applyPerIp)) {
    return { ok: false, status: 429, error: `We have had a few sign-ups from you already. Please try again in an hour, or email ${ORG.coordinatorEmail}.` };
  }
  const message = `Thanks, ${d.firstName}. We have your application and will be in touch soon.`;

  const existing = await db.volunteer.findUnique({ where: { email } });
  if (existing?.status === "ACTIVE") {
    await queueEmail(existing, T.alreadyRegistered({ firstName: existing.firstName, wants: wantsMore(existing, d.interests) }));
    return { ok: true, message };
  }

  const contact = {
    firstName: d.firstName,
    lastName: d.lastName,
    phone: d.phone,
    // Undefined (an older app build) leaves what is already on file.
    streetAddress: d.streetAddress,
    suburb: d.suburb,
    postcode: d.postcode,
    emergencyName: d.emergencyName,
    emergencyPhone: d.emergencyPhone,
  };
  const about = { availability: d.availability, message: d.message || null };
  const regular = sortRoles(d.interests.filter((r) => r !== HARVEST_ROLE));
  // Regular roles first, so someone signing up for both is told about that
  // application before their harvest welcome arrives.
  if (regular.length > 0) await applyForRegularRoles(email, { ...contact, ...about, interests: regular }, source);
  if (d.interests.some((r) => r === HARVEST_ROLE)) await signUpForHarvests(email, existing, { ...contact, ...about }, source);
  return { ok: true, message };
}

type Details = Pick<Prisma.ApplicationCreateInput, "phone" | "streetAddress" | "suburb" | "postcode" | "emergencyName" | "emergencyPhone"> & {
  firstName: string;
  lastName: string;
  suburb: string;
  availability: string;
  message: string | null;
};

const OPEN = { in: ["PENDING", "WAITLISTED"] as ("PENDING" | "WAITLISTED")[] };

/** The application for the regular roles that is waiting for this address,
 *  pending or on the waiting list. */
function waitingForRegularRoles(email: string) {
  return db.application.findFirst({ where: { email, status: OPEN, interests: { hasSome: [...REGULAR_ROLES] } }, orderBy: { submittedAt: "desc" } });
}

/** An application for the regular roles, for the coordinator to review.
 *  Someone correcting their details keeps their place in the queue (or on
 *  the waiting list), and the coordinator is not told twice. */
async function applyForRegularRoles(email: string, details: Details & { interests: VolunteerRole[] }, source: ApplicationSource): Promise<void> {
  const waiting = await waitingForRegularRoles(email);
  if (waiting) {
    await db.application.update({ where: { id: waiting.id }, data: details });
    return;
  }
  const application = await db.application.create({ data: { ...details, email, source } });
  const interests = details.interests.map((r) => ROLE_LABEL[r]);
  await queueEmail({ applicationId: application.id, firstName: details.firstName, lastName: details.lastName, email }, T.applicationReceived({ firstName: details.firstName, interests }), `application-received:${application.id}`);
  await queueCoordinatorEmail(
    { roles: details.interests },
    T.applicationNew({ applicationId: application.id, name: `${details.firstName} ${details.lastName}`, source: source === "APP" ? "app" : "website", suburb: details.suburb, interests, availability: details.availability, message: details.message }),
    `application-new:${application.id}`,
  );
}

/** Harvests: approved straight away into the harvest pool, whatever happens
 *  to an application for the regular roles. Only brand-new addresses are: an
 *  account that is not active (deactivated, deleted) waits for a
 *  coordinator, who is warned that approving reactivates it. */
async function signUpForHarvests(email: string, existing: Volunteer | null, details: Details, source: ApplicationSource): Promise<void> {
  const name = `${details.firstName} ${details.lastName}`;
  const from = source === "APP" ? "app" : "website";
  // Already waiting for a coordinator to bring their account back.
  const waiting = await db.application.findFirst({ where: { email, status: OPEN, interests: { has: HARVEST_ROLE } }, orderBy: { submittedAt: "desc" } });
  if (waiting) {
    // An older application for harvests and more keeps its own availability and message.
    const { availability, message, ...contact } = details;
    await db.application.update({ where: { id: waiting.id }, data: waiting.interests.length === 1 ? { ...contact, availability, message } : contact });
    return;
  }
  const application = await db.application.create({ data: { ...details, interests: [HARVEST_ROLE], email, source } });
  if (!existing) {
    const approved = await approveSignUp(null, application.id);
    const volunteerId = approved.ok ? (await db.application.findUnique({ where: { id: application.id }, select: { volunteerId: true } }))?.volunteerId : null;
    if (volunteerId) {
      await queueCoordinatorEmail(
        { roles: [HARVEST_ROLE] },
        T.harvestSignup({ volunteerId, name, source: from, suburb: details.suburb, availability: details.availability, message: details.message }),
        `harvest-signup:${application.id}`,
      );
      return;
    }
    // Could not approve it (an account in the way): it waits for review.
  }
  await queueEmail({ applicationId: application.id, firstName: details.firstName, lastName: details.lastName, email }, T.harvestReceived({ firstName: details.firstName }), `application-received:${application.id}`);
  await queueCoordinatorEmail(
    { roles: [HARVEST_ROLE] },
    T.applicationNew({ applicationId: application.id, name, source: from, suburb: details.suburb, interests: [ROLE_LABEL[HARVEST_ROLE]], availability: details.availability, message: details.message }),
    `application-new:${application.id}`,
  );
}

/** What someone with an account was asking for that they cannot do yet, so
 *  the email sending them to sign in can say how. */
function wantsMore(v: Pick<Volunteer, "role" | "roles">, interests: readonly VolunteerRole[]): "HARVEST" | "REGULAR" | null {
  if (v.role !== "VOLUNTEER") return null;
  if (volunteersForHarvestOnly(v) && interests.some(isRegularRole)) return "REGULAR";
  return interests.includes(HARVEST_ROLE) && !v.roles.includes(HARVEST_ROLE) ? "HARVEST" : null;
}

/** Who approved it: a coordinator, or null when it was approved
 *  automatically (harvests alone). */
type Actor = Pick<Volunteer, "id" | "firstName"> | null;

/** Where someone starts: in training, unless harvests are all they want to
 *  do, since harvest volunteers skip the in-person stages. Their interests
 *  stay on the application for the coordinator choosing their role later. */
export function startingRoles(interests: readonly VolunteerRole[]): VolunteerRole[] {
  const harvest = interests.includes(HARVEST_ROLE);
  const regular = interests.some(isRegularRole) || !harvest;
  return sortRoles([...(regular ? [TRAINING_ROLE] : []), ...(harvest ? [HARVEST_ROLE] : [])]);
}

/** What approving adds for someone already volunteering: training for the
 *  regular roles, unless they are in training or hold one already, and the
 *  harvest pool. */
function rolesToAdd(have: readonly VolunteerRole[], interests: readonly VolunteerRole[]): VolunteerRole[] {
  const regular = interests.some(isRegularRole) && !have.some((r) => r === TRAINING_ROLE || isRegularRole(r));
  const harvest = interests.includes(HARVEST_ROLE) && !have.includes(HARVEST_ROLE);
  return [...(regular ? [TRAINING_ROLE] : []), ...(harvest ? [HARVEST_ROLE] : [])];
}

/** Whether approving can go ahead for the account that uses the address:
 *  none, one that is not active, or a volunteer it gives something new. */
export function canApproveFor(account: Pick<Volunteer, "status" | "role" | "roles"> | null | undefined, interests: readonly VolunteerRole[]): boolean {
  return !account || account.status !== "ACTIVE" || (account.role === "VOLUNTEER" && rolesToAdd(account.roles, interests).length > 0);
}

/** The roles of an application for the regular roles still waiting for this
 *  address, for the harvest welcome to mention. */
async function regularRolesWaiting(email: string): Promise<string[]> {
  return (await waitingForRegularRoles(email))?.interests.filter(isRegularRole).map((r) => ROLE_LABEL[r]) ?? [];
}

/** Approves a pending or waitlisted application: a new account, or a returning volunteer's
 *  old one reactivated with its history and training. Someone who signs up
 *  comes back as a volunteer, never as a coordinator: a former coordinator's
 *  access is only given back from Admin > Coordinators. Emails them a link to
 *  set a password. Someone already volunteering (in the harvest pool, say)
 *  keeps their account and gains the roles they asked for. */
export async function approveSignUp(actor: Actor, id: string): Promise<ActionResult> {
  const app = await db.application.findUnique({ where: { id } });
  if (!app || (app.status !== "PENDING" && app.status !== "WAITLISTED")) return { ok: false, error: "Application already reviewed." };
  const email = normaliseEmail(app.email);
  const existing = await db.volunteer.findUnique({ where: { email } });
  if (existing?.status === "ACTIVE") {
    if (!canApproveFor(existing, app.interests)) return { ok: false, error: `${fullName(existing)} already has an active account with this email. Decline this application and update their profile instead.` };
    return addRoles(actor, app, existing);
  }
  const roles = startingRoles(app.interests);
  // Harvest volunteers skip the initial visit. Everyone else books their own,
  // online, once their induction is done.
  const harvestOnly = !roles.includes(TRAINING_ROLE);
  // Undefined leaves a returning volunteer's existing value alone.
  const details = {
    firstName: app.firstName, lastName: app.lastName, phone: app.phone ?? undefined,
    streetAddress: app.streetAddress ?? undefined, suburb: app.suburb ?? undefined, postcode: app.postcode ?? undefined,
    availabilityNote: app.availability,
    emergencyName: app.emergencyName ?? undefined, emergencyPhone: app.emergencyPhone ?? undefined,
  };
  const wasCoordinator = existing?.role === "ADMIN";
  // Someone coming back keeps their account, history and training records.
  const volunteer = await db.$transaction(async (tx) => {
    if (existing) {
      await changeRoles(existing.id, existing.roles, roles, tx);
      return tx.volunteer.update({ where: { id: existing.id }, data: { ...details, status: "ACTIVE", role: "VOLUNTEER" } });
    }
    const created = await tx.volunteer.create({ data: { ...details, roles, email, joinedAt: new Date() } });
    await openRolePeriods(tx, created.id, roles);
    return created;
  });
  await db.application.update({ where: { id }, data: { status: "APPROVED", reviewedAt: new Date(), volunteerId: volunteer.id, ...(actor ? {} : { reviewNote: "Approved automatically: harvests only" }) } });
  // What they were sent as an applicant joins their communication history.
  await db.email.updateMany({ where: { applicationId: id, volunteerId: null }, data: { volunteerId: volunteer.id } });
  await db.contactLog.create({
    data: existing
      ? { volunteerId: volunteer.id, authorId: actor?.id ?? null, kind: "STATUS_CHANGED", summary: `Signed up again. ${actor ? "Application approved" : "Signed up for harvests, so approved automatically,"} and account reactivated${wasCoordinator ? " as a volunteer, without coordinator access" : ""}.` }
      : { volunteerId: volunteer.id, authorId: actor?.id ?? null, kind: "ACCOUNT_CREATED", summary: actor ? "Application approved." : "Signed up for harvests, so approved automatically into the harvest pool." },
  });
  await queueEmail(volunteer, harvestOnly ? T.harvestWelcome({ firstName: volunteer.firstName, regularWaiting: await regularRolesWaiting(email) }) : T.applicationApproved({ firstName: volunteer.firstName }));
  const invited = await sendSignInLink(volunteer, volunteer.passwordHash || volunteer.lastSignInAt ? "PASSWORD_RESET" : "INVITE");
  return { ok: true, message: `${app.firstName} approved. ${existing ? `Their old account is active again${wasCoordinator ? ", as a volunteer" : ""}` : "Account created"}.${invited ? "" : " The sign-in invite could not be sent; resend it from their profile."}` };
}

/** Approves an application from someone already volunteering: usually a
 *  harvest volunteer whose application for the regular roles has come up.
 *  They keep their account, and already know how to sign in. */
async function addRoles(actor: Actor, app: Application, volunteer: Volunteer): Promise<ActionResult> {
  const adding = rolesToAdd(volunteer.roles, app.interests);
  await changeRoles(volunteer.id, volunteer.roles, [...volunteer.roles, ...adding]);
  await db.application.update({ where: { id: app.id }, data: { status: "APPROVED", reviewedAt: new Date(), volunteerId: volunteer.id, ...(actor ? {} : { reviewNote: "Approved automatically: harvests only" }) } });
  await db.email.updateMany({ where: { applicationId: app.id, volunteerId: null }, data: { volunteerId: volunteer.id } });
  const added = adding.map((r) => (r === TRAINING_ROLE ? "training" : "the harvest pool")).join(" and ");
  await db.contactLog.create({ data: { volunteerId: volunteer.id, authorId: actor?.id ?? null, kind: "STATUS_CHANGED", summary: `Application approved: ${added} added to their roles.` } });
  await queueEmail(volunteer, adding.includes(TRAINING_ROLE) ? T.applicationApproved({ firstName: volunteer.firstName }) : T.harvestWelcome({ firstName: volunteer.firstName, regularWaiting: [] }));
  return { ok: true, message: `${app.firstName} approved. They already had an account, so ${added} ${adding.length === 1 ? "has" : "have"} been added to it.` };
}
