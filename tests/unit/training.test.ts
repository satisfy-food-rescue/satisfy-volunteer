import { describe, expect, it } from "vitest";
import type { TrainingModule, TrainingRecord } from "@/generated/prisma/client";
import { isoToDate } from "@/lib/dates";
import { eligibilityFor, inGrace, moduleStatuses, sessionUnwantedReason, sessionWanted, trainingSummary } from "@/lib/training";

const TODAY = "2026-10-02";
const JOINED = isoToDate("2025-01-01");

function mod(over: Partial<TrainingModule> & Pick<TrainingModule, "id" | "code">): TrainingModule {
  return {
    name: over.code,
    description: "",
    validityMonths: 12,
    requiredRoles: ["WAREHOUSE"],
    mandatoryBeforeFirstShift: false,
    delivery: "ONLINE_CONFIRM",
    content: null,
    order: 0,
    prerequisiteId: null,
    inDevelopment: false,
    graceRoles: [],
    graceFrom: null,
    graceUntil: null,
    ...over,
  };
}

function record(moduleId: string, completedISO: string, expiresISO: string | null): TrainingRecord {
  return { id: `${moduleId}-${completedISO}`, volunteerId: "v", moduleId, completedAt: isoToDate(completedISO), expiresAt: expiresISO ? isoToDate(expiresISO) : null, method: "ONLINE", sessionId: null, comment: null };
}

const visit = mod({ id: "m1", code: "INITIAL_VISIT", validityMonths: null, mandatoryBeforeFirstShift: true, delivery: "IN_PERSON", requiredRoles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], order: 1 });
const handling = mod({ id: "m2", code: "MANUAL_HANDLING", requiredRoles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], order: 2 });
const route = mod({ id: "m3", code: "ROUTE", requiredRoles: ["DRIVERS_ASSISTANT"], delivery: "IN_PERSON", order: 3 });
const modules = [route, handling, visit];

describe("moduleStatuses", () => {
  it("derives each status from the latest record", () => {
    const records = [
      record("m1", "2024-01-10", null),
      record("m2", "2025-01-01", "2026-01-01"), // superseded
      record("m2", "2025-10-20", "2026-10-20"), // latest: 18 days left
    ];
    const statuses = moduleStatuses({ roles: ["WAREHOUSE"], joinedAt: JOINED }, modules, records, TODAY);
    expect(statuses.map((s) => [s.module.code, s.status])).toEqual([
      ["INITIAL_VISIT", "COMPLETE"],
      ["MANUAL_HANDLING", "DUE_SOON"],
      ["ROUTE", "NOT_REQUIRED"],
    ]);
    expect(statuses[1].daysLeft).toBe(18);
  });

  it("marks lapsed and missing training", () => {
    const records = [record("m2", "2025-09-01", "2026-09-01")];
    const statuses = moduleStatuses({ roles: ["DRIVERS_ASSISTANT"], joinedAt: JOINED }, modules, records, TODAY);
    expect(Object.fromEntries(statuses.map((s) => [s.module.code, s.status]))).toEqual({
      INITIAL_VISIT: "NOT_STARTED",
      MANUAL_HANDLING: "OVERDUE",
      ROUTE: "NOT_STARTED",
    });
    const summary = trainingSummary(statuses);
    expect(summary).toMatchObject({ overdue: 1, notStarted: 2, compliant: false, worst: "OVERDUE" });
  });
});

describe("the booking gate", () => {
  const current = [record("m1", "2024-01-10", null), record("m2", "2026-06-01", "2027-06-01"), record("m3", "2026-06-01", "2027-06-01")];

  it("lets a trained volunteer with the role book", () => {
    const statuses = moduleStatuses({ roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"], joinedAt: JOINED }, modules, current, TODAY);
    expect(eligibilityFor({ roles: ["WAREHOUSE", "DRIVERS_ASSISTANT"] }, "DRIVERS_ASSISTANT", statuses, null)).toMatchObject({ eligible: true, reason: null });
  });

  it("requires the role", () => {
    const statuses = moduleStatuses({ roles: ["WAREHOUSE"], joinedAt: JOINED }, modules, current, TODAY);
    const e = eligibilityFor({ roles: ["WAREHOUSE"] }, "DRIVERS_ASSISTANT", statuses, null);
    expect(e.eligible).toBe(false);
    expect(e.hasRole).toBe(false);
    expect(e.reason).toMatch(/driver help role/i);
  });

  it("blocks on an overdue refresher, naming it", () => {
    const lapsed = [record("m1", "2024-01-10", null), record("m2", "2025-09-01", "2026-09-01"), record("m3", "2026-06-01", "2027-06-01")];
    const roles = ["WAREHOUSE", "DRIVERS_ASSISTANT"] as const;
    const e = eligibilityFor({ roles: [...roles] }, "DRIVERS_ASSISTANT", moduleStatuses({ roles: [...roles], joinedAt: JOINED }, modules, lapsed, TODAY), null);
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("Complete the MANUAL_HANDLING refresher to book driver help shifts");
  });

  it("asks new volunteers for their first stage before anything else", () => {
    const e = eligibilityFor({ roles: ["WAREHOUSE"] }, "WAREHOUSE", moduleStatuses({ roles: ["WAREHOUSE"], joinedAt: JOINED }, modules, [], TODAY), null);
    expect(e.blockers.map((b) => b.module.code)).toEqual(["INITIAL_VISIT", "MANUAL_HANDLING"]);
    expect(e.reason).toBe("Complete INITIAL_VISIT before your first shift");
  });

  it("still allows booking while a module is only due soon", () => {
    const dueSoon = [record("m1", "2024-01-10", null), record("m2", "2025-10-10", "2026-10-10")];
    const e = eligibilityFor({ roles: ["WAREHOUSE"] }, "WAREHOUSE", moduleStatuses({ roles: ["WAREHOUSE"], joinedAt: JOINED }, modules, dueSoon, TODAY), null);
    expect(e.eligible).toBe(true);
  });
});

describe("stages in order", () => {
  const t1 = mod({ id: "t1", code: "T1", validityMonths: null, delivery: "IN_PERSON", order: 5 });
  const t2 = mod({ id: "t2", code: "T2", validityMonths: null, delivery: "IN_PERSON", order: 6, prerequisiteId: "t1" });
  const soon = mod({ id: "s", code: "SOON", order: 7, inDevelopment: true });
  const all = [visit, handling, t1, t2, soon];

  it("locks a stage until the one before it is done", () => {
    const before = moduleStatuses({ roles: ["WAREHOUSE"], joinedAt: JOINED }, all, [], TODAY);
    expect(before.find((s) => s.module.code === "T1")?.lockedBy).toBeNull();
    expect(before.find((s) => s.module.code === "T2")?.lockedBy?.code).toBe("T1");
    const after = moduleStatuses({ roles: ["WAREHOUSE"], joinedAt: JOINED }, all, [record("t1", "2026-09-01", null)], TODAY);
    expect(after.find((s) => s.module.code === "T2")?.lockedBy).toBeNull();
  });

  it("never locks a stage already done, even if records came in out of order", () => {
    const st = moduleStatuses({ roles: ["WAREHOUSE"], joinedAt: JOINED }, all, [record("t2", "2026-09-01", null)], TODAY);
    expect(st.find((s) => s.module.code === "T2")).toMatchObject({ status: "COMPLETE", lockedBy: null });
  });

  it("keeps modules in development out of what is required", () => {
    const st = moduleStatuses({ roles: ["WAREHOUSE"], joinedAt: JOINED }, all, [], TODAY);
    expect(st.find((s) => s.module.code === "SOON")).toMatchObject({ required: false, status: "NOT_REQUIRED" });
    expect(eligibilityFor({ roles: ["WAREHOUSE"] }, "WAREHOUSE", st, null).blockers.map((b) => b.module.code)).not.toContain("SOON");
  });
});

describe("which sessions a volunteer is offered", () => {
  const t1 = mod({ id: "s1", code: "T1", name: "T1 Sorting", delivery: "IN_PERSON", validityMonths: null, requiredRoles: ["WAREHOUSE"] });
  const refresher = mod({ id: "s2", code: "FIRST_AID", name: "First aid", delivery: "IN_PERSON", validityMonths: 12, requiredRoles: ["WAREHOUSE", "HARVEST"] });
  const modules = [t1, refresher];
  const of = (roles: ("WAREHOUSE" | "HARVEST")[], records: TrainingRecord[], id: string) => moduleStatuses({ roles, joinedAt: JOINED }, modules, records, TODAY).find((s) => s.module.id === id);

  it("offers a stage the volunteer's roles need and they have not done", () => {
    expect(sessionWanted(of(["WAREHOUSE"], [], "s1"))).toBe(true);
    expect(sessionUnwantedReason(of(["WAREHOUSE"], [], "s1"))).toBeNull();
  });

  it("does not offer a stage outside the volunteer's roles, such as T1 to a harvester", () => {
    expect(sessionWanted(of(["HARVEST"], [], "s1"))).toBe(false);
    expect(sessionUnwantedReason(of(["HARVEST"], [], "s1"))).toBe("T1 Sorting is not part of the training for your roles.");
  });

  it("does not offer a stage already completed", () => {
    expect(sessionUnwantedReason(of(["WAREHOUSE"], [record("s1", "2026-09-01", null)], "s1"))).toBe("You have already completed T1 Sorting.");
  });

  it("offers a refresher once it is due soon or overdue", () => {
    expect(sessionWanted(of(["WAREHOUSE"], [record("s2", "2025-10-20", "2026-10-20")], "s2"))).toBe(true);
    expect(sessionWanted(of(["WAREHOUSE"], [record("s2", "2025-09-01", "2026-09-01")], "s2"))).toBe(true);
    expect(sessionWanted(of(["WAREHOUSE"], [record("s2", "2026-06-01", "2027-06-01")], "s2"))).toBe(false);
  });
});

describe("training added later", () => {
  const added = mod({ id: "m9", code: "LADDERS", graceRoles: ["WAREHOUSE"], graceFrom: isoToDate("2026-09-01"), graceUntil: isoToDate("2026-11-01") });
  const elig = (joinedAt: Date, today: string, roles: ("WAREHOUSE" | "TRAINING")[] = ["WAREHOUSE"]) => {
    const volunteer = { roles, joinedAt };
    return eligibilityFor(volunteer, "WAREHOUSE", moduleStatuses(volunteer, [added], [], today), null).blockers.length === 0;
  };

  it("lets current volunteers keep booking until the grace period ends", () => {
    expect(elig(JOINED, TODAY)).toBe(true);
    expect(elig(JOINED, "2026-11-01")).toBe(true);
    expect(elig(JOINED, "2026-11-02")).toBe(false);
  });

  it("covers only the roles that newly need it", () => {
    const volunteer = { roles: ["WAREHOUSE" as const, "HARVEST" as const], joinedAt: JOINED };
    const both = mod({ ...added, requiredRoles: ["WAREHOUSE", "HARVEST"] });
    const [status] = moduleStatuses(volunteer, [both], [], TODAY);
    expect(inGrace(status!, "WAREHOUSE")).toBe(true);
    expect(inGrace(status!, "HARVEST")).toBe(false);
  });

  it("needs it straight away from people who joined since, or are still in training", () => {
    expect(elig(isoToDate("2026-09-02"), TODAY)).toBe(false);
    expect(elig(JOINED, TODAY, ["WAREHOUSE", "TRAINING"])).toBe(false);
  });
});
