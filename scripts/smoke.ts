// Renders every page against a running demo server (DEMO_MODE=1) as every
// persona and fails on anything but a 200 (or the redirects harvest-only
// volunteers get away from Shifts, Cover and the regular slot, and employees
// from the volunteer pages). Pages are
// discovered from src/app, so a new page is covered without touching this
// file; a new dynamic segment needs a resolver below. Every page is also
// checked for things that must never reach a browser, such as a password hash
// or the coordinator's notes about the volunteer viewing it. Then signs in
// to the native app API as every persona and reads every endpoint. Run against the same database
// the server uses, after `pnpm build` and starting it with DEMO_MODE=1:
//   BASE_URL=http://localhost:3000 pnpm test:smoke
import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { globSync } from "node:fs";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import type { Volunteer } from "../src/generated/prisma/client";
import type * as Api from "@satisfy/core/api";
import { addDays, isoToDate, todayISO } from "../src/lib/dates";
import { SESSION_COOKIE, staffMayVisit } from "../src/lib/auth-shared";
import { PERSONAS } from "../src/lib/personas";
import { ATTENDANCE_DAYS_AFTER, harvestOnly } from "@satisfy/core/domain";
import { TEMPLATES } from "../src/lib/email-templates";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const keyOf = (v: Volunteer) => PERSONAS.find((p) => p.email === v.email)!.key;

/** A browser session for a persona, written straight to the database the way
 *  src/lib/session.ts does, so pages can be fetched with its cookie. */
async function webSession(v: Volunteer): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await db.session.create({ data: { tokenHash, volunteerId: v.id, client: "WEB", expiresAt: new Date(Date.now() + 3_600_000), userAgent: "smoke test" } });
  return token;
}

type Check = { path: string; persona: string | null; cookie?: string; expect: number; location?: string; secrets?: string[] };

/** A bcrypt hash, as stored in Volunteer.passwordHash. */
const BCRYPT = /\$2[aby]\$\d{2}\$/;

/** What a page must not contain: password hashes anywhere, and on the
 *  volunteer app the viewer's own coordinator notes (a whole Volunteer record
 *  handed to a client component would carry both). */
function leaks(html: string, secrets: string[]): string | null {
  if (BCRYPT.test(html) || html.includes("passwordHash")) return "a password hash";
  const secret = secrets.find((s) => html.includes(s));
  return secret ? `private text "${secret.slice(0, 40)}"` : null;
}

// Values to try for each dynamic route. Shifts are limited to a fortnight
// around today, which covers past, current, cancelled and upcoming shifts,
// plus every harvest. Volunteers never see drafts (they 404), coordinators do.
async function resolvers(): Promise<Record<string, string[]>> {
  const today = todayISO();
  const shifts = await db.shift.findMany({
    where: { OR: [{ date: { gte: isoToDate(addDays(today, -7)), lte: isoToDate(addDays(today, 7)) } }, { template: { kind: "HARVEST" } }] },
    select: { id: true, status: true },
  });
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
  return {
    "/admin/employees/[id]": ids(await db.volunteer.findMany({ where: { role: "STAFF" }, select: { id: true } })),
    "/admin/roster/[id]/site-form": ids(await db.shift.findMany({ where: { template: { kind: "HARVEST" } }, select: { id: true } })),
    "/app/shifts/[id]": ids(shifts.filter((s) => s.status !== "DRAFT")),
    "/app/training/[code]": (await db.trainingModule.findMany({ select: { code: true } })).map((m) => m.code),
    "/admin/roster/[id]": ids(shifts),
    "/admin/roster/[id]/edit": ids(shifts),
    // Employees' volunteer pages redirect to their employee pages.
    "/admin/volunteers/[id]": ids(await db.volunteer.findMany({ select: { id: true } })),
    "/admin/outbox/[id]": ids(await db.email.findMany({ select: { id: true } })),
    "/admin/training/sessions/[id]": ids(await db.trainingSession.findMany({ select: { id: true } })),
    // An agreement opens for the people whose roles it is for, and is a 404
    // for anyone else (the demo's are for volunteers, not employees).
    "/app/agreements/[id]": ids(await db.document.findMany({ where: { archived: false, kind: "AGREEMENT" }, select: { id: true } })),
    "/app/resources/[id]": ids(await db.document.findMany({ where: { archived: false, kind: { not: "AGREEMENT" } }, select: { id: true } })),
    // Older emails link here; each one redirects to its new page.
    "/app/policies/[id]": ids(await db.document.findMany({ where: { archived: false }, select: { id: true } })),
    "/admin/emails/[key]": TEMPLATES.map((t) => t.key),
    // Harvests with a lead, whose attendance only the lead (and coordinators)
    // can open.
    "/app/attendance/[id]": ids(await db.shift.findMany({ where: { leadId: { not: null }, status: "SCHEDULED", date: { gte: isoToDate(addDays(today, -ATTENDANCE_DAYS_AFTER)) } }, select: { id: true } })),
  };
}

/** Harvest attendance is only for a harvest's lead (and coordinators, who
 *  are not volunteer personas here): who leads which harvest. */
async function leads(): Promise<Map<string, string>> {
  const shifts = await db.shift.findMany({ where: { leadId: { not: null } }, select: { id: true, leadId: true } });
  return new Map(shifts.map((s) => [s.id, s.leadId!]));
}

function routes() {
  return globSync("src/app/**/page.tsx")
    .map((f) => "/" + f.replace(/^src\/app\/?/, "").replace(/\/?page\.tsx$/, ""))
    .map((r) => r.split("/").filter((s) => !/^\(.*\)$/.test(s)).join("/") || "/")
    .sort();
}

const HARVEST_ONLY_REDIRECTS: Record<string, string> = { "/app/shifts": "/app/harvest", "/app/gaps": "/app/harvest", "/app/slot": "/app/profile" };

/** Pages that moved and only redirect, for everyone: where each path goes. */
function movedTo(route: string, path: string, agreementIds: Set<string>, staffIds: Set<string>): string | undefined {
  if (route === "/admin/volunteers/[id]") {
    const id = decodeURIComponent(path.split("/").at(-1)!);
    return staffIds.has(id) ? `/admin/employees/${id}` : undefined;
  }
  if (route === "/app/policies") return "/app/resources";
  if (route === "/admin/policies") return "/admin/agreements";
  if (route === "/app/policies/[id]") {
    const id = decodeURIComponent(path.split("/").at(-1)!);
    return agreementIds.has(id) ? `/app/agreements/${id}` : `/app/resources/${id}`;
  }
  return undefined;
}

async function main() {
  const values = await resolvers();
  const agreementIds = new Set(values["/app/agreements/[id]"]);
  const staffIds = new Set(values["/admin/employees/[id]"]);
  const agreementRoles = new Map((await db.document.findMany({ where: { kind: "AGREEMENT" }, select: { id: true, roles: true } })).map((d) => [d.id, d.roles as string[]]));
  const leadOf = await leads();
  const leaders = new Set(values["/app/attendance/[id]"].map((id) => leadOf.get(id)));
  const personas = await db.volunteer.findMany({ where: { email: { in: PERSONAS.map((p) => p.email) } } });
  const admins = personas.filter((p) => p.role === "ADMIN");
  const volunteers = personas.filter((p) => p.role === "VOLUNTEER");
  const staff = personas.filter((p) => p.role === "STAFF");
  if (!admins.length || !volunteers.length || !staff.length) throw new Error("Seed has no admin, volunteer or employee persona");

  const cookies = new Map<string, string>();
  for (const p of personas) cookies.set(p.id, await webSession(p));
  const checks: Check[] = [
    { path: "/", persona: null, expect: 200 },
    { path: "/", persona: keyOf(volunteers[0]), cookie: cookies.get(volunteers[0].id), expect: 307, location: "/app" },
    { path: "/", persona: keyOf(admins[0]), cookie: cookies.get(admins[0].id), expect: 307, location: "/admin" },
    { path: "/sign-in", persona: null, expect: 200 },
    { path: "/sign-up", persona: null, expect: 200 },
    { path: "/sign-up", persona: keyOf(volunteers[0]), cookie: cookies.get(volunteers[0].id), expect: 307, location: "/app" },
    { path: "/sign-up", persona: keyOf(admins[0]), cookie: cookies.get(admins[0].id), expect: 200 },
    { path: "/sign-up/harvest", persona: null, expect: 200 },
    { path: "/sign-up/harvest", persona: keyOf(volunteers[0]), cookie: cookies.get(volunteers[0].id), expect: 307, location: "/app/harvest" },
    { path: "/sign-up/harvest", persona: keyOf(admins[0]), cookie: cookies.get(admins[0].id), expect: 200 },
    { path: "/app", persona: null, expect: 307, location: "/sign-in" },
    { path: "/admin", persona: null, expect: 307, location: "/sign-in" },
    { path: "/admin", persona: keyOf(volunteers[0]), cookie: cookies.get(volunteers[0].id), expect: 307, location: "/app" },
    { path: "/", persona: keyOf(staff[0]), cookie: cookies.get(staff[0].id), expect: 307, location: "/app/roster" },
    { path: "/admin", persona: keyOf(staff[0]), cookie: cookies.get(staff[0].id), expect: 307, location: "/app/roster" },
  ];
  for (const route of routes()) {
    const area = route.startsWith("/admin") ? admins : route.startsWith("/app") ? [...volunteers, ...staff] : null;
    if (!area) continue;
    let paths = [route];
    if (route.includes("[")) {
      const vs = values[route];
      if (!vs) throw new Error(`No smoke-test values for ${route}. Add a resolver in scripts/smoke.ts.`);
      if (!vs.length) throw new Error(`The seed has no rows for ${route}`);
      paths = vs.map((v) => route.replace(/\[[^\]]+\]/, encodeURIComponent(v)));
    }
    for (const p of area) {
      const inApp = route.startsWith("/app");
      const secrets = inApp && p.notes ? [p.notes] : [];
      // Harvest-only volunteers have no Shifts, Cover or regular slot pages;
      // employees only the roster, training, documents and their account;
      // volunteers have no read-only roster.
      const away =
        !inApp ? undefined
        : p.role === "STAFF" ? (staffMayVisit(route) ? undefined : "/app/roster")
        : route === "/app/roster" ? "/app/shifts"
        : harvestOnly(p) ? HARVEST_ONLY_REDIRECTS[route] : undefined;
      for (const path of paths) {
        const location = away ?? movedTo(route, path, agreementIds, staffIds);
        const id = decodeURIComponent(path.split("/").at(-1)!);
        // Someone who leads no harvest gets a 404 for attendance, and an
        // agreement not for any of their roles is a 404 too.
        const hidden =
          (route === "/app/attendance" && !leaders.has(p.id)) ||
          (route === "/app/attendance/[id]" && leadOf.get(id) !== p.id) ||
          (route === "/app/agreements/[id]" && !agreementRoles.get(id)?.some((r) => (p.roles as string[]).includes(r)));
        checks.push({ path, persona: keyOf(p), cookie: cookies.get(p.id), expect: location ? 307 : hidden ? 404 : 200, location, secrets });
      }
    }
  }

  const failures: string[] = [];
  const queue = [...checks];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        const res = await fetch(base + c.path, {
          redirect: "manual",
          headers: c.cookie ? { cookie: `${SESSION_COOKIE}=${c.cookie}` } : {},
        });
        const location = res.headers.get("location");
        const who = c.persona ?? "signed out";
        const html = await res.text();
        if (res.status !== c.expect) failures.push(`${c.path} as ${who}: expected ${c.expect}, got ${res.status}`);
        else if (c.location && location && new URL(location, base).pathname !== c.location)
          failures.push(`${c.path} as ${who}: redirected to ${location}, expected ${c.location}`);
        const leak = leaks(html, c.secrets ?? []);
        if (leak) failures.push(`${c.path} as ${who}: the page contains ${leak}`);
      }
    }),
  );

  const apiChecks = await mobileApiChecks(admins, volunteers, staff, values, leadOf, failures);
  const total = checks.length + apiChecks;

  if (failures.length) {
    console.error(`${failures.length} of ${total} smoke checks failed:\n  ${failures.join("\n  ")}`);
    process.exitCode = 1;
  } else {
    console.log(`All ${total} smoke checks passed against ${base} (${checks.length} pages, ${apiChecks} native app API calls).`);
  }
}

// Native app API ---------------------------------------------------------------

const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number";
const isArr = Array.isArray;
// Keyed by every action kind, so adding one to the API fails typecheck here.
const ACTIONS: string[] = Object.keys({ PAST: true, CANCELLED: true, MINE: true, BLOCKED: true, FULL: true, BOOK: true } satisfies Record<Api.ShiftAction["kind"], true>);
const shiftOk = (s: Api.ShiftSummary) => isStr(s.id) && isStr(s.iso) && isStr(s.name) && isArr(s.crew) && ACTIONS.includes(s.action?.kind);

/** Every read endpoint as every persona (the coordinator's under /admin
 *  too), plus the auth edges. Returns how many calls were made; problems go
 *  into `failures`. */
async function mobileApiChecks(admins: Volunteer[], volunteers: Volunteer[], staff: Volunteer[], values: Record<string, string[]>, leadOf: Map<string, string>, failures: string[]) {
  let calls = 0;
  async function call<T>(who: string, method: string, path: string, opts: { token?: string; body?: unknown; expect?: number; check?: (body: T) => boolean } = {}) {
    calls++;
    const res = await fetch(`${base}/api/mobile${path}`, {
      method,
      headers: { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...(opts.body ? { "content-type": "application/json" } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const expect = opts.expect ?? 200;
    const body = (await res.json().catch(() => null)) as T | null;
    const label = `API ${method} ${path} as ${who}`;
    if (res.status !== expect) failures.push(`${label}: expected ${expect}, got ${res.status} ${JSON.stringify(body)}`);
    else if (expect >= 400 && !isStr((body as Api.ApiFailure | null)?.error)) failures.push(`${label}: no { error } in the ${expect} response`);
    else if (body === null || (opts.check && !opts.check(body))) failures.push(`${label}: unexpected shape ${JSON.stringify(body).slice(0, 300)}`);
    return body;
  }

  await call("signed out", "GET", "/session", { expect: 401 });
  await call("signed out", "GET", "/session", { token: "not-a-real-token", expect: 401 });
  await call("signed out", "GET", "/no-such-endpoint", { expect: 404 });
  await call<Api.DemoPersonas>("signed out", "GET", "/auth/personas", {
    check: (b) => [...admins, ...volunteers, ...staff].every((v) => b.personas.some((p) => p.key === keyOf(v))),
  });
  await call<Api.AuthConfig>("signed out", "GET", "/auth/config", { check: (b) => b.demo === true && b.google === false && b.apple === false && isStr(b.webUrl) });
  // An empty sign-up is refused field by field, and nothing is recorded.
  await call<Api.ApiFailure>("signed out", "POST", "/apply", { body: { privacy: false }, expect: 400, check: (b) => isStr(b.fields?.firstName) && isStr(b.fields?.privacy) });

  const shiftIds = values["/app/shifts/[id]"];
  const moduleCodes = values["/app/training/[code]"];
  const agreementIds = values["/app/agreements/[id]"];
  const resourceIds = values["/app/resources/[id]"];
  // The legacy list shows Health and safety as policies.
  const policyCount = await db.document.count({ where: { archived: false, kind: { in: ["POLICY", "HEALTH_SAFETY"] } } });
  await Promise.all(
    volunteers.map(async (v) => {
      const who = keyOf(v);
      const signIn = await call<Api.SignInResult>(who, "POST", "/auth/demo", { body: { personaKey: who }, check: (b) => isStr(b.token) && b.session.me.id === v.id });
      const token = signIn?.token;
      if (!token) return;
      const today = todayISO();
      const get = <T>(path: string, check: (b: T) => boolean) => call<T>(who, "GET", path, { token, check });
      await get<Api.MobileSession>("/session", (b) => b.me.id === v.id && b.today === today && isNum(b.badges.cover) && isNum(b.badges.training) && isNum(b.badges.induction) && b.badges.policies === 0 && typeof b.attendance === "boolean" && b.coordinator === null && b.staff === false);
      await call(who, "GET", "/admin", { token, expect: 403 });
      await call(who, "GET", "/staff/roster", { token, expect: 403 });
      await get<Api.Home>("/home", (b) => b.today === today && isStr(b.empty.cta) && isNum(b.impact.meals) && (b.next === null || shiftOk(b.next)) && (b.leading === null || isNum(b.leading.toMark)));
      for (const week of ["", `?week=${addDays(today, 7)}`]) {
        await get<Api.ShiftsWeek>(`/shifts${week}`, (b) => b.days.length === 5 && b.days.every((d) => isArr(d.shifts) && d.shifts.every(shiftOk)));
      }
      for (const id of shiftIds) await get<Api.ShiftDetail>(`/shifts/${id}`, (b) => b.id === id && shiftOk(b) && isArr(b.stops) && (b.siteInduction === null || (isArr(b.siteInduction.paragraphs) && typeof b.siteInduction.current === "boolean")));
      await get<Api.CoverList>("/cover", (b) => b.shifts.every((s) => shiftOk(s) && s.isGap));
      await get<Api.TrainingOverview>("/training", (b) => b.required.length > 0 && isNum(b.summary.current) && isArr(b.sessions) && isArr(b.comingSoon) && typeof b.induction.complete === "boolean");
      await get<Api.InductionOverview>("/induction", (b) => b.today === today && isStr(b.moj.status) && isStr(b.moj.requestUrl) && b.agreements.every((a) => a.kind === "AGREEMENT" && isNum(a.version)));
      await get<Api.AgreementList>("/agreements", (b) => b.agreements.length === agreementIds.length && b.agreements.every((a) => a.kind === "AGREEMENT"));
      for (const id of agreementIds) await get<Api.DocumentItem>(`/agreements/${id}`, (b) => b.id === id && isArr(b.paragraphs));
      await get<Api.ResourceList>("/resources", (b) => b.resources.length === resourceIds.length && b.resources.every((r) => isStr(r.addedISO) && typeof r.isNew === "boolean"));
      for (const id of resourceIds) await get<Api.ResourceItem>(`/resources/${id}`, (b) => b.id === id && isArr(b.paragraphs));
      // App builds up to 1.0.3: agreements and policies, none to tick.
      await get<Api.PolicyList>("/policies", (b) => b.documents.length === agreementIds.length + policyCount && b.documents.every((d) => d.kind === "AGREEMENT" || !d.needsAction));
      // Harvest attendance: only for the lead of a harvest.
      const leading = values["/app/attendance/[id]"].filter((id) => leadOf.get(id) === v.id);
      if (leading.length > 0) {
        await get<Api.AttendanceList>("/attendance", (b) => b.today === today && leading.every((id) => b.shifts.some((s) => s.id === id && s.leading)));
        for (const id of leading) await get<Api.AttendanceDetail>(`/attendance/${id}`, (b) => b.id === id && b.crew.every((c) => isStr(c.assignmentId) && isStr(c.status)));
      } else {
        await call(who, "GET", "/attendance", { token, expect: 404 });
      }
      for (const code of moduleCodes) await get<Api.TrainingModuleDetail>(`/training/modules/${code}`, (b) => b.module.code === code && isArr(b.paragraphs) && isArr(b.links));
      await get<Api.SlotOverview>("/slot", (b) => isArr(b.slots) && isArr(b.absences) && isArr(b.upcoming));
      await get<Api.SecurityOverview>("/security", (b) => typeof b.hasPassword === "boolean" && typeof b.appleAvailable === "boolean" && isArr(b.passkeys) && isStr(b.manageUrl));
      await get<Api.HarvestOverview>("/harvest", (b) => isNum(b.poolCount) && b.training.length > 0 && b.harvests.every((s) => shiftOk(s) && s.kind === "HARVEST"));
      const profile: Api.ProfileInput = { phone: v.phone ?? "", suburb: v.suburb ?? "", emergencyName: v.emergencyName ?? "", emergencyPhone: v.emergencyPhone ?? "", availabilityNote: v.availabilityNote ?? "", lastMinuteOk: v.lastMinuteOk };
      await call<Api.MutationOk>(who, "PATCH", "/profile", { token, body: profile, check: (b) => isStr(b.message) });
      await call<Api.MutationOk>(who, "DELETE", "/auth/session", { token, body: {}, check: (b) => isStr(b.message) });
      await call(who, "GET", "/session", { token, expect: 401 });
    }),
  );

  // Employees: the read-only roster, their training and documents.
  const staffWeekOk = (b: Api.StaffWeek, today: string) =>
    b.today === today && b.days.length === 7 && b.days.every((d) => isStr(d.iso) && d.shifts.every((s) => isStr(s.id) && isStr(s.name) && isArr(s.crew) && isNum(s.booked)) && isArr(d.sessions));
  for (const e of staff) {
    const who = keyOf(e);
    const signIn = await call<Api.SignInResult>(who, "POST", "/auth/demo", { body: { personaKey: who }, check: (b) => isStr(b.token) && b.session.me.id === e.id });
    const token = signIn?.token;
    if (!token) continue;
    const today = todayISO();
    const get = <T>(path: string, check: (b: T) => boolean) => call<T>(who, "GET", path, { token, check });
    await get<Api.MobileSession>("/session", (b) => b.me.id === e.id && b.staff === true && b.coordinator === null);
    await call(who, "GET", "/admin", { token, expect: 403 });
    for (const week of ["", `?week=${addDays(today, 7)}`]) await get<Api.StaffWeek>(`/staff/roster${week}`, (b) => staffWeekOk(b, today));
    await call(who, "GET", "/staff/roster?week=not-a-date", { token, expect: 400 });
    await get<Api.TrainingOverview>("/training", (b) => b.required.length > 0 && isNum(b.summary.current));
    await get<Api.AgreementList>("/agreements", (b) => isArr(b.agreements));
    await get<Api.ResourceList>("/resources", (b) => isArr(b.resources));
    await get<Api.SecurityOverview>("/security", (b) => typeof b.hasPassword === "boolean" && isArr(b.passkeys));
    await call<Api.MutationOk>(who, "DELETE", "/auth/session", { token, body: {}, check: (b) => isStr(b.message) });
  }

  // The coordinator's screens.
  const adminShiftIds = values["/admin/roster/[id]"];
  const sessionIds = values["/admin/training/sessions/[id]"];
  const profileIds = (await db.volunteer.findMany({ where: { status: { not: "DELETED" } }, select: { id: true } })).map((v) => v.id);
  const adminShiftOk = (s: Api.AdminShiftSummary) => isStr(s.id) && isStr(s.iso) && isStr(s.name) && isStr(s.status) && isNum(s.toMark) && isArr(s.causes);
  for (const a of admins) {
    const who = keyOf(a);
    const signIn = await call<Api.SignInResult>(who, "POST", "/auth/demo", { body: { personaKey: who }, check: (b) => isStr(b.token) && b.session.me.id === a.id });
    const token = signIn?.token;
    if (!token) continue;
    const today = todayISO();
    const get = <T>(path: string, check: (b: T) => boolean) => call<T>(who, "GET", path, { token, check });
    await get<Api.MobileSession>("/session", (b) => b.me.id === a.id && b.coordinator !== null && isNum(b.coordinator.applications));
    await get<Api.AdminToday>("/admin", (b) => b.today === today && b.shifts.every(adminShiftOk) && b.gaps.every((s) => adminShiftOk(s) && s.isGap) && isArr(b.applications) && isNum(b.training.percentCurrent));
    for (const week of ["", `?week=${addDays(today, 7)}`]) {
      await get<Api.AdminWeek>(`/admin/roster${week}`, (b) => b.days.length === 7 && b.days.every((d) => d.shifts.every(adminShiftOk) && isArr(d.sessions)));
    }
    await get<Api.AdminHarvests>("/admin/harvests", (b) => isNum(b.pool) && [...b.upcoming, ...b.past].every((s) => adminShiftOk(s) && s.kind === "HARVEST"));
    for (const id of adminShiftIds) await get<Api.AdminShiftDetail>(`/admin/shifts/${id}`, (b) => b.id === id && adminShiftOk(b) && isArr(b.crew) && isArr(b.candidates) && isStr(b.webUrl));
    for (const id of values["/admin/roster/[id]/site-form"]) await get<Api.SiteFormDetail>(`/admin/shifts/${id}/site-form`, (b) => b.shiftId === id && isStr(b.siteName));
    await get<Api.AdminVolunteerList>("/admin/volunteers", (b) => b.volunteers.length > 0 && b.volunteers.every((v) => isStr(v.id) && isStr(v.training)));
    for (const id of profileIds) await get<Api.AdminVolunteerDetail>(`/admin/volunteers/${id}`, (b) => b.id === id && isArr(b.training) && isArr(b.contact) && isStr(b.webUrl));
    await get<Api.AdminApplications>("/admin/applications", (b) => b.pending.every((p) => isStr(p.id) && isArr(p.startingRoles)) && isArr(b.waitlisted) && b.waitlisted.length > 0);
    await get<Api.AdminAbsences>("/admin/absences", (b) => b.today === today && b.absences.every((x) => isStr(x.startISO) && isArr(x.released)));
    await get<Api.AdminSessions>("/admin/training/sessions", (b) => isArr(b.upcoming) && isArr(b.recent));
    for (const id of sessionIds) await get<Api.AdminSessionDetail>(`/admin/training/sessions/${id}`, (b) => b.id === id && isArr(b.people) && isArr(b.trainerOptions));
    await get<Api.AnnouncementOptions>("/admin/announcements", (b) => b.shiftTypes.length > 0);
    await call<Api.AudiencePreview>(who, "POST", "/admin/announcements/audience", { token, body: { audience: "ALL" }, check: (b) => b.count > 0 && isStr(b.label) });
    await call<Api.MutationOk>(who, "DELETE", "/auth/session", { token, body: {}, check: (b) => isStr(b.message) });
  }
  return calls;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.session.deleteMany({ where: { userAgent: "smoke test" } });
    await db.$disconnect();
  });
