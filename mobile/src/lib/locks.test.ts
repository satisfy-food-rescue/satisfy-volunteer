import type { ShiftAction, ShiftSummary } from "@satisfy/core/api";
import { describe, expect, it } from "vitest";

import { lockLabel, locksOf } from "./locks";

const shift = (kind: ShiftSummary["kind"], action: ShiftAction) => ({ kind, action }) as ShiftSummary;
const blocked = (reason: string, fix: "training" | "role", moduleCode: string | null = null): ShiftAction => ({ kind: "BLOCKED", reason, fix, moduleCode });

describe("locks", () => {
  it("labels each kind of lock", () => {
    expect(lockLabel("induction")).toBe("Induction needed");
    expect(lockLabel("training")).toBe("Training needed");
    expect(lockLabel("role")).toBe("Role needed");
    expect(lockLabel("harvestPool")).toBe("Join the pool");
  });

  it("keeps one lock per shift kind and reason, with the kind for the banner", () => {
    const mh = blocked("Complete the Manual Handling refresher to book sorting shifts", "training", "MANUAL_HANDLING");
    const locks = locksOf([shift("WAREHOUSE", mh), shift("WAREHOUSE", mh), shift("VOLUNTEER_DRIVER", blocked("Volunteer driver shifts need the volunteer driver role.", "role")), shift("WAREHOUSE", { kind: "BOOK", cover: false, siteInduction: false })]);
    expect(locks).toEqual([
      { kind: "WAREHOUSE", fix: "training", reason: "Complete the Manual Handling refresher to book sorting shifts", moduleCode: "MANUAL_HANDLING" },
      { kind: "VOLUNTEER_DRIVER", fix: "role", reason: "Volunteer driver shifts need the volunteer driver role.", moduleCode: null },
    ]);
  });
});
