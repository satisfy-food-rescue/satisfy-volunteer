import { describe, expect, it } from "vitest";
import type { TrainingModule } from "@/generated/prisma/client";
import type { ShiftView } from "@/lib/roster";
import type { Eligibility, ModuleStatus } from "@/lib/training";
import { shiftAction } from "@/lib/mobile-api/shifts";
import { coverableGaps } from "@/lib/volunteer-data";
import { NO_INDUCTION } from "@/lib/induction";

const TODAY = "2026-10-09";
const ME = "me";

type Induction = { siteInduction?: string; siteInductionUpdatedAt?: Date; siteInductionAcceptances?: { volunteerId: string; acceptedAt: Date }[] };

function view(over: { iso?: string; status?: string; kind?: string; confirmed?: { id: string; volunteerId: string; source: string }[]; isFull?: boolean; isGap?: boolean } & Induction = {}): ShiftView {
  const shift = { status: over.status ?? "SCHEDULED", siteInduction: over.siteInduction ?? null, siteInductionUrl: null, siteInductionUpdatedAt: over.siteInductionUpdatedAt ?? null, siteInductionAcceptances: over.siteInductionAcceptances ?? [] };
  return { iso: over.iso ?? TODAY, kind: over.kind ?? "DRIVERS_ASSISTANT", shift, confirmed: over.confirmed ?? [], isFull: over.isFull ?? false, isGap: over.isGap ?? false } as unknown as ShiftView;
}

const eligible: Eligibility = { eligible: true, hasRole: true, trainee: false, induction: [], blockers: [], reason: null };
const blocked: Eligibility = {
  eligible: false,
  hasRole: true,
  trainee: false,
  induction: [],
  blockers: [{ module: { code: "MANUAL_HANDLING" } as TrainingModule, status: "OVERDUE", message: "Complete the Manual Handling refresher to book driver help shifts" }],
  reason: "Complete the Manual Handling refresher to book driver help shifts",
};
const noRole: Eligibility = { eligible: false, hasRole: false, trainee: false, induction: [], blockers: [], reason: "Driver help shifts need the driver help role." };
const mine = { id: "a1", volunteerId: ME, source: "REGULAR" };

describe("shiftAction follows the web's ShiftActions order", () => {
  it("past wins over everything", () => {
    expect(shiftAction(view({ iso: "2026-10-08", confirmed: [mine], isFull: true }), ME, blocked, TODAY)).toEqual({ kind: "PAST" });
  });

  it("a cancelled shift beats the volunteer's own booking", () => {
    expect(shiftAction(view({ status: "CANCELLED", confirmed: [mine] }), ME, eligible, TODAY)).toEqual({ kind: "CANCELLED" });
  });

  it("today is not past", () => {
    expect(shiftAction(view(), ME, eligible, TODAY)).toEqual({ kind: "BOOK", cover: false, siteInduction: false });
  });

  it("the volunteer's own assignment beats blocked and full", () => {
    expect(shiftAction(view({ confirmed: [mine], isFull: true, isGap: true }), ME, blocked, TODAY)).toEqual({ kind: "MINE", assignmentId: "a1", source: "REGULAR" });
  });

  it("someone else's assignment is not mine", () => {
    expect(shiftAction(view({ confirmed: [{ ...mine, volunteerId: "other" }] }), ME, eligible, TODAY)).toEqual({ kind: "BOOK", cover: false, siteInduction: false });
  });

  it("blocked names the reason and the first blocking module", () => {
    expect(shiftAction(view({ isFull: true }), ME, blocked, TODAY)).toEqual({ kind: "BLOCKED", reason: blocked.reason, fix: "training", moduleCode: "MANUAL_HANDLING" });
  });

  it("a missing role is fixed by asking for the role, not by training", () => {
    expect(shiftAction(view(), ME, noRole, TODAY)).toEqual({ kind: "BLOCKED", reason: noRole.reason, fix: "role", moduleCode: null });
    const induction: Eligibility = { ...blocked, induction: ["Sign the Volunteer Agreement first"], reason: "Sign the Volunteer Agreement first" };
    expect(shiftAction(view(), ME, induction, TODAY)).toEqual({ kind: "BLOCKED", reason: "Sign the Volunteer Agreement first", fix: "induction", moduleCode: null });
  });

  it("a harvest without the role is fixed by joining the harvest pool", () => {
    expect(shiftAction(view({ kind: "HARVEST" }), ME, noRole, TODAY)).toEqual({ kind: "BLOCKED", reason: noRole.reason, fix: "harvestPool", moduleCode: null });
  });

  it("full comes after eligibility", () => {
    expect(shiftAction(view({ isFull: true }), ME, eligible, TODAY)).toEqual({ kind: "FULL" });
  });

  it("a gap books as cover", () => {
    expect(shiftAction(view({ isGap: true }), ME, eligible, TODAY)).toEqual({ kind: "BOOK", cover: true, siteInduction: false });
  });

  it("asks for a harvest's site induction until it is accepted as it stands", () => {
    const harvest = { kind: "HARVEST", siteInduction: "Ladders stay on flat ground.", siteInductionUpdatedAt: new Date("2026-10-05T00:00:00Z") };
    expect(shiftAction(view(harvest), ME, eligible, TODAY)).toEqual({ kind: "BOOK", cover: false, siteInduction: true });
    const before = [{ volunteerId: ME, acceptedAt: new Date("2026-10-04T00:00:00Z") }];
    expect(shiftAction(view({ ...harvest, siteInductionAcceptances: before }), ME, eligible, TODAY)).toEqual({ kind: "BOOK", cover: false, siteInduction: true });
    const since = [{ volunteerId: ME, acceptedAt: new Date("2026-10-06T00:00:00Z") }];
    expect(shiftAction(view({ ...harvest, siteInductionAcceptances: since }), ME, eligible, TODAY)).toEqual({ kind: "BOOK", cover: false, siteInduction: false });
  });
});

describe("coverableGaps counts only gaps the volunteer could take", () => {
  const me = { id: ME, role: "VOLUNTEER" as const, roles: ["DRIVERS_ASSISTANT"] as const };
  const gap = (id: string, over: Parameters<typeof view>[0] = {}) => ({ ...view({ isGap: true, ...over }), id });
  const gaps = [
    gap("open"),
    gap("no role", { kind: "WAREHOUSE" }),
    gap("already on it", { confirmed: [{ ...mine, source: "COVER" }] }),
    gap("gone by", { iso: "2026-10-08" }),
  ];
  const ids = (list: ShiftView[]) => list.map((g) => (g as unknown as { id: string }).id);

  it("leaves out locked, own and past gaps", () => {
    expect(ids(coverableGaps(gaps, { me, statuses: [], induction: NO_INDUCTION, today: TODAY }))).toEqual(["open"]);
  });

  it("counts nothing while the training the role needs is overdue", () => {
    const overdue = { module: { code: "MANUAL_HANDLING", name: "Manual Handling", requiredRoles: ["DRIVERS_ASSISTANT"], mandatoryBeforeFirstShift: false }, status: "OVERDUE" } as unknown as ModuleStatus;
    expect(coverableGaps(gaps, { me, statuses: [overdue], induction: NO_INDUCTION, today: TODAY })).toEqual([]);
  });
});
