import { describe, expect, it } from "vitest";
import type { TrainingModule } from "@/generated/prisma/client";
import type { ShiftView } from "@/lib/roster";
import type { Eligibility, ModuleStatus } from "@/lib/training";
import { shiftAction } from "@/lib/mobile-api/shifts";
import { coverableGaps } from "@/lib/volunteer-data";
import { stillToCome } from "@/lib/home";
import { NO_INDUCTION } from "@/lib/induction";

const TODAY = "2026-10-09";
const ME = "me";
/** Early on TODAY, with no other shift booked. */
const AT = { today: TODAY, clock: "06:00", myDays: new Map() };

type Induction = { siteInduction?: string; siteInductionUpdatedAt?: Date; siteInductionAcceptances?: { volunteerId: string; acceptedAt: Date }[] };

type Crew = { id: string; volunteerId: string; source: string; status?: string; signedInAt?: Date | null; signedOutAt?: Date | null };

function view(over: { iso?: string; end?: string; status?: string; kind?: string; leadId?: string; confirmed?: Crew[]; isFull?: boolean; isGap?: boolean } & Induction = {}): ShiftView {
  const shift = { id: "s1", status: over.status ?? "SCHEDULED", endTime: over.end ?? "12:00", leadId: over.leadId ?? null, siteInduction: over.siteInduction ?? null, siteInductionUrl: null, siteInductionUpdatedAt: over.siteInductionUpdatedAt ?? null, siteInductionAcceptances: over.siteInductionAcceptances ?? [] };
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
const mine: Crew = { id: "a1", volunteerId: ME, source: "REGULAR", status: "CONFIRMED", signedInAt: null, signedOutAt: null };

describe("shiftAction follows the web's ShiftActions order", () => {
  it("past wins over everything", () => {
    expect(shiftAction(view({ iso: "2026-10-08", confirmed: [mine], isFull: true }), ME, blocked, AT)).toEqual({ kind: "PAST" });
  });

  it("a cancelled shift beats the volunteer's own booking", () => {
    expect(shiftAction(view({ status: "CANCELLED", confirmed: [mine] }), ME, eligible, AT)).toEqual({ kind: "CANCELLED" });
  });

  it("today is not past until the shift has ended", () => {
    expect(shiftAction(view(), ME, eligible, AT)).toEqual({ kind: "BOOK", cover: false, siteInduction: false });
    expect(shiftAction(view({ end: "12:00" }), ME, eligible, { ...AT, clock: "11:59" })).toMatchObject({ kind: "BOOK" });
    expect(shiftAction(view({ end: "12:00" }), ME, eligible, { ...AT, clock: "12:00" })).toEqual({ kind: "PAST" });
    expect(shiftAction(view({ iso: "2026-10-10", end: "09:00" }), ME, eligible, { ...AT, clock: "23:00" })).toMatchObject({ kind: "BOOK" });
  });

  it("says where the volunteer is with their place on the day", () => {
    const booked = { ...mine, source: "BOOKED" };
    expect(shiftAction(view({ confirmed: [booked] }), ME, eligible, AT)).toMatchObject({ kind: "MINE", place: "BOOKED", leading: false });
    expect(shiftAction(view({ confirmed: [{ ...booked, status: "ATTENDED", signedInAt: new Date() }] }), ME, eligible, AT)).toMatchObject({ place: "SIGNED_IN" });
    expect(shiftAction(view({ confirmed: [{ ...booked, status: "ATTENDED", signedInAt: new Date(), signedOutAt: new Date() }] }), ME, eligible, AT)).toMatchObject({ place: "SIGNED_OUT" });
    // A coordinator's tick sets no sign-in time: they came, but are not "signed in".
    expect(shiftAction(view({ confirmed: [{ ...booked, status: "ATTENDED" }] }), ME, eligible, AT)).toMatchObject({ place: "ATTENDED" });
    expect(shiftAction(view({ confirmed: [{ ...booked, status: "NO_SHOW" }] }), ME, eligible, AT)).toMatchObject({ place: "NO_SHOW" });
    expect(shiftAction(view({ kind: "HARVEST", leadId: ME, confirmed: [booked] }), ME, eligible, AT)).toMatchObject({ place: "BOOKED", leading: true });
  });

  it("names the shift they are already on that day", () => {
    const myDays = new Map([[TODAY, { id: "s2", name: "Warehouse" }]]);
    expect(shiftAction(view(), ME, eligible, { ...AT, myDays })).toEqual({ kind: "BOOK", cover: false, siteInduction: false, sameDay: { id: "s2", name: "Warehouse" } });
    expect(shiftAction(view({ iso: "2026-10-10" }), ME, eligible, { ...AT, myDays })).toEqual({ kind: "BOOK", cover: false, siteInduction: false });
  });

  it("the volunteer's own assignment beats blocked and full", () => {
    expect(shiftAction(view({ confirmed: [mine], isFull: true, isGap: true }), ME, blocked, AT)).toEqual({ kind: "MINE", assignmentId: "a1", source: "REGULAR", place: "BOOKED", leading: false });
  });

  it("someone else's assignment is not mine", () => {
    expect(shiftAction(view({ confirmed: [{ ...mine, volunteerId: "other" }] }), ME, eligible, AT)).toEqual({ kind: "BOOK", cover: false, siteInduction: false });
  });

  it("blocked names the reason and the first blocking module", () => {
    expect(shiftAction(view({ isFull: true }), ME, blocked, AT)).toEqual({ kind: "BLOCKED", reason: blocked.reason, fix: "training", moduleCode: "MANUAL_HANDLING" });
  });

  it("a missing role is fixed by asking for the role, not by training", () => {
    expect(shiftAction(view(), ME, noRole, AT)).toEqual({ kind: "BLOCKED", reason: noRole.reason, fix: "role", moduleCode: null });
    const induction: Eligibility = { ...blocked, induction: ["Sign the Volunteer Agreement first"], reason: "Sign the Volunteer Agreement first" };
    expect(shiftAction(view(), ME, induction, AT)).toEqual({ kind: "BLOCKED", reason: "Sign the Volunteer Agreement first", fix: "induction", moduleCode: null });
  });

  it("a harvest without the role is fixed by joining the harvest pool", () => {
    expect(shiftAction(view({ kind: "HARVEST" }), ME, noRole, AT)).toEqual({ kind: "BLOCKED", reason: noRole.reason, fix: "harvestPool", moduleCode: null });
  });

  it("full comes after eligibility", () => {
    expect(shiftAction(view({ isFull: true }), ME, eligible, AT)).toEqual({ kind: "FULL" });
  });

  it("a gap books as cover", () => {
    expect(shiftAction(view({ isGap: true }), ME, eligible, AT)).toEqual({ kind: "BOOK", cover: true, siteInduction: false });
  });

  it("asks for a harvest's site induction until it is accepted as it stands", () => {
    const harvest = { kind: "HARVEST", siteInduction: "Ladders stay on flat ground.", siteInductionUpdatedAt: new Date("2026-10-05T00:00:00Z") };
    expect(shiftAction(view(harvest), ME, eligible, AT)).toEqual({ kind: "BOOK", cover: false, siteInduction: true });
    const before = [{ volunteerId: ME, acceptedAt: new Date("2026-10-04T00:00:00Z") }];
    expect(shiftAction(view({ ...harvest, siteInductionAcceptances: before }), ME, eligible, AT)).toEqual({ kind: "BOOK", cover: false, siteInduction: true });
    const since = [{ volunteerId: ME, acceptedAt: new Date("2026-10-06T00:00:00Z") }];
    expect(shiftAction(view({ ...harvest, siteInductionAcceptances: since }), ME, eligible, AT)).toEqual({ kind: "BOOK", cover: false, siteInduction: false });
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
    expect(ids(coverableGaps(gaps, { me, statuses: [], induction: NO_INDUCTION, ...AT }))).toEqual(["open"]);
  });

  it("leaves out a gap on a day they are already on another shift", () => {
    const myDays = new Map([[TODAY, { id: "s2", name: "Warehouse" }]]);
    expect(coverableGaps(gaps, { me, statuses: [], induction: NO_INDUCTION, ...AT, myDays })).toEqual([]);
  });

  it("counts nothing while the training the role needs is overdue", () => {
    const overdue = { module: { code: "MANUAL_HANDLING", name: "Manual Handling", requiredRoles: ["DRIVERS_ASSISTANT"], mandatoryBeforeFirstShift: false }, status: "OVERDUE" } as unknown as ModuleStatus;
    expect(coverableGaps(gaps, { me, statuses: [overdue], induction: NO_INDUCTION, ...AT })).toEqual([]);
  });
});

describe("stillToCome keeps Home's next shift honest", () => {
  const at = { today: TODAY, clock: "13:00" };
  const ended = (crew: Partial<Crew>) => view({ end: "12:00", confirmed: [{ ...mine, ...crew }] });

  it("drops a shift that ended today, and keeps one still to come", () => {
    expect(stillToCome([ended({})], ME, at)).toEqual([]);
    expect(stillToCome([view({ end: "14:00", confirmed: [mine] })], ME, at)).toHaveLength(1);
  });

  it("keeps an ended shift only while they are signed in to it", () => {
    expect(stillToCome([ended({ status: "ATTENDED", signedInAt: new Date() })], ME, at)).toHaveLength(1);
    expect(stillToCome([ended({ status: "ATTENDED", signedInAt: new Date(), signedOutAt: new Date() })], ME, at)).toEqual([]);
    // Marked attended by a coordinator: no sign-in time, so it is done.
    expect(stillToCome([ended({ status: "ATTENDED", signedInAt: null })], ME, at)).toEqual([]);
  });
});
