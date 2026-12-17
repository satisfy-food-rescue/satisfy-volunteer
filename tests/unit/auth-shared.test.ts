import { describe, expect, it } from "vitest";
import { homePath, postSignInPath, safeNextPath, staffMayVisit } from "@/lib/auth-shared";

describe("safeNextPath", () => {
  it("keeps same-origin paths", () => {
    expect(safeNextPath("/app/shifts/abc")).toBe("/app/shifts/abc");
    expect(safeNextPath("/admin/roster?week=2026-10-05")).toBe("/admin/roster?week=2026-10-05");
  });

  it.each([null, undefined, "", "app", "https://evil.example", "//evil.example", "/\\evil.example", "/\\/evil.example", "/\t/evil.example", "/\n/evil.example", "/\r//evil.example", "///evil.example"])(
    "rejects %s",
    (next) => {
      expect(safeNextPath(next)).toBeNull();
    },
  );
});

const person = (role: "ADMIN" | "VOLUNTEER" | "STAFF", alsoVolunteers = false) => ({ role, alsoVolunteers });

describe("postSignInPath", () => {
  it("sends people home without a destination", () => {
    expect(postSignInPath(person("ADMIN"), null)).toBe("/admin");
    expect(postSignInPath(person("VOLUNTEER"), undefined)).toBe("/app");
  });

  it("honours a safe destination", () => {
    expect(postSignInPath(person("VOLUNTEER"), "/app/training")).toBe("/app/training");
    expect(postSignInPath(person("ADMIN"), "/admin/volunteers/x")).toBe("/admin/volunteers/x");
    expect(postSignInPath(person("ADMIN"), "/app/shifts/y")).toBe("/app/shifts/y");
  });

  it("never sends a volunteer into the coordinator area", () => {
    expect(postSignInPath(person("VOLUNTEER"), "/admin/outbox")).toBe("/app");
  });

  it("sends an employee home to the roster, and only to pages open to them", () => {
    expect(homePath("STAFF")).toBe("/app/roster");
    expect(postSignInPath(person("STAFF"), null)).toBe("/app/roster");
    expect(postSignInPath(person("STAFF"), "/app/training?tab=done")).toBe("/app/training?tab=done");
    expect(postSignInPath(person("STAFF"), "/app/shifts")).toBe("/app/roster");
    expect(postSignInPath(person("STAFF"), "/app")).toBe("/app/roster");
    expect(postSignInPath(person("STAFF"), "/admin")).toBe("/app/roster");
  });

  it("ignores an unsafe destination", () => {
    expect(postSignInPath(person("VOLUNTEER"), "//evil.example")).toBe("/app");
  });
});

describe("postSignInPath for an employee who volunteers", () => {
  it("keeps a deep link into the volunteer app, but never into /admin", () => {
    expect(postSignInPath(person("STAFF", true), "/app/induction")).toBe("/app/induction");
    expect(postSignInPath(person("STAFF", true), "/app/shifts/abc")).toBe("/app/shifts/abc");
    expect(postSignInPath(person("STAFF", true), "/admin")).toBe("/app/roster");
    expect(postSignInPath(person("STAFF"), "/app/shifts/abc")).toBe("/app/roster");
    // The induction holds an employee's Ministry of Justice check.
    expect(postSignInPath(person("STAFF"), "/app/induction")).toBe("/app/induction");
  });
});

describe("staffMayVisit", () => {
  it("allows the employee pages and their children only", () => {
    expect(staffMayVisit("/app/roster")).toBe(true);
    expect(staffMayVisit("/app/resources/abc")).toBe(true);
    expect(staffMayVisit("/app/rosters")).toBe(false);
    expect(staffMayVisit("/app")).toBe(false);
    expect(staffMayVisit("/app/shifts")).toBe(false);
  });

  it("keeps agreements for an employee who volunteers too", () => {
    expect(staffMayVisit("/app/agreements")).toBe(false);
    expect(staffMayVisit("/app/agreements/abc")).toBe(false);
    expect(staffMayVisit("/app/agreements", true)).toBe(true);
  });

  it("lets an employee join the harvest pool, and opens the whole app to one who volunteers", () => {
    expect(staffMayVisit("/app/harvest")).toBe(true);
    expect(staffMayVisit("/app/shifts", true)).toBe(true);
    expect(staffMayVisit("/app", true)).toBe(true);
  });
});
