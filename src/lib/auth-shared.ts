// Auth constants and pure helpers with no server dependencies, shared by the
// proxy (src/proxy.ts), server code and tests.
import type { AccountRole } from "@satisfy/core/domain";

export const SESSION_COOKIE = "sfr_session";

/** Request header the proxy sets so server code knows the current path. */
export const PATH_HEADER = "x-sfr-path";

export { PASSWORD_MIN } from "@satisfy/core/sign-in";

/**
 * Only same-origin relative paths are allowed as post-sign-in destinations,
 * never an absolute or protocol-relative URL smuggled in through `?next=`.
 */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/")) return null;
  // Browsers strip tabs and newlines and treat "\" as "/", so "/\t/evil.com"
  // or "/\\evil.com" would become protocol-relative. Refuse control characters
  // and backslashes outright, then check the result stays on this origin.
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return null;
  const base = "http://same.origin";
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    return null;
  }
  if (url.origin !== base) return null;
  return url.pathname + url.search + url.hash;
}

/** The parts of /app an employee (STAFF) can open: the read-only roster,
 *  their training, the resources, their own profile and sign-in, and the
 *  harvests, where they can join the pool and see what is on. Agreements are
 *  for volunteers. Anything else under /app sends them home. */
// The induction is there for an employee's Ministry of Justice check.
export const STAFF_PATHS = ["/app/roster", "/app/training", "/app/induction", "/app/policies", "/app/resources", "/app/profile", "/app/security", "/app/harvest"];

/** `volunteering`: an employee who volunteers too (Volunteer.alsoVolunteers)
 *  has the whole volunteer app, as well as the roster. */
export function staffMayVisit(path: string, volunteering = false): boolean {
  return volunteering || STAFF_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
}

/** Where someone's home is: the admin for coordinators, the read-only
 *  roster for employees, the volunteer app for everyone else. */
export function homePath(role: AccountRole): string {
  return role === "ADMIN" ? "/admin" : role === "STAFF" ? "/app/roster" : "/app";
}

/** Where someone lands after signing in. Admins cannot be sent into the
 *  volunteer app by a stale `next`, and volunteers never into /admin;
 *  employees only reach the pages open to them (all of the app when they
 *  volunteer too). */
export function postSignInPath({ role, alsoVolunteers }: { role: AccountRole; alsoVolunteers: boolean }, next?: string | null): string {
  const home = homePath(role);
  const safe = safeNextPath(next);
  if (!safe) return home;
  if (role !== "ADMIN" && safe.startsWith("/admin")) return home;
  if (role === "STAFF" && !staffMayVisit(new URL(safe, "http://same.origin").pathname, alsoVolunteers)) return home;
  return safe;
}
