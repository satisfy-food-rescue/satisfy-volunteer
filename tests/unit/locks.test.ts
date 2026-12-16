import { describe, expect, it } from "vitest";
import { summariseLocks, unlockNote, type LockItem } from "@satisfy/core/locks";

const mh = (kind: LockItem["kind"], label: string): LockItem => ({ kind, fix: "training", reason: `Complete the Manual Handling refresher to book ${label} shifts`, moduleCode: "MANUAL_HANDLING" });
const role = (kind: LockItem["kind"], label: string): LockItem => ({ kind, fix: "role", reason: `${label} shifts need the ${label.toLowerCase()} role. Ask the coordinator to add it to your profile.`, moduleCode: null });

describe("summariseLocks", () => {
  it("is null with nothing locked", () => {
    expect(summariseLocks([])).toBeNull();
  });

  it("says a module once for every kind it blocks, and links to it", () => {
    expect(summariseLocks([mh("WAREHOUSE", "sorting"), mh("DRIVERS_ASSISTANT", "driver help")])).toEqual({
      reasons: ["Complete the Manual Handling refresher to book sorting and driver help shifts."],
      fix: "training",
      moduleCode: "MANUAL_HANDLING",
      rolesOnly: false,
    });
  });

  it("names the kinds in the roles' order, whichever locked shift comes first", () => {
    expect(summariseLocks([mh("DRIVERS_ASSISTANT", "driver help"), mh("WAREHOUSE", "sorting")])?.reasons).toEqual([
      "Complete the Manual Handling refresher to book sorting and driver help shifts.",
    ]);
  });

  it("offers the volunteer's own step before asking for a role", () => {
    const s = summariseLocks([role("VOLUNTEER_DRIVER", "Volunteer driver"), mh("DRIVERS_ASSISTANT", "driver help")]);
    expect(s).toMatchObject({ fix: "training", moduleCode: "MANUAL_HANDLING", rolesOnly: false });
    expect(s?.reasons).toEqual(["Complete the Manual Handling refresher to book driver help shifts.", "Volunteer driver shifts need a role you don't have yet."]);
  });

  it("puts the induction ahead of training, and the harvest pool ahead of a role", () => {
    const induction: LockItem = { kind: "WAREHOUSE", fix: "induction", reason: "Your induction comes first. Then your training opens, and shifts after that.", moduleCode: null };
    expect(summariseLocks([mh("WAREHOUSE", "sorting"), induction])).toMatchObject({ fix: "induction", moduleCode: null, reasons: [induction.reason, "Complete the Manual Handling refresher to book sorting shifts."] });
    expect(summariseLocks([role("DISTRIBUTION", "Distribution"), { kind: "HARVEST", fix: "harvestPool", reason: "Join the harvest pool to sign up for harvests.", moduleCode: null }])?.fix).toBe("harvestPool");
  });

  it("makes missing roles one quiet sentence", () => {
    expect(summariseLocks([role("VOLUNTEER_DRIVER", "Volunteer driver"), role("DRIVERS_ASSISTANT", "Driver help"), role("SITE_SUPPORT", "Site support")])).toEqual({
      reasons: ["Site support, volunteer driver and driver help shifts need a role you don't have yet."],
      fix: "role",
      moduleCode: null,
      rolesOnly: true,
    });
  });

  it("does not link to one module when several are in the way", () => {
    const food: LockItem = { kind: "WAREHOUSE", fix: "training", reason: "Complete Food Safety to book sorting shifts", moduleCode: "FOOD_SAFETY" };
    expect(summariseLocks([mh("WAREHOUSE", "sorting"), food])?.moduleCode).toBeNull();
  });
});

describe("unlockNote", () => {
  it("says when locked shifts open up", () => {
    expect(unlockNote(["training"])).toBe("These open up as soon as the training they need is current.");
    expect(unlockNote(["role"])).toBe("These open up once you have the role they need.");
    expect(unlockNote(["harvestPool", "training"])).toBe("These open up once you have the role and the training they need.");
    expect(unlockNote(["induction"])).toBe("These open up once your induction is done.");
    expect(unlockNote(["induction", "training"])).toBe("These open up once your induction is done and the training they need is current.");
    expect(unlockNote(["role", "induction"])).toBe("These open up once your induction is done and you have the role they need.");
  });
});
