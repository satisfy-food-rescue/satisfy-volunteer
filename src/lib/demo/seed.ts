// Demo data. Everything is relative to today (NZ) so the demo never looks
// stale, and a deterministic PRNG makes a reseed on the same day identical.
// Wipes every table first, so it refuses to run against production data.
import type { AssignmentSource, AssignmentStatus, ContactLogKind, TrainingMethod } from "@/generated/prisma/client";
import { db } from "../db";
import {
  addDays,
  addMonths,
  dateToISO,
  daysBetween,
  isoToDate,
  isWeekday,
  nzInstant,
  todayISO,
  weekdayOf,
  weekMonday,
} from "../dates";
import { ABSENCE_REASON_LABEL, INITIAL_VISIT_CODE, type AbsenceReason, type RegularFrequency, type VolunteerRole } from "../domain";
import { slotOccurs, type SlotPattern } from "@satisfy/core/slots";
import { CONTACTS_CHECK_KEY, type SiteContact, type SiteFormAnswers } from "@satisfy/core/site-form";
import * as T from "../email-templates";
import { runCoverChecks } from "../cover";
import { runMojReminders } from "../reminders";
import { withCapturedEmails } from "../emails";
import { env, isDemo } from "../env";
import { IMPACT_META_KEY } from "../impact";
import { hashPassword } from "../passwords";
import { DEMO_PASSWORD, PERSONAS, personaEmail } from "../personas";
import { createReferenceData } from "../reference-data";
import { ORG } from "../brand";

// ---------------------------------------------------------------------------
// Deterministic randomness
// ---------------------------------------------------------------------------
const PRNG_SEED = 20261234;
let seedState = PRNG_SEED;
function rand(): number {
  seedState |= 0;
  seedState = (seedState + 0x6d2b79f5) | 0;
  let t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
/** A date no earlier than a few days after `fromISO` (when someone joined),
 *  and no later than yesterday. */
const afterJoining = (fromISO: string, iso: string): string => {
  const earliest = addDays(fromISO, 3);
  const latest = addDays(TODAY, -1);
  return iso < earliest ? (earliest < latest ? earliest : latest) : iso > latest ? latest : iso;
};

let TODAY = "";
const TRAINING_STAGES = 4;
const WEEKS_BACK = 26;
const WEEKS_FORWARD = 8;

function emailFor(first: string, last: string) {
  return `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, "") + "@example.nz";
}
function phone() {
  return `02${randInt(1, 9)} ${randInt(100, 999)} ${randInt(1000, 9999)}`;
}
const SUBURBS = [
  "Rangiora", "Rangiora", "Rangiora", "Kaiapoi", "Kaiapoi", "Woodend", "Pegasus",
  "Oxford", "Amberley", "Belfast", "Redwood", "Northwood", "Ohoka", "Swannanoa",
  "Fernside", "Waikuku Beach", "Cust", "Loburn",
];
const POSTCODES: Record<string, string> = {
  Rangiora: "7400", Kaiapoi: "7630", Woodend: "7610", Pegasus: "7612", Oxford: "7430", Amberley: "7410", Belfast: "8051", Redwood: "8051", Northwood: "8051",
  Ohoka: "7692", Swannanoa: "7475", Fernside: "7471", "Waikuku Beach": "7402", Cust: "7444", Loburn: "7472", "Christchurch Central": "8011",
};
const STREETS = ["Sample Street", "Example Road", "Demo Lane", "Placeholder Avenue"];
/** A made-up street address, with the real suburb's postcode. Counted, not
 *  random, so adding one does not change the rest of the demo. */
let addressSeq = 0;
function address(suburb: string) {
  addressSeq++;
  return { streetAddress: `${(addressSeq * 7) % 120 + 1} ${STREETS[addressSeq % STREETS.length]}`, suburb, postcode: POSTCODES[suburb] ?? null };
}

// ---------------------------------------------------------------------------
// Volunteers
// ---------------------------------------------------------------------------
type VolSpec = {
  key?: string;
  first: string;
  last: string | null;
  born: number;
  roles: VolunteerRole[];
  slots?: { template: string; weekday: number; frequency?: RegularFrequency; weekOfMonth?: number }[];
  lastMinute?: boolean;
  admin?: boolean;
  /** An employee: role STAFF, the Employee role, and the shift types and
   *  weekdays they are usually the staff member on. */
  staff?: { template: string; weekdays: number[] }[];
  /** A first aid certificate gained this many days ago, lasting two years. */
  firstAidDaysAgo?: number;
  joinedYearsAgo?: number;
  /** For someone newer than a year: overrides joinedYearsAgo. */
  joinedDaysAgo?: number;
  /** Still in training: since this many days ago, with this many of the T1
   *  to T4 stages done. */
  training?: { sinceDays: number; stagesDone: number };
  notes?: string;
  availability?: string;
};

const W = "warehouse-am";
const DA_RK = "da-rangiora-kaiapoi";
const DA_CN = "da-chch-north";
const DA_HU = "da-hurunui";
const VD_HU = "vd-hurunui";
const HV = "harvest";

/** Sample site induction for the demo's Loburn harvests. */
const LOBURN_INDUCTION = "Sample wording for the demo.\n\nPark on the grass by the gate and walk up the drive; the owners' dogs are friendly but stay out of the paddock with the ram.\n\nThe first aid kit and water are in the shed by the house. Your harvest lead has the owners' number.\n\nOnly use the orchard ladders the lead hands out, on firm, level ground, and never stand on the top two rungs.\n\nWear a hat and sunscreen, drink water every half hour, and tell the lead if you feel unwell.";

const VOLUNTEERS: VolSpec[] = [
  { key: "phillipa", first: "Phillipa", last: null, born: 1978, roles: ["WAREHOUSE"], admin: true, joinedYearsAgo: 3 },
  // Monday warehouse
  { first: "Brian", last: "Tweedie", born: 1954, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 1 }], joinedYearsAgo: 6 },
  { first: "Judith", last: "Alcock", born: 1958, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 1 }, { template: W, weekday: 3 }], joinedYearsAgo: 4 },
  { first: "Rangi", last: "Parata", born: 1961, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 1 }, { template: W, weekday: 4 }], joinedYearsAgo: 2 },
  { first: "Sue", last: "Hollander", born: 1956, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 1 }], joinedYearsAgo: 7 },
  { first: "Peter", last: "Mackintosh", born: 1950, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 1 }], joinedYearsAgo: 9, firstAidDaysAgo: 800, notes: "Prefers the weighing station. Bad knee, avoid heavy lifting." },
  { first: "Lesley", last: "Cunningham", lastMinute: true, born: 1963, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 1 }, { template: W, weekday: 5 }], joinedYearsAgo: 1 },
  // Tuesday warehouse
  { key: "margaret", first: "Margaret", last: "Fairweather", born: 1958, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 2 }, { template: W, weekday: 4 }], joinedYearsAgo: 5, firstAidDaysAgo: 210, notes: "Great with new volunteers. Happy to buddy inductees." },
  { first: "Graham", last: "Lister", born: 1952, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 2 }], joinedYearsAgo: 8 },
  { first: "Hine", last: "Tauwhare", born: 1966, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 2 }], joinedYearsAgo: 2 },
  { first: "Wendy", last: "Bruce", born: 1959, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 2 }], joinedYearsAgo: 3 },
  { first: "Alan", last: "Prebble", born: 1955, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 2 }], joinedYearsAgo: 6 },
  { first: "Carol", last: "Dunlop", born: 1957, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 2 }], joinedYearsAgo: 4 },
  // Wednesday warehouse
  { first: "Colin", last: "Baxter", born: 1951, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 3 }], joinedYearsAgo: 9 },
  { first: "Kathy", last: "Moriarty", born: 1960, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 3 }], joinedYearsAgo: 2 },
  { first: "Te Aroha", last: "Waaka", lastMinute: true, born: 1975, roles: ["WAREHOUSE", "HARVEST"], slots: [{ template: W, weekday: 3 }], joinedYearsAgo: 1, firstAidDaysAgo: 120 },
  { first: "Dennis", last: "Ford", born: 1953, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 3 }], joinedYearsAgo: 5 },
  { first: "Pauline", last: "Hewitt", born: 1956, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 3 }], joinedYearsAgo: 7 },
  // Thursday warehouse
  { first: "Barbara", last: "Kemp", born: 1954, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 4 }], joinedYearsAgo: 6 },
  { first: "Mike", last: "Sutherland", born: 1949, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 4 }], joinedYearsAgo: 10 },
  { first: "Anne", last: "Whitfield", born: 1962, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 4 }], joinedYearsAgo: 3 },
  { first: "Sione", last: "Tuilagi", lastMinute: true, born: 1980, roles: ["WAREHOUSE", "HARVEST"], slots: [{ template: W, weekday: 4 }], joinedYearsAgo: 1 },
  // Friday warehouse
  { first: "Ngaire", last: "Puketapu", born: 1957, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 5 }], joinedYearsAgo: 4 },
  { first: "Frank", last: "Doyle", born: 1948, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 5 }], joinedYearsAgo: 9 },
  { first: "Robyn", last: "Ashworth", born: 1959, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 5, frequency: "MONTHLY", weekOfMonth: 1 }], joinedYearsAgo: 2, availability: "The first Friday of the month; looks after her grandchildren the rest." },
  { first: "Kevin", last: "Marshall", born: 1955, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 5, frequency: "FORTNIGHTLY" }], joinedYearsAgo: 5, availability: "Every second Friday; shares a car with his brother." },
  { first: "Liz", last: "Stratford", born: 1968, roles: ["WAREHOUSE"], slots: [{ template: W, weekday: 5 }], joinedYearsAgo: 1 },
  // Driver help, Rangiora / Kaiapoi route
  { first: "Trevor", last: "Hansen", born: 1952, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_RK, weekday: 1 }], joinedYearsAgo: 7 },
  { first: "Moana", last: "Rikihana", lastMinute: true, born: 1970, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_RK, weekday: 2 }], joinedYearsAgo: 2 },
  { key: "tony", first: "Tony", last: "Ratana", born: 1963, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_RK, weekday: 3 }], joinedYearsAgo: 3, notes: "Knows the Kaiapoi stores well. Sometimes covers Fridays." },
  { first: "Ian", last: "Carmichael", born: 1954, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_RK, weekday: 4 }], joinedYearsAgo: 5 },
  { first: "Debbie", last: "Ryan", born: 1965, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_RK, weekday: 5 }], joinedYearsAgo: 4 },
  // Driver help, Christchurch North route
  { first: "Gary", last: "Pemberton", born: 1950, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_CN, weekday: 1 }], joinedYearsAgo: 8 },
  { first: "Heather", last: "Lowe", born: 1958, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_CN, weekday: 2 }], joinedYearsAgo: 6 },
  { first: "Wiremu", last: "Kahui", born: 1972, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_CN, weekday: 3 }], joinedYearsAgo: 2, firstAidDaysAgo: 60 },
  { first: "Rachel", last: "Simmons", lastMinute: true, born: 1983, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_CN, weekday: 4 }], joinedYearsAgo: 1 },
  { first: "Norm", last: "Blackwell", born: 1947, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_CN, weekday: 5 }], joinedYearsAgo: 9 },
  // Hurunui route: fully volunteer-driven, Tuesday and Thursday
  { first: "Doug", last: "Fleming", born: 1953, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT", "VOLUNTEER_DRIVER"], slots: [{ template: VD_HU, weekday: 2 }], joinedYearsAgo: 6 },
  { first: "Jan", last: "Ravenscroft", born: 1956, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT", "VOLUNTEER_DRIVER"], slots: [{ template: VD_HU, weekday: 4 }], joinedYearsAgo: 4 },
  { first: "Steve", last: "Kirkwood", lastMinute: true, born: 1958, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT", "VOLUNTEER_DRIVER"], joinedYearsAgo: 3, availability: "Flexible most weekday mornings. Happy to be called last-minute.", notes: "Backup driver for the Hurunui route." },
  { first: "Pat", last: "Whyte", born: 1951, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_HU, weekday: 2 }], joinedYearsAgo: 5 },
  { first: "Mere", last: "Tainui", born: 1960, roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], slots: [{ template: DA_HU, weekday: 4 }], joinedYearsAgo: 3 },
  // Harvest pool only
  { key: "emma", first: "Emma", last: "Whitcombe", born: 1992, roles: ["HARVEST"], joinedYearsAgo: 1, availability: "Weekends and school holidays for harvests." },
  { first: "Josh", last: "Tairoa", born: 1988, roles: ["HARVEST"], joinedYearsAgo: 2, availability: "Saturdays." },
  { first: "Fiona", last: "Grant", lastMinute: true, born: 1971, roles: ["WAREHOUSE", "HARVEST"], joinedYearsAgo: 4, firstAidDaysAgo: 400 },
  { first: "Ravi", last: "Naidoo", lastMinute: true, born: 1979, roles: ["WAREHOUSE", "HARVEST"], joinedYearsAgo: 1 },
  // In training: a harvest volunteer who started training for a regular role
  // last week, and a newcomer half way through the stages (T3 marked not
  // applicable, as she did it at another food rescue).
  { first: "Kiri", last: "Tawhiri", born: 1990, roles: ["TRAINING", "HARVEST"], joinedYearsAgo: 1, training: { sinceDays: 8, stagesDone: 0 }, availability: "Weekday mornings now the kids are at school." },
  { first: "Grace", last: "Liu", born: 1997, roles: ["TRAINING"], joinedDaysAgo: 40, training: { sinceDays: 40, stagesDone: 2 }, availability: "Monday and Wednesday mornings." },
  // Employees: the warehouse supervisor and the two staff drivers volunteers
  // work alongside. Dave runs the van loading session, Kim the manual
  // handling refresher.
  { key: "dave", first: "Dave", last: "Hollis", born: 1971, roles: ["STAFF"], staff: [{ template: DA_RK, weekdays: [1, 2, 3, 4, 5] }], joinedYearsAgo: 4, firstAidDaysAgo: 300 },
  { first: "Kim", last: "Brosnan", born: 1980, roles: ["STAFF"], staff: [{ template: W, weekdays: [1, 2, 3, 4, 5] }], joinedYearsAgo: 3, firstAidDaysAgo: 500 },
  { first: "Sam", last: "Tamatea", born: 1987, roles: ["STAFF"], staff: [{ template: DA_CN, weekdays: [1, 2, 3, 4, 5] }], joinedYearsAgo: 2 },
  // Brand-new volunteer, signed up on the website and approved two days ago, no training yet
  { key: "jess", first: "Jess", last: "Moorhouse", born: 2001, roles: ["TRAINING"], joinedYearsAgo: 0, availability: "Tuesday and Thursday mornings during uni term." },
];

// ---------------------------------------------------------------------------
/** Replaces everything in the database with fresh demo data for today. Only
 *  wipes a database that holds nothing but demo data: one this seed wrote, or
 *  one with no people in it yet. DEMO_MODE alone is not enough, since a demo
 *  deployment given production's DATABASE_URL by mistake has it set. */
export async function seedDemo() {
  if (env().NODE_ENV === "production" && !isDemo()) {
    throw new Error("Refusing to wipe a production database: the demo seed only runs with DEMO_MODE=1.");
  }
  await assertDemoDatabase();
  TODAY = todayISO();
  seedState = PRNG_SEED;
  console.log(`Seeding Satisfy demo relative to ${TODAY}`);

  // Phones and browsers signed in as a persona keep their session and push
  // token across the daily reseed. Volunteer ids change, so they are
  // re-linked by email.
  const kept = await db.volunteer.findMany({
    where: { email: { in: PERSONAS.map((p) => p.email) } },
    select: { email: true, sessions: true, pushTokens: true },
  });

  // Wipe in dependency order.
  await db.email.deleteMany();
  await db.contactLog.deleteMany();
  await db.documentAcknowledgement.deleteMany();
  await db.document.deleteMany();
  await db.mojCheck.deleteMany();
  await db.emailTemplate.deleteMany();
  await db.announcement.deleteMany();
  await db.sessionRsvp.deleteMany();
  await db.trainingRecord.deleteMany();
  await db.trainingSession.deleteMany();
  await db.trainingModule.deleteMany();
  await db.assignment.deleteMany();
  await db.absence.deleteMany();
  await db.regularSlot.deleteMany();
  await db.shift.deleteMany();
  await db.shiftTemplate.deleteMany();
  await db.donor.deleteMany();
  await db.route.deleteMany();
  await db.recipient.deleteMany();
  await db.application.deleteMany();
  await db.volunteer.deleteMany();
  // The impact figures come from Satisfy's website, not the demo data.
  await db.meta.deleteMany({ where: { key: { not: IMPACT_META_KEY } } });

  const ref = await createReferenceData(db);
  // Demo only, until Phillipa sends the module names: the four in-person
  // stages every regular role does, once and in order after the initial
  // visit (harvest volunteers skip them), and a harvest-only module, which
  // anyone joining the harvest pool does even when the rest of their
  // training is current.
  await db.trainingModule.updateMany({ where: { order: { gte: 2 } }, data: { order: { increment: TRAINING_STAGES } } });
  let before = ref.moduleIds.get(INITIAL_VISIT_CODE)!;
  for (let n = 1; n <= TRAINING_STAGES; n++) {
    const row = await db.trainingModule.create({
      data: { code: `T${n}`, name: `T${n} in-person training`, description: `In-person training with a supervisor, stage ${n} of ${TRAINING_STAGES}. The supervisor records it on the day.`, validityMonths: null, requiredRoles: ["TRAINING", "WAREHOUSE", "DISTRIBUTION", "SITE_SUPPORT", "VOLUNTEER_DRIVER", "DRIVERS_ASSISTANT"], mandatoryBeforeFirstShift: false, delivery: "IN_PERSON", order: 1 + n, prerequisiteId: before },
    });
    ref.moduleIds.set(row.code, row.id);
    before = row.id;
  }
  const ladders = await db.trainingModule.create({
    data: {
      code: "LADDERS_SUN_SAFETY", name: "Ladders and Sun Safety", description: "Working safely up a ladder and out in the sun at a harvest. Refreshed every 12 months.", validityMonths: 12, requiredRoles: ["HARVEST"], mandatoryBeforeFirstShift: false, delivery: "ONLINE_CONFIRM", order: 100,
      content: [
        "Sample wording for the demo.",
        "Only use the orchard ladders the harvest lead hands out, set up on firm, level ground. Keep three points of contact, never stand on the top two rungs, and move the ladder rather than reaching.",
        "Slip, slop, slap and wrap: sunscreen before you arrive and again at morning tea, a hat with a brim, sunglasses, and a water bottle you refill at every break.",
        "Harvests are often on private property. Stay where the harvest lead shows you, leave gates as you found them, and ask before taking photos.",
      ].join("\n\n"),
    },
  });
  ref.moduleIds.set(ladders.code, ladders.id);
  // Employees do the refreshers everyone does, and food safety.
  await db.trainingModule.updateMany({ where: { code: { in: ["MANUAL_HANDLING", "SLIPS_TRIPS_FALLS", "FOOD_SAFETY"] } }, data: { requiredRoles: { push: "STAFF" } } });
  const templateRows = await db.shiftTemplate.findMany();
  const templates = new Map<string, { id: string; kind: string; name: string; start: string; end: string; capacity: number; needed: number; weekdays: number[] }>();
  for (const [key, id] of ref.templateIds) {
    const t = templateRows.find((r) => r.id === id)!;
    templates.set(key, { id, kind: t.kind, name: t.name, start: t.startTime, end: t.endTime, capacity: t.capacity, needed: t.needed, weekdays: t.weekdays });
  }
  const moduleRows = await db.trainingModule.findMany();
  const modules = new Map<string, { id: string; name: string; validityMonths: number | null; requiredRoles: VolunteerRole[]; delivery: string }>();
  for (const [code, id] of ref.moduleIds) {
    const m = moduleRows.find((r) => r.id === id)!;
    modules.set(code, { id, name: m.name, validityMonths: m.validityMonths, requiredRoles: m.requiredRoles, delivery: m.delivery });
  }

  // Volunteers ---------------------------------------------------------------
  const vols = new Map<string, { id: string; first: string; last: string | null; email: string; roles: VolunteerRole[]; spec: VolSpec; joinedISO: string }>();
  const syncedAt = nzInstant(TODAY, "06:00");
  let infoodleSeq = 1041;
  const personaPassword = await hashPassword(DEMO_PASSWORD);
  for (const v of VOLUNTEERS) {
    const email = (v.key && personaEmail(v.key)) || emailFor(v.first, v.last ?? "volunteer");
    const yearsAgo = v.joinedYearsAgo ?? 2;
    const joined = v.key === "jess" ? isoToDate(addDays(TODAY, -2)) : v.joinedDaysAgo !== undefined ? isoToDate(addDays(TODAY, -v.joinedDaysAgo)) : isoToDate(addDays(TODAY, -(yearsAgo * 365 + randInt(0, 200))));
    const row = await db.volunteer.create({
      data: {
        firstName: v.first,
        lastName: v.last,
        email,
        phone: phone(),
        ...address(pick(SUBURBS)),
        birthYear: v.born,
        role: v.admin ? "ADMIN" : v.staff ? "STAFF" : "VOLUNTEER",
        passwordHash: v.key ? personaPassword : null,
        emailVerifiedAt: v.key ? joined : null,
        lastSignInAt: v.key && v.key !== "jess" ? nzInstant(addDays(TODAY, -randInt(1, 6)), "08:30") : null,
        roles: v.roles,
        isRegular: (v.slots?.length ?? 0) > 0,
        lastMinuteOk: v.lastMinute ?? false,
        emergencyName: v.admin || v.staff ? null : pick(["Partner", "Daughter", "Son", "Neighbour", "Sister", "Brother"]) + " - " + pick(["Chris", "Sam", "Jo", "Alex", "Pat", "Kim", "Nikau", "Mel"]),
        emergencyPhone: v.admin || v.staff ? null : phone(),
        availabilityNote: v.availability ?? (v.slots?.length ? "Regular weekly slot. Can occasionally cover other mornings with notice." : null),
        notes: v.notes ?? null,
        firstAidOn: v.firstAidDaysAgo === undefined ? null : isoToDate(addDays(TODAY, -v.firstAidDaysAgo)),
        firstAidExpiresOn: v.firstAidDaysAgo === undefined ? null : isoToDate(addMonths(addDays(TODAY, -v.firstAidDaysAgo), 24)),
        joinedAt: joined,
        infoodleId: v.staff ? null : `IF-${infoodleSeq++}`,
        infoodleSyncedAt: v.staff ? null : syncedAt,
      },
    });
    vols.set(v.key ?? `${v.first}-${v.last}`, { id: row.id, first: v.first, last: v.last, email, roles: v.roles, spec: v, joinedISO: dateToISO(joined) });
  }

  // Role history: how long each person has held each role. Regular volunteers
  // trained for nine to twelve weeks after joining (T4 comes at nine), then
  // sorted; driver help and driving came later.
  const periodRows: { volunteerId: string; role: VolunteerRole; startedOn: Date; endedOn: Date | null }[] = [];
  const latest = (iso: string) => (iso < TODAY ? iso : addDays(TODAY, -1));
  for (const v of vols.values()) {
    const add = (role: VolunteerRole, startISO: string, endISO: string | null = null) => periodRows.push({ volunteerId: v.id, role, startedOn: isoToDate(startISO), endedOn: endISO ? isoToDate(endISO) : null });
    if (v.spec.training) add("TRAINING", latest(addDays(TODAY, -v.spec.training.sinceDays)));
    else if (v.roles.includes("TRAINING")) add("TRAINING", v.joinedISO);
    const regular = v.roles.filter((r) => r !== "TRAINING" && r !== "HARVEST");
    let from = v.joinedISO;
    if (regular.length > 0 && !v.spec.admin && !v.spec.staff) {
      from = latest(addDays(v.joinedISO, randInt(64, 84)));
      add("TRAINING", v.joinedISO, from);
    }
    for (const [i, role] of regular.entries()) {
      if (i > 0) from = latest(addDays(from, randInt(60, 400)));
      add(role, from);
    }
    if (v.roles.includes("HARVEST")) add("HARVEST", latest(addDays(v.joinedISO, regular.length > 0 ? randInt(30, 300) : 0)));
  }
  await db.rolePeriod.createMany({ data: periodRows });
  const byName = (first: string, last: string) => vols.get(`${first}-${last}`)!;
  const phillipa = vols.get("phillipa")!;
  const margaret = vols.get("margaret")!;
  const tony = vols.get("tony")!;
  const jess = vols.get("jess")!;

  // Regular slots ------------------------------------------------------------
  // Fortnightly slots fall on this week's day; monthly ones on a week of the
  // month.
  const slotIndex = new Map<string, { volunteerId: string; pattern: SlotPattern }[]>(); // `${templateId}:${weekday}`
  for (const v of vols.values()) {
    for (const s of v.spec.slots ?? []) {
      const t = templates.get(s.template)!;
      const frequency = s.frequency ?? "WEEKLY";
      const startsOn = frequency === "FORTNIGHTLY" ? addDays(weekMonday(TODAY), s.weekday - 1) : null;
      const pattern: SlotPattern = { weekday: s.weekday, frequency, startsOn, weekOfMonth: frequency === "MONTHLY" ? (s.weekOfMonth ?? 1) : null };
      await db.regularSlot.create({ data: { volunteerId: v.id, templateId: t.id, weekday: s.weekday, frequency, startsOn: startsOn ? isoToDate(startsOn) : null, weekOfMonth: pattern.weekOfMonth } });
      const k = `${t.id}:${s.weekday}`;
      slotIndex.set(k, [...(slotIndex.get(k) ?? []), { volunteerId: v.id, pattern }]);
    }
  }
  /** Who holds a slot falling on this shift's day. */
  const regularsOn = (templateId: string, iso: string) => (slotIndex.get(`${templateId}:${weekdayOf(iso)}`) ?? []).filter((r) => slotOccurs(r.pattern, iso)).map((r) => r.volunteerId);

  // Employees' usual days -----------------------------------------------------
  const staffIndex = new Map<string, string>(); // `${templateId}:${weekday}` -> staffId
  for (const v of vols.values()) {
    for (const s of v.spec.staff ?? []) {
      const t = templates.get(s.template)!;
      for (const weekday of s.weekdays) {
        await db.staffSlot.create({ data: { templateId: t.id, weekday, staffId: v.id } });
        staffIndex.set(`${t.id}:${weekday}`, v.id);
      }
    }
  }

  // Shifts -------------------------------------------------------------------
  const rangeStart = addDays(weekMonday(TODAY), -7 * WEEKS_BACK);
  const rangeEnd = addDays(weekMonday(TODAY), 7 * WEEKS_FORWARD + 4);
  const shiftRows: { templateId: string; date: Date; startTime: string; endTime: string; capacity: number; needed: number; staffId: string | null }[] = [];
  for (let d = rangeStart; d <= rangeEnd; d = addDays(d, 1)) {
    if (!isWeekday(d)) continue;
    const wd = weekdayOf(d);
    for (const t of templates.values()) {
      if (!t.weekdays.includes(wd)) continue;
      shiftRows.push({ templateId: t.id, date: isoToDate(d), startTime: t.start, endTime: t.end, capacity: t.capacity, needed: t.needed, staffId: staffIndex.get(`${t.id}:${wd}`) ?? null });
    }
  }
  await db.shift.createMany({ data: shiftRows });
  const shifts = await db.shift.findMany({ orderBy: { date: "asc" } });
  const shiftsByDate = new Map<string, typeof shifts>();
  for (const s of shifts) {
    const iso = dateToISO(s.date);
    shiftsByDate.set(iso, [...(shiftsByDate.get(iso) ?? []), s]);
  }

  // Assignments from regular slots ------------------------------------------
  const assignmentRows: { shiftId: string; volunteerId: string; source: AssignmentSource; status: AssignmentStatus; absenceId?: string | null; createdAt?: Date }[] = [];
  for (const s of shifts) {
    const iso = dateToISO(s.date);
    const regulars = regularsOn(s.templateId, iso);
    const past = iso < TODAY;
    for (const volunteerId of regulars) {
      // Skip Jess-style newcomers (none have slots) and skip volunteers before their join date.
      let status: AssignmentStatus = "CONFIRMED";
      if (past) status = rand() < 0.035 ? "NO_SHOW" : "ATTENDED";
      assignmentRows.push({ shiftId: s.id, volunteerId, source: "REGULAR", status, createdAt: isoToDate(addDays(iso, -28)) });
    }
    // Occasional extra one-off booking on past warehouse shifts.
    if (past && s.templateId === templates.get(W)!.id && rand() < 0.35) {
      const extra = pick([byName("Steve", "Kirkwood"), byName("Fiona", "Grant"), byName("Ravi", "Naidoo"), byName("Rachel", "Simmons")]);
      if (!regulars.includes(extra.id)) {
        assignmentRows.push({ shiftId: s.id, volunteerId: extra.id, source: "BOOKED", status: rand() < 0.05 ? "NO_SHOW" : "ATTENDED", createdAt: isoToDate(addDays(iso, -randInt(2, 10))) });
      }
    }
  }
  await db.assignment.createMany({ data: assignmentRows });

  // Absences -----------------------------------------------------------------
  async function createAbsence(vol: { id: string }, startISO: string, endISO: string, reason: AbsenceReason, note: string | null, opts: { coverBy?: { id: string }; createdDaysBefore?: number } = {}) {
    const absence = await db.absence.create({
      data: { volunteerId: vol.id, startDate: isoToDate(startISO), endDate: isoToDate(endISO), reason, note, createdAt: isoToDate(addDays(startISO, -(opts.createdDaysBefore ?? randInt(3, 21)))) },
    });
    const affected = await db.assignment.findMany({
      where: { volunteerId: vol.id, shift: { date: { gte: isoToDate(startISO), lte: isoToDate(endISO) } } },
      include: { shift: true },
    });
    for (const a of affected) {
      await db.assignment.update({ where: { id: a.id }, data: { status: "RELEASED", absenceId: absence.id } });
      if (opts.coverBy) {
        const iso = dateToISO(a.shift.date);
        await db.assignment.create({
          data: { shiftId: a.shiftId, volunteerId: opts.coverBy.id, source: "COVER", status: iso < TODAY ? "ATTENDED" : "CONFIRMED", createdAt: isoToDate(addDays(iso, -randInt(1, 5))) },
        });
      }
    }
    return absence;
  }

  // Two upcoming absences that leave visible uncovered gaps.
  await createAbsence(byName("Brian", "Tweedie"), addDays(TODAY, 3), addDays(TODAY, 12), "HOLIDAY", "Fishing trip to the Sounds", { createdDaysBefore: 9 });
  await createAbsence(byName("Heather", "Lowe"), TODAY, addDays(TODAY, 6), "SICK", "Chest infection, doctor says a week off", { createdDaysBefore: 0 });
  // An upcoming absence already covered, so the calendar shows both states.
  const ngaireFriday = (() => { let d = addDays(TODAY, 7); while (weekdayOf(d) !== 5) d = addDays(d, 1); return d; })();
  await createAbsence(byName("Ngaire", "Puketapu"), addDays(ngaireFriday, -1), ngaireFriday, "OTHER", "Grandchild's school production", { coverBy: byName("Fiona", "Grant") });
  // A few past absences, mostly covered.
  await createAbsence(byName("Colin", "Baxter"), addDays(TODAY, -24), addDays(TODAY, -17), "HOLIDAY", "Gold Coast", { coverBy: byName("Steve", "Kirkwood") });
  await createAbsence(byName("Wendy", "Bruce"), addDays(TODAY, -45), addDays(TODAY, -44), "SICK", null, { coverBy: byName("Steve", "Kirkwood") });
  await createAbsence(byName("Gary", "Pemberton"), addDays(TODAY, -70), addDays(TODAY, -60), "HOLIDAY", "Visiting family in Nelson", { coverBy: byName("Steve", "Kirkwood") });
  await createAbsence(byName("Anne", "Whitfield"), addDays(TODAY, -100), addDays(TODAY, -94), "OTHER", "Jury service");
  await createAbsence(byName("Kevin", "Marshall"), addDays(TODAY, -130), addDays(TODAY, -117), "HOLIDAY", "Rarotonga", { coverBy: byName("Ravi", "Naidoo") });

  // Sam, the Christchurch North staff driver, is away for the first two
  // weekdays in a row from three days out: Phillipa drives the first, and the
  // second still needs someone, so the roster shows it.
  const sam = byName("Sam", "Tamatea");
  const samAway = (() => { let d = addDays(TODAY, 3); while (!isWeekday(d) || !isWeekday(addDays(d, 1))) d = addDays(d, 1); return d; })();
  await createAbsence(sam, samAway, addDays(samAway, 1), "OTHER", "Tangi in Gisborne", { createdDaysBefore: 1 });
  const cn = templates.get(DA_CN)!.id;
  await db.shift.updateMany({ where: { templateId: cn, date: isoToDate(samAway) }, data: { staffId: phillipa.id } });
  await db.shift.updateMany({ where: { templateId: cn, date: isoToDate(addDays(samAway, 1)) }, data: { staffId: null } });

  // Training sessions --------------------------------------------------------
  const nextWeekday = (from: string) => { let d = from; while (!isWeekday(d)) d = addDays(d, 1); return d; };

  // A short-notice cancellation on the next working day's route, inside the
  // route's last-minute window, so pushes and the coordinator alert show up.
  const lateISO = nextWeekday(addDays(TODAY, 1));
  const lateHolder = [DA_RK, DA_CN]
    .map((key) => regularsOn(templates.get(key)!.id, lateISO)[0])
    .map((id) => [...vols.values()].find((v) => v.id === id))
    .find((v) => v && v.id !== tony.id)!;
  await createAbsence(lateHolder, lateISO, lateISO, "SICK", "Rang in with a migraine", { createdDaysBefore: daysBetween(TODAY, lateISO) });
  const inductionISO = nextWeekday(addDays(TODAY, 5));
  const mhISO = nextWeekday(addDays(TODAY, 9));
  const rvsISO = nextWeekday(addDays(TODAY, 16));
  const pastSessionISO = nextWeekday(addDays(TODAY, -20));
  const warehouse = "Satisfy warehouse, Rangiora";
  // An open initial-visit slot new volunteers can book themselves.
  const dave = vols.get("dave")!;
  const kim = byName("Kim", "Brosnan");
  await db.trainingSession.create({ data: { trainerId: phillipa.id, moduleId: modules.get(INITIAL_VISIT_CODE)!.id, startsAt: nzInstant(inductionISO, "10:00"), endsAt: nzInstant(inductionISO, "11:00"), location: warehouse, capacity: 2, notes: "Includes a walk-through of the sorting floor and chiller." } });
  const sessionMH = await db.trainingSession.create({ data: { trainerId: kim.id, moduleId: modules.get("MANUAL_HANDLING")!.id, startsAt: nzInstant(mhISO, "12:30"), endsAt: nzInstant(mhISO, "13:15"), location: warehouse, capacity: 12, notes: "Straight after the morning sort. Hands-on refresher for anyone who prefers it to the online version." } });
  const sessionRVS = await db.trainingSession.create({ data: { trainerId: dave.id, moduleId: modules.get("ROUTE_VEHICLE_SAFETY")!.id, startsAt: nzInstant(rvsISO, "13:00"), endsAt: nzInstant(rvsISO, "14:30"), location: warehouse + " (loading bay)", capacity: 8, notes: "Bring your route notes. Includes a van loading demo in the bay." } });
  const sessionPast = await db.trainingSession.create({ data: { trainerId: kim.id, moduleId: modules.get("SLIPS_TRIPS_FALLS")!.id, startsAt: nzInstant(pastSessionISO, "12:30"), endsAt: nzInstant(pastSessionISO, "13:00"), location: warehouse, capacity: 12 } });

  // Training records ---------------------------------------------------------
  type Override = { daysToExpiry?: number; skip?: boolean; notApplicable?: string };
  const overrides = new Map<string, Override>();
  const ov = (v: { id: string }, code: string, o: Override) => overrides.set(`${v.id}:${code}`, o);
  // Due soon
  ov(margaret, "FOOD_SAFETY", { daysToExpiry: 18 });
  ov(byName("Sam", "Tamatea"), "MANUAL_HANDLING", { daysToExpiry: 12 });
  ov(byName("Graham", "Lister"), "MANUAL_HANDLING", { daysToExpiry: 12 });
  ov(byName("Wendy", "Bruce"), "SLIPS_TRIPS_FALLS", { daysToExpiry: 25 });
  ov(byName("Trevor", "Hansen"), "ROUTE_VEHICLE_SAFETY", { daysToExpiry: 9 });
  ov(byName("Gary", "Pemberton"), "MANUAL_HANDLING", { daysToExpiry: 27 });
  ov(byName("Doug", "Fleming"), "DRIVER_LICENCE_CHECK", { daysToExpiry: 20 });
  ov(byName("Kathy", "Moriarty"), "FOOD_SAFETY", { daysToExpiry: 6 });
  // Overdue
  ov(tony, "MANUAL_HANDLING", { daysToExpiry: -21 });
  ov(byName("Frank", "Doyle"), "SLIPS_TRIPS_FALLS", { daysToExpiry: -40 });
  ov(byName("Norm", "Blackwell"), "ROUTE_VEHICLE_SAFETY", { daysToExpiry: -10 });
  // Part way through the stages: T3 is next, T4 waits for it.
  ov(byName("Liz", "Stratford"), "T3", { skip: true });
  ov(byName("Liz", "Stratford"), "T4", { skip: true });
  // A stage that does not apply: Doug came to the Hurunui route as a driver.
  ov(byName("Doug", "Fleming"), "T3", { notApplicable: "Drives the Hurunui route only; the sorting stage does not apply." });
  // Not started
  ov(byName("Josh", "Tairoa"), "SLIPS_TRIPS_FALLS", { skip: true });
  ov(byName("Ravi", "Naidoo"), "FOOD_SAFETY", { skip: true });

  const recordRows: { volunteerId: string; moduleId: string; completedAt: Date; expiresAt: Date | null; method: TrainingMethod; sessionId?: string | null; comment?: string | null }[] = [];
  for (const v of vols.values()) {
    if (v.id === jess.id) continue;
    const trainee = v.spec.training;
    for (const m of modules.values()) {
      if (!m.requiredRoles.some((r) => v.roles.includes(r))) continue;
      const code = [...modules.entries()].find(([, mm]) => mm.id === m.id)![0];
      const o = overrides.get(`${v.id}:${code}`);
      if (o?.skip) continue;
      if (o?.notApplicable) {
        recordRows.push({ volunteerId: v.id, moduleId: m.id, completedAt: isoToDate(addDays(TODAY, -randInt(30, 300))), expiresAt: null, method: "NOT_APPLICABLE", comment: o.notApplicable });
        continue;
      }
      let completedISO: string;
      let expiresISO: string | null;
      const stage = code.match(/^T(\d)$/);
      if (trainee && (stage || code === INITIAL_VISIT_CODE)) {
        // A trainee's initial visit and stages, a week apart from when they
        // started training. Grace's third did not apply.
        const n = stage ? Number(stage[1]) : 0;
        if (n > trainee.stagesDone + 1 || (n === 0 && trainee.stagesDone === 0 && trainee.sinceDays < 10)) continue;
        if (n === trainee.stagesDone + 1) {
          if (trainee.stagesDone === 2) recordRows.push({ volunteerId: v.id, moduleId: m.id, completedAt: isoToDate(addDays(TODAY, -3)), expiresAt: null, method: "NOT_APPLICABLE", comment: "Did this stage at another food rescue before joining." });
          continue;
        }
        recordRows.push({ volunteerId: v.id, moduleId: m.id, completedAt: isoToDate(addDays(TODAY, -trainee.sinceDays + 3 + 7 * n)), expiresAt: null, method: "SESSION" });
        continue;
      }
      if (stage) {
        // A fortnight apart, in order, from when they joined.
        completedISO = afterJoining(v.joinedISO, addDays(v.joinedISO, 7 + 14 * Number(stage[1])));
        expiresISO = null;
      } else if (m.validityMonths === null) {
        completedISO = afterJoining(v.joinedISO, addDays(v.joinedISO, randInt(1, 120)));
        expiresISO = null;
      } else if (o?.daysToExpiry !== undefined) {
        expiresISO = addDays(TODAY, o.daysToExpiry);
        completedISO = addMonths(expiresISO, -m.validityMonths);
      } else {
        completedISO = afterJoining(v.joinedISO, addDays(TODAY, -randInt(40, m.validityMonths * 30 - 45)));
        expiresISO = addMonths(completedISO, m.validityMonths);
      }
      const method: TrainingMethod = m.delivery === "ONLINE_CONFIRM" ? (rand() < 0.8 ? "ONLINE" : "SESSION") : code === "DRIVER_LICENCE_CHECK" ? "COORDINATOR" : "SESSION";
      recordRows.push({ volunteerId: v.id, moduleId: m.id, completedAt: isoToDate(completedISO), expiresAt: expiresISO ? isoToDate(expiresISO) : null, method });
    }
  }
  await db.trainingRecord.createMany({ data: recordRows });

  // Induction -----------------------------------------------------------------
  // The check is asked of everyone but the harvest-only pool. Most were
  // sighted when they joined; Margaret's is due for renewal, Frank's has run
  // out and Jess has not sent hers yet.
  const MOJ_ROLES: VolunteerRole[] = ["TRAINING", "WAREHOUSE", "DISTRIBUTION", "SITE_SUPPORT", "VOLUNTEER_DRIVER", "DRIVERS_ASSISTANT"];
  await db.settings.upsert({ where: { id: 1 }, create: { id: 1, mojCheckRoles: MOJ_ROLES }, update: { mojCheckRoles: MOJ_ROLES } });
  const frank = byName("Frank", "Doyle");
  const mojRows: { volunteerId: string; checkedOn: Date; recordedById: string; createdAt: Date }[] = [];
  for (const v of vols.values()) {
    if (v.id === jess.id || v.id === phillipa.id || !v.roles.some((r) => MOJ_ROLES.includes(r))) continue;
    const checkedISO =
      v.id === margaret.id ? addDays(addMonths(TODAY, -36), 40)
      : v.id === frank.id ? addDays(addMonths(TODAY, -36), -12)
      : afterJoining(addDays(v.joinedISO, -randInt(10, 30)), addDays(TODAY, -randInt(30, 900)));
    mojRows.push({ volunteerId: v.id, checkedOn: isoToDate(checkedISO), recordedById: phillipa.id, createdAt: nzInstant(addDays(checkedISO, randInt(1, 6)), "10:00") });
  }
  await db.mojCheck.createMany({ data: mojRows });

  // Photo and video consent: most said yes to both in their induction, a few
  // said no to one or both, and some were here before it was asked. Jess has
  // it still to do.
  for (const v of vols.values()) {
    if (v.id === jess.id || v.spec.admin) continue;
    const r = rand();
    const photo = r < 0.12 ? null : r < 0.2 ? false : true;
    const video = photo === null ? null : !photo || rand() < 0.15 ? false : true;
    if (photo === null) continue;
    await db.volunteer.update({ where: { id: v.id }, data: { photoConsent: photo, videoConsent: video, consentAt: nzInstant(afterJoining(v.joinedISO, addDays(TODAY, -randInt(5, 200))), "10:00") } });
  }

  // Sample agreements and policies. The real ones live in Satisfy's Google
  // Drive and are linked from Admin > Agreements and policies.
  const ALL_ROLES: VolunteerRole[] = ["TRAINING", "WAREHOUSE", "DISTRIBUTION", "SITE_SUPPORT", "VOLUNTEER_DRIVER", "DRIVERS_ASSISTANT", "HARVEST"];
  const agreement = await db.document.create({
    data: {
      kind: "AGREEMENT", title: "Volunteer Agreement", summary: "What we offer you, and what we ask of you as a Satisfy volunteer.", roles: ALL_ROLES, order: 1, versionAt: nzInstant(addDays(TODAY, -400), "09:00"),
      body: "Sample wording for the demo.\n\nSatisfy will give you a safe place to volunteer, the training you need, and someone to talk to when something is not right.\n\nYou agree to follow our health and safety instructions, to let us know if you cannot make a shift, and to treat everyone you meet with respect.",
    },
  });
  const confidentiality = await db.document.create({
    data: {
      kind: "AGREEMENT", title: "Confidentiality Agreement", summary: "Keeping what you see and hear about recipients and each other private.", roles: ALL_ROLES, order: 2, version: 2, versionAt: nzInstant(addDays(TODAY, -6), "09:00"), versionNote: "Now covers photos taken at harvests and in the warehouse.",
      body: "Sample wording for the demo.\n\nWhile volunteering you may learn about the people and groups we deliver to, and about other volunteers. Keep it to yourself, during and after your time with Satisfy.\n\nPlease do not post photos of recipients, or of other volunteers without asking them first.",
    },
  });
  // Read and understood, not signed.
  const jobDescription = await db.document.create({
    data: {
      kind: "AGREEMENT", acceptance: "READ", title: "Volunteer Job Description", summary: "What volunteering with Satisfy involves, and what to expect on a shift.", roles: ALL_ROLES, order: 3, versionAt: nzInstant(addDays(TODAY, -21), "09:00"),
      body: "Sample wording for the demo. Satisfy's job description lives in Google Drive and is shown here once its link is added.\n\nAs a volunteer you help rescue good food and get it to people who need it: sorting and packing at the warehouse, riding along on a pickup route, driving, or picking fruit at a harvest.\n\nShifts run on weekday mornings. You will be on your feet, lifting crates of up to 15 kg, and working alongside staff and other volunteers.",
    },
  });
  // Resources: looked at whenever volunteers like, never ticked. The
  // getting-started guide is new, so it shows as New.
  const added = (daysAgo: number) => nzInstant(addDays(TODAY, -daysAgo), "09:00");
  await db.document.createMany({
    data: [
      {
        kind: "HEALTH_SAFETY", title: "Health and Safety Policy", summary: "How we keep everyone safe at the warehouse, on the road and at harvests.", roles: [], order: 1, createdAt: added(420), versionAt: added(420),
        body: "Sample wording for the demo. The board's policy lives in Google Drive and is shown here once its link is added.\n\nReport every incident or near miss to the person running the shift, the same day.\n\nWear closed-toe shoes, lift with your legs, and never carry a load you cannot see over.",
      },
      { kind: "HEALTH_SAFETY", title: "Emergency procedures at the warehouse", summary: "Fire, earthquake and first aid: where to go and who to tell.", roles: [], order: 2, createdAt: added(5), versionAt: added(5), body: "Sample wording for the demo.\n\nFire: leave by the nearest exit and meet at the car park gate. Earthquake: drop, cover and hold, away from the racking.\n\nThe first aid kit and AED are by the chiller door. Tell the person running the shift about any injury, however small." },
      // Policies sit on a page of their own under Resources.
      { kind: "POLICY", title: "Code of Conduct", summary: "How we treat each other, recipients and donors.", roles: [], order: 1, createdAt: added(500), versionAt: added(500), body: "Sample wording for the demo.\n\nBe kind, be on time, and look after the kai: it is someone's dinner." },
      ...["Privacy Policy", "Complaints Policy", "Child Protection Policy", "Drug and Alcohol Policy", "Social Media Policy", "Volunteer Expenses Policy"].map((title, i) => ({
        kind: "POLICY" as const, title, summary: "Sample policy for the demo.", roles: [], order: i + 2, createdAt: added(300 + i), versionAt: added(300 + i), body: "Sample wording for the demo. Satisfy's policy is shown here once its link is added.",
      })),
      {
        kind: "GUIDE", title: "Getting started with the volunteer app", summary: "Booking shifts, finding cover and marking yourself away.", roles: [], order: 1, createdAt: added(2), versionAt: added(2),
        body: "Sample wording for the demo. Satisfy's walk-through videos are added here once they are recorded.\n\nHome shows your next shift and anything that needs doing. Shifts lists what you can book; Cover lists shifts that are short of people.\n\nGoing away? Under Me, Regular slot and away, mark the days and the coordinator finds cover.",
      },
      { kind: "GUIDE", title: "Manual handling: how to lift safely", summary: "A two-minute video on lifting crates without hurting your back.", roles: [], order: 2, createdAt: added(40), versionAt: added(40), url: "https://www.youtube.com/watch?v=Dcf9bT9DK94" },
      { kind: "OTHER", title: "Satisfy's website", summary: "News, the annual report and the difference volunteers make.", roles: [], order: 1, createdAt: added(60), versionAt: added(60), url: ORG.website },
    ],
  });
  const ackRows: { documentId: string; volunteerId: string; version: number; createdAt: Date }[] = [];
  const recent = new Set([byName("Kathy", "Moriarty").id, byName("Colin", "Baxter").id, byName("Sue", "Hollander").id]);
  for (const v of vols.values()) {
    if (v.id === jess.id || v.id === phillipa.id) continue;
    const joined = nzInstant(v.joinedISO > addDays(TODAY, -390) ? addDays(v.joinedISO, 1) : addDays(TODAY, -390), "11:00");
    ackRows.push({ documentId: agreement.id, volunteerId: v.id, version: 1, createdAt: joined });
    ackRows.push({ documentId: confidentiality.id, volunteerId: v.id, version: 1, createdAt: joined });
    if (!recent.has(v.id)) ackRows.push({ documentId: jobDescription.id, volunteerId: v.id, version: 1, createdAt: nzInstant(addDays(TODAY, -randInt(6, 20)), "18:00") });
    // Most have signed the new version already; a few have not.
    if (!recent.has(v.id)) ackRows.push({ documentId: confidentiality.id, volunteerId: v.id, version: 2, createdAt: nzInstant(addDays(TODAY, -randInt(1, 5)), "19:00") });
  }
  await db.documentAcknowledgement.createMany({ data: ackRows });

  // Past session attendance: a handful attended and got their record via the session.
  const pastAttendees = [byName("Hine", "Tauwhare"), byName("Liz", "Stratford"), byName("Robyn", "Ashworth"), byName("Sione", "Tuilagi")];
  for (const a of pastAttendees) {
    await db.sessionRsvp.create({ data: { sessionId: sessionPast.id, volunteerId: a.id, status: "GOING", attendedAt: nzInstant(pastSessionISO, "12:30") } });
    await db.trainingRecord.updateMany({ where: { volunteerId: a.id, moduleId: modules.get("SLIPS_TRIPS_FALLS")!.id }, data: { completedAt: isoToDate(pastSessionISO), expiresAt: isoToDate(addMonths(pastSessionISO, 12)), method: "SESSION", sessionId: sessionPast.id } });
  }
  // Upcoming RSVPs
  for (const a of [byName("Graham", "Lister"), byName("Gary", "Pemberton"), byName("Peter", "Mackintosh")]) {
    await db.sessionRsvp.create({ data: { sessionId: sessionMH.id, volunteerId: a.id, status: "GOING" } });
  }
  for (const a of [byName("Trevor", "Hansen"), byName("Norm", "Blackwell"), byName("Rachel", "Simmons")]) {
    await db.sessionRsvp.create({ data: { sessionId: sessionRVS.id, volunteerId: a.id, status: "GOING" } });
  }

  // Harvests -------------------------------------------------------------------
  // October in Canterbury is citrus season. One published with a callout and
  // three pickers, one on today that Emma leads (so her persona shows
  // marking attendance), one still a draft, and one last week that happened.
  // The published ones have a site induction; one picker on each was put on
  // by a coordinator and has not accepted it yet.
  const hv = templates.get(HV)!;
  const nextSaturday = (from: string) => { let d = from; while (weekdayOf(d) !== 6) d = addDays(d, 1); return d; };
  const harvestISO = nextSaturday(addDays(TODAY, 7));
  const harvest = await db.shift.create({
    data: {
      templateId: hv.id, date: isoToDate(harvestISO), startTime: "09:00", endTime: "12:30", capacity: 8, needed: 6, status: "SCHEDULED", publishedAt: nzInstant(addDays(TODAY, -2), "12:00"),
      title: "Lemon and grapefruit picking",
      location: "Lifestyle block on Loburn Whiterock Road, 15 minutes north of Rangiora",
      mapUrl: "https://www.google.com/maps/search/?api=1&query=Loburn+Whiterock+Road%2C+Loburn",
      notes: "Around 300 kg of lemons and grapefruit that the owners cannot use. Park on the grass by the gate. Ladders, picking bags and crates are provided; bring a hat, sunscreen, water and gloves if you have them. Everything goes to the warehouse for Monday's sort.",
      leadId: byName("Fiona", "Grant").id,
      siteInduction: LOBURN_INDUCTION,
      siteInductionUpdatedAt: nzInstant(addDays(TODAY, -2), "11:30"),
    },
  });
  // Phillipa started the site form on her visit: most of it done, the
  // emergency section still to check with the owners.
  const answers: SiteFormAnswers = {
    [CONTACTS_CHECK_KEY]: { value: "", check: "COMPLETED" },
    entryExit: { value: "One gate off Loburn Whiterock Road, signposted 'Orchard'. Leave it as you find it.", check: "COMPLETED" },
    speedLimits: { value: "Walking pace on the drive.", check: "COMPLETED" },
    layout: { value: "Citrus block behind the house, about 20 trees in four rows. The ram's paddock is to the east: stay out.", check: "COMPLETED" },
    firstAidKit: { value: "In the shed by the house, on the left of the door.", check: "COMPLETED" },
    toilets: { value: "The owners' downstairs bathroom, through the laundry.", check: "COMPLETED" },
    parking: { value: "On the grass by the gate, nose in.", check: "COMPLETED" },
    water: { value: "Outside tap by the shed. Bring your own bottle.", check: "COMPLETED" },
    knownHazards: { value: "Uneven ground between rows, a drainage ditch at the far end, wasps around fallen fruit.", check: "COMPLETED" },
    riskMitigation: { value: "Ladders on firm ground only, the ditch taped off, fallen fruit cleared first.", check: "COMPLETED" },
    ppe: { value: "Gloves, closed shoes, hat and sunscreen.", check: "COMPLETED" },
    emergencyProcedures: { value: "", check: "PENDING" },
    assemblyPoints: { value: "", check: "PENDING" },
    binLocations: { value: "Crates stack at the end of row one; the van backs up to the gate.", check: "COMPLETED" },
    produce: { value: "Lemons and grapefruit.", check: "COMPLETED" },
    tools: { value: "Satisfy ladders, picking bags and crates. The owners' pole picker is fine to use.", check: "COMPLETED" },
    siteTraining: { value: "", check: "NA" },
  };
  const contacts: SiteContact[] = [{ name: "Gail and Rob (owners)", role: "Landowners", contact: "021 555 0142", location: "The house or the shed", description: "Rob wears a red cap and is usually in the shed." }];
  await db.siteForm.create({
    data: { shiftId: harvest.id, status: "DRAFT", siteName: "Loburn lifestyle block", visitedOn: isoToDate(addDays(TODAY, -4)), completedBy: "Phillipa", answers, contacts, glossary: [], updatedById: phillipa.id },
  });
  // Josh has not finished his harvest training, so he is not on it.
  for (const a of [vols.get("emma")!, byName("Te Aroha", "Waaka")]) {
    await db.assignment.create({ data: { shiftId: harvest.id, volunteerId: a.id, source: "BOOKED", status: "CONFIRMED", createdAt: nzInstant(addDays(TODAY, -2), "13:30") } });
    await db.siteInductionAcceptance.create({ data: { shiftId: harvest.id, volunteerId: a.id, acceptedAt: nzInstant(addDays(TODAY, -2), "13:30") } });
  }
  await db.assignment.create({ data: { shiftId: harvest.id, volunteerId: byName("Sione", "Tuilagi").id, source: "ADMIN", status: "CONFIRMED", createdAt: nzInstant(addDays(TODAY, -1), "10:15") } });

  const todayHarvest = await db.shift.create({
    data: {
      templateId: hv.id, date: isoToDate(TODAY), startTime: "13:00", endTime: "16:00", capacity: 6, needed: 3, status: "SCHEDULED", publishedAt: nzInstant(addDays(TODAY, -6), "09:00"),
      title: "Orange picking",
      location: "Hodgsons Road, Loburn",
      mapUrl: "https://www.google.com/maps/search/?api=1&query=Hodgsons+Road%2C+Loburn",
      notes: "Two old orange trees by the house. Meet Emma at the shed.",
      leadId: vols.get("emma")!.id,
      siteInduction: LOBURN_INDUCTION,
      siteInductionUpdatedAt: nzInstant(addDays(TODAY, -6), "09:00"),
    },
  });
  for (const [a, accepted, status] of [[vols.get("emma")!, true, "ATTENDED"], [byName("Ravi", "Naidoo"), true, "ATTENDED"], [byName("Fiona", "Grant"), true, "CONFIRMED"], [byName("Sione", "Tuilagi"), false, "CONFIRMED"]] as const) {
    await db.assignment.create({ data: { shiftId: todayHarvest.id, volunteerId: a.id, source: accepted ? "BOOKED" : "ADMIN", status, createdAt: nzInstant(addDays(TODAY, -5), "18:00") } });
    if (accepted) await db.siteInductionAcceptance.create({ data: { shiftId: todayHarvest.id, volunteerId: a.id, acceptedAt: nzInstant(addDays(TODAY, -5), "18:00") } });
  }
  await db.shift.create({
    data: {
      templateId: hv.id, date: isoToDate(nextWeekday(addDays(TODAY, 17))), startTime: "13:00", endTime: "15:30", capacity: 5, needed: 3, status: "DRAFT",
      title: "Rhubarb harvest",
      location: "Market garden on Tram Road, Ohoka",
      notes: "Waiting to confirm the date with the grower. Short afternoon pick; knives and crates provided.",
    },
  });
  const lastHarvestISO = addDays(TODAY, -9);
  const lastHarvest = await db.shift.create({
    data: { templateId: hv.id, date: isoToDate(lastHarvestISO), startTime: "10:00", endTime: "12:00", capacity: 6, needed: 4, status: "SCHEDULED", publishedAt: nzInstant(addDays(TODAY, -16), "09:00"), title: "Backyard lemon tree", location: "Williams Street, Kaiapoi" },
  });
  for (const a of [vols.get("emma")!, byName("Fiona", "Grant"), byName("Ravi", "Naidoo"), byName("Te Aroha", "Waaka")]) {
    await db.assignment.create({ data: { shiftId: lastHarvest.id, volunteerId: a.id, source: "BOOKED", status: "ATTENDED", createdAt: nzInstant(addDays(TODAY, -15), "18:00") } });
  }

  // Applications -------------------------------------------------------------
  await db.application.createMany({
    data: [
      { firstName: "Aroha", lastName: "Ngata", email: "aroha.ngata@example.nz", phone: phone(), ...address("Kaiapoi"), birthYear: 1969, emergencyName: "Hemi Ngata", emergencyPhone: phone(), interests: ["WAREHOUSE", "DRIVERS_ASSISTANT"], availability: "Monday, Wednesday and Friday mornings", message: "Recently retired from the DHB and keen to do something practical for the community. I have a full licence and do not mind early starts.", source: "APP", submittedAt: nzInstant(addDays(TODAY, -1), "19:42") },
      { firstName: "Callum", lastName: "Reid", email: "callum.reid@example.nz", phone: phone(), ...address("Rangiora"), birthYear: 1996, emergencyName: "Isla Reid", emergencyPhone: phone(), interests: ["WAREHOUSE"], availability: "Tuesdays and Thursdays before 1pm", message: "Shift worker at the hospital, free most weekday mornings. Heard about you through Thrive Church.", source: "WEBSITE", submittedAt: nzInstant(addDays(TODAY, -3), "08:15") },
      { firstName: "Priya", lastName: "Sharma", email: "priya.sharma@example.nz", phone: phone(), ...address("Pegasus"), birthYear: 1985, emergencyName: "Arjun Sharma", emergencyPhone: phone(), interests: ["WAREHOUSE"], availability: "Any weekday morning while the kids are at school", message: null, source: "WEBSITE", submittedAt: nzInstant(addDays(TODAY, -6), "13:05") },
      { firstName: "Jess", lastName: "Moorhouse", email: jess.email, phone: phone(), ...address("Rangiora"), birthYear: 2001, emergencyName: "Sue Moorhouse", emergencyPhone: phone(), interests: ["WAREHOUSE"], availability: "Tuesday and Thursday mornings during uni term", message: "Studying environmental science at Lincoln, want to help reduce food waste locally.", source: "WEBSITE", submittedAt: nzInstant(addDays(TODAY, -5), "17:30"), status: "APPROVED", reviewedAt: nzInstant(addDays(TODAY, -2), "09:10"), volunteerId: jess.id },
      // On the waiting list: no Wednesday warehouse place yet.
      { firstName: "Hannah", lastName: "Brooks", email: "hannah.brooks@example.nz", phone: phone(), ...address("Woodend"), birthYear: 1979, emergencyName: "Tom Brooks", emergencyPhone: phone(), interests: ["WAREHOUSE"], availability: "Wednesday mornings only", message: "I work part time and Wednesdays are my day off.", source: "WEBSITE", submittedAt: nzInstant(addDays(TODAY, -16), "20:05"), status: "WAITLISTED", reviewedAt: nzInstant(addDays(TODAY, -14), "10:30") },
      { firstName: "Mark", lastName: "Eldridge", email: "mark.eldridge@example.nz", phone: phone(), ...address("Christchurch Central"), birthYear: 1990, emergencyName: "Kate Eldridge", emergencyPhone: phone(), interests: ["VOLUNTEER_DRIVER"], availability: "Weekends only", message: "Only free on weekends.", source: "WEBSITE", submittedAt: nzInstant(addDays(TODAY, -12), "21:00"), status: "DECLINED", reviewedAt: nzInstant(addDays(TODAY, -10), "10:00"), reviewNote: "Weekend-only availability; we operate Monday to Friday. Suggested the harvest pool and Christchurch City Mission." },
    ],
  });

  // Outbox emails ------------------------------------------------------------
  const emails: { volunteerId: string | null; toName: string; toEmail: string; createdAt: Date; draft: T.EmailDraft; ref?: string }[] = [];
  // `ref` matches the dedupe keys in src/lib/reminders.ts, so running the
  // reminder check straight after a seed finds nothing new to send.
  const push = (v: { id: string; first: string; last: string | null; email: string } | null, createdAt: Date, draft: T.EmailDraft, ref?: string) =>
    emails.push({ volunteerId: v?.id ?? null, toName: v ? `${v.first}${v.last ? " " + v.last : ""}` : "Phillipa", toEmail: v?.email ?? phillipa.email, createdAt, draft, ref });

  const records = await db.trainingRecord.findMany({ where: { expiresAt: { not: null } }, include: { module: true, volunteer: true } });
  for (const r of records) {
    const expISO = dateToISO(r.expiresAt!);
    const days = Math.round((isoToDate(expISO).getTime() - isoToDate(TODAY).getTime()) / 86_400_000);
    const v = { id: r.volunteer.id, first: r.volunteer.firstName, last: r.volunteer.lastName, email: r.volunteer.email };
    const online = r.module.delivery === "ONLINE_CONFIRM";
    if (days > 0 && days <= 30) {
      push(v, nzInstant(addDays(expISO, -30), "07:00"), T.trainingDueSoon({ firstName: v.first, moduleName: r.module.name, expiresISO: expISO, daysLeft: 30, online }), `training-due:${r.id}`);
    } else if (days <= 0) {
      const blocks = r.module.requiredRoles.includes("WAREHOUSE") ? "new shifts" : "route shifts";
      push(v, nzInstant(addDays(expISO, -30), "07:00"), T.trainingDueSoon({ firstName: v.first, moduleName: r.module.name, expiresISO: expISO, daysLeft: 30, online }), `training-due:${r.id}`);
      for (let d = expISO; d <= TODAY; d = addDays(d, 7)) {
        push(v, nzInstant(d, "07:00"), T.trainingOverdue({ firstName: v.first, moduleName: r.module.name, expiredISO: expISO, online, blocks }), `training-overdue:${r.id}`);
      }
    }
  }
  // Tomorrow's shift reminders (sent this afternoon in the real system; shown as generated today).
  const tomorrow = nextWeekday(addDays(TODAY, 1));
  const tomorrowAssignments = await db.assignment.findMany({ where: { status: "CONFIRMED", shift: { date: isoToDate(tomorrow) } }, include: { shift: { include: { template: true } }, volunteer: true }, take: 6 });
  for (const a of tomorrowAssignments) {
    push({ id: a.volunteer.id, first: a.volunteer.firstName, last: a.volunteer.lastName, email: a.volunteer.email }, nzInstant(TODAY, "16:00"), T.shiftReminder({ firstName: a.volunteer.firstName, shiftName: a.shift.template.name, dateISO: tomorrow, start: a.shift.startTime, end: a.shift.endTime, shiftId: a.shiftId, where: a.shift.template.kind === "WAREHOUSE" ? "the Rangiora warehouse" : "the warehouse loading bay" }));
  }
  // Absence flow for Heather (sick today) and Brian.
  const heather = byName("Heather", "Lowe");
  push({ id: heather.id, first: heather.first, last: heather.last, email: heather.email }, nzInstant(TODAY, "06:48"), T.absenceConfirmed({ firstName: "Heather", startISO: TODAY, endISO: addDays(TODAY, 6), reasonLabel: ABSENCE_REASON_LABEL.SICK, releasedCount: 1 }));
  const heatherShift = (await db.assignment.findFirst({ where: { volunteerId: heather.id, status: "RELEASED" }, include: { shift: { include: { template: true } } }, orderBy: { shift: { date: "asc" } } }))!;
  push(null, nzInstant(TODAY, "06:48"), T.gapAlert({ shiftName: heatherShift.shift.template.name, dateISO: dateToISO(heatherShift.shift.date), start: heatherShift.shift.startTime, end: heatherShift.shift.endTime, cause: "Heather Lowe marked away (sick)", shiftId: heatherShift.shiftId }));
  const lateShift = (await db.assignment.findFirst({ where: { volunteerId: lateHolder.id, status: "RELEASED", shift: { date: isoToDate(lateISO) } }, include: { shift: { include: { template: true } } } }))!;
  push({ id: lateHolder.id, first: lateHolder.first, last: lateHolder.last, email: lateHolder.email }, nzInstant(TODAY, "07:05"), T.absenceConfirmed({ firstName: lateHolder.first, startISO: lateISO, endISO: lateISO, reasonLabel: ABSENCE_REASON_LABEL.SICK, releasedCount: 1 }));
  push(null, nzInstant(TODAY, "07:05"), T.gapAlert({ shiftName: lateShift.shift.template.name, dateISO: lateISO, start: lateShift.shift.startTime, end: lateShift.shift.endTime, cause: `${lateHolder.first} ${lateHolder.last} marked away (sick)`, shiftId: lateShift.shiftId }));
  const brian = byName("Brian", "Tweedie");
  push({ id: brian.id, first: brian.first, last: brian.last, email: brian.email }, nzInstant(addDays(TODAY, -6), "11:20"), T.absenceConfirmed({ firstName: "Brian", startISO: addDays(TODAY, 3), endISO: addDays(TODAY, 12), reasonLabel: ABSENCE_REASON_LABEL.HOLIDAY, releasedCount: 2 }));
  // Ngaire covered by Fiona.
  const fiona = byName("Fiona", "Grant");
  const fionaCover = (await db.assignment.findFirst({ where: { volunteerId: fiona.id, source: "COVER", status: "CONFIRMED" }, include: { shift: { include: { template: true } } } }))!;
  push({ id: fiona.id, first: fiona.first, last: fiona.last, email: fiona.email }, nzInstant(addDays(TODAY, -1), "15:12"), T.coverConfirmed({ firstName: "Fiona", shiftName: fionaCover.shift.template.name, dateISO: dateToISO(fionaCover.shift.date), start: fionaCover.shift.startTime, end: fionaCover.shift.endTime, shiftId: fionaCover.shiftId }));
  // Jess approved, and invited to set up her sign-in. She has not booked
  // her initial visit yet.
  push({ id: jess.id, first: jess.first, last: jess.last, email: jess.email }, nzInstant(addDays(TODAY, -2), "09:10"), T.applicationApproved({ firstName: "Jess" }));
  push({ id: jess.id, first: jess.first, last: jess.last, email: jess.email }, nzInstant(addDays(TODAY, -2), "09:11"), T.accountInvite({ firstName: "Jess", expiresDays: 7 }));
  // Harvest callout to the pool, and the season announcement before it.
  const pool = [...vols.values()].filter((v) => v.roles.includes("HARVEST"));
  const season = await db.announcement.create({
    data: {
      subject: "Harvest season is starting",
      body: "The citrus is ready, so harvests start next week. When one is on you will get an email and a notification with a Sign up button; the first to sign up get the places.\n\nBefore your first harvest, please do the two short online modules in the app: Manual Handling and Slips, Trips and Falls. We will run a quick in-person induction on the day.",
      audience: "ROLES", roles: ["HARVEST"], audienceLabel: "Harvest pool", push: true, recipientCount: pool.length, authorId: phillipa.id, createdAt: nzInstant(addDays(TODAY, -5), "16:30"),
    },
  });
  for (const v of pool) {
    const to = { id: v.id, first: v.first, last: v.last, email: v.email };
    const ap = { firstName: v.first, subject: season.subject, body: season.body, from: "Phillipa" };
    push(to, nzInstant(addDays(TODAY, -5), "16:30"), T.announcement(ap), `announcement:${season.id}:${v.id}`);
    push(to, nzInstant(addDays(TODAY, -5), "16:30"), T.announcementPush(ap), `announcement:${season.id}:${v.id}`);
    const cp = { firstName: v.first, kindLabel: "Harvest", harvest: true, name: harvest.title!, dateISO: harvestISO, start: harvest.startTime, end: harvest.endTime, location: harvest.location!, notes: harvest.notes, spotsLeft: 8, shiftId: harvest.id };
    push(to, nzInstant(addDays(TODAY, -2), "12:00"), T.shiftCallout(cp), `callout:${harvest.id}:${v.id}`);
    push(to, nzInstant(addDays(TODAY, -2), "12:00"), T.shiftCalloutPush(cp), `callout:${harvest.id}:${v.id}`);
  }
  // Session confirmations
  for (const a of [byName("Graham", "Lister"), byName("Gary", "Pemberton")]) {
    push({ id: a.id, first: a.first, last: a.last, email: a.email }, nzInstant(addDays(TODAY, -4), "10:30"), T.sessionConfirmed({ firstName: a.first, moduleName: "Manual Handling", startsAt: sessionMH.startsAt, location: warehouse }));
  }

  await db.email.createMany({
    data: emails.map((e) => ({ volunteerId: e.volunteerId, channel: e.draft.channel ?? "EMAIL", toName: e.toName, toEmail: e.toEmail, createdAt: e.createdAt, kind: e.draft.kind, subject: e.draft.subject, preview: e.draft.preview, body: e.draft.body, ctaLabel: e.draft.ctaLabel ?? null, ctaHref: e.draft.ctaHref ?? null, ref: e.ref ?? null, status: "CAPTURED" as const })),
  });

  // Coordinator contact history ------------------------------------------------
  const logs: { v: { id: string }; kind: ContactLogKind; summary: string; at: Date }[] = [
    { v: tony, kind: "CALL", summary: "Called about the overdue Manual Handling refresher. Said he would do the online one this week.", at: nzInstant(addDays(TODAY, -9), "10:15") },
    { v: tony, kind: "NOTE", summary: "Happy to pick up Friday route cover when Debbie is away.", at: nzInstant(addDays(TODAY, -40), "13:02") },
    { v: margaret, kind: "CALL", summary: "Asked if she would buddy new volunteers on Tuesdays. Yes, keen.", at: nzInstant(addDays(TODAY, -16), "11:40") },
    { v: margaret, kind: "PROFILE_UPDATED", summary: "Updated emergency contact.", at: nzInstant(addDays(TODAY, -70), "09:30") },
    { v: byName("Steve", "Kirkwood"), kind: "ROLES_CHANGED", summary: "Added Volunteer driver. Training needed: Driver Licence Check.", at: nzInstant(addDays(TODAY, -300), "14:10") },
    { v: byName("Heather", "Lowe"), kind: "CALL", summary: "Rang in sick, chest infection. Marked away for the week.", at: nzInstant(TODAY, "06:45") },
  ];
  await db.contactLog.createMany({ data: logs.map((l) => ({ volunteerId: l.v.id, authorId: phillipa.id, kind: l.kind, summary: l.summary, createdAt: l.at })) });

  // Last-minute pushes and coordinator alerts for gaps already near their start,
  // generated by the same rules the app runs, recorded and never sent.
  const cover = await withCapturedEmails(() => runCoverChecks());
  await withCapturedEmails(() => runMojReminders(TODAY));

  // Restored last so nothing above can push to a real phone.
  const keyByEmail = new Map(PERSONAS.map((p) => [p.email, p.key]));
  for (const k of kept) {
    const v = vols.get(keyByEmail.get(k.email) ?? "");
    if (!v) continue;
    await db.session.createMany({ data: k.sessions.map((row) => ({ ...row, volunteerId: v.id })) });
    await db.pushToken.createMany({ data: k.pushTokens.map((row) => ({ ...row, volunteerId: v.id })) });
  }

  await db.meta.upsert({ where: { key: DEMO_SEEDED_ON }, update: { value: TODAY }, create: { key: DEMO_SEEDED_ON, value: TODAY } });

  console.log(`Seeded ${vols.size} volunteers, ${shifts.length} shifts, ${assignmentRows.length} assignments, ${recordRows.length} training records, ${emails.length} emails, ${cover.pushes} last-minute pushes, ${cover.escalations} uncovered alerts.`);
}

const DEMO_SEEDED_ON = "demoSeededOn";

/** Throws unless the database is empty of people or was last written by this
 *  seed, so real volunteers are never wiped. */
export async function assertDemoDatabase() {
  if (await db.meta.findUnique({ where: { key: DEMO_SEEDED_ON } })) return;
  const people = (await db.volunteer.count()) + (await db.application.count());
  if (people === 0) return;
  throw new Error(
    "Refusing to replace this database with demo data: it has volunteers or applications the demo seed did not create. " +
      "Check DATABASE_URL. To start a local database again from scratch, run `pnpm db:reset`.",
  );
}

/** Regenerates the demo when the NZ date has moved on since the last seed, or
 *  always when `force` is set. Returns whether it reseeded. */
export async function ensureDemoData({ force = false } = {}): Promise<boolean> {
  const seededOn = (await db.meta.findUnique({ where: { key: DEMO_SEEDED_ON } }))?.value;
  if (!force && seededOn === todayISO()) return false;
  await seedDemo();
  return true;
}
