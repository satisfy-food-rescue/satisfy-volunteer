import type { ShiftAction, ShiftSummary } from "@satisfy/core/api";
import type { LockItem } from "@satisfy/core/locks";

export { summariseLocks, unlockNote } from "@satisfy/core/locks";

export type Lock = Extract<ShiftAction, { kind: "BLOCKED" }>;
export type LockFix = Lock["fix"];

/** The locks on these shifts, one per shift kind and reason, for the banner
 *  and note shared with the web (`@satisfy/core/locks`). */
export function locksOf(shifts: ShiftSummary[]): LockItem[] {
  const seen = new Map<string, LockItem>();
  for (const s of shifts) {
    if (s.action.kind !== "BLOCKED") continue;
    const key = `${s.kind} ${s.action.reason}`;
    if (!seen.has(key)) seen.set(key, { kind: s.kind, fix: s.action.fix, reason: s.action.reason, moduleCode: s.action.moduleCode });
  }
  return [...seen.values()];
}

/** The short label on a locked shift's chip. */
export function lockLabel(fix: LockFix): string {
  switch (fix) {
    case "harvestPool":
      return "Join the pool";
    case "role":
      return "Role needed";
    case "induction":
      return "Induction needed";
    case "training":
      return "Training needed";
  }
}
