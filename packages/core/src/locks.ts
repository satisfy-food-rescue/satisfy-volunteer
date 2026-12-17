// What the lock banner above a list of shifts says, shared by the web and the
// native app so both name the same reasons and offer the same step. The
// server works out each shift kind's lock; this only words a set of them.
import { SHIFT_KINDS, SHIFT_KIND_LABEL, type ShiftKind } from "./domain";

/** What unblocks a locked shift: finishing the induction, current training,
 *  joining the harvest pool (both the volunteer's own to do), or a role,
 *  which only a coordinator adds. */
export type LockFix = "induction" | "training" | "harvestPool" | "role";

/** One shift kind's lock, as the server gives it. `moduleCode` is the
 *  training module to do, when that is the fix. */
export type LockItem = { kind: ShiftKind; fix: LockFix; reason: string; moduleCode: string | null };

export type LockSummary = {
  /** Each reason once, as full sentences, the volunteer's own steps first. */
  reasons: string[];
  /** The one step to offer: the first the volunteer can take themselves. */
  fix: LockFix;
  /** The module to open when `fix` is training and only one module is in
   *  the way. */
  moduleCode: string | null;
  /** Every lock is a role only a coordinator can add: nothing to do now, so
   *  the banner can be one quiet line. */
  rolesOnly: boolean;
};

/** Self-fixable steps first: the induction (training waits for it), then
 *  training, then the harvest pool, and last a role the coordinator adds. */
const ORDER: readonly LockFix[] = ["induction", "training", "harvestPool", "role"];

export const andList = (items: readonly string[]): string => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

const sentence = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);
const kindLabel = (kind: ShiftKind) => SHIFT_KIND_LABEL[kind].toLowerCase();
/** Kinds in the usual order, whatever order the shifts came in, so the
 *  sentence does not change with the week. */
const inOrder = (kinds: readonly ShiftKind[]): ShiftKind[] => [...kinds].sort((a, b) => (SHIFT_KINDS as readonly ShiftKind[]).indexOf(a) - (SHIFT_KINDS as readonly ShiftKind[]).indexOf(b));
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The banner for these locks, or null when there are none. Reasons that
 *  differ only in the shift kind are said once ("Complete the Manual
 *  Handling refresher to book sorting and driver help shifts."), and the
 *  roles missing are one sentence. */
export function summariseLocks(items: readonly LockItem[]): LockSummary | null {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => ORDER.indexOf(a.fix) - ORDER.indexOf(b.fix));
  const fix = sorted[0]!.fix;

  // Reasons that end "to book <kind> shifts" merge by what comes before.
  const groups = new Map<string, { fix: LockFix; kinds: ShiftKind[] }>();
  const roleKinds: ShiftKind[] = [];
  for (const item of sorted) {
    if (item.fix === "role") {
      if (!roleKinds.includes(item.kind)) roleKinds.push(item.kind);
      continue;
    }
    const tail = ` to book ${kindLabel(item.kind)} shifts`;
    const text = item.reason.replace(/\.$/, "");
    const key = text.endsWith(tail) ? text.slice(0, -tail.length) : text;
    const group = groups.get(key) ?? { fix: item.fix, kinds: [] };
    if (text.endsWith(tail) && !group.kinds.includes(item.kind)) group.kinds.push(item.kind);
    groups.set(key, group);
  }
  const reasons = [...groups.entries()].map(([key, g]) => sentence(g.kinds.length > 0 ? `${key} to book ${andList(inOrder(g.kinds).map(kindLabel))} shifts` : key));
  if (roleKinds.length > 0) {
    reasons.push(`${capitalise(andList(inOrder(roleKinds).map(kindLabel)))} shifts need a role you don't have yet.`);
  }

  const modules = new Set(sorted.filter((i) => i.fix === "training" && i.moduleCode).map((i) => i.moduleCode!));
  return {
    reasons,
    fix,
    moduleCode: fix === "training" && modules.size === 1 ? [...modules][0]! : null,
    rolesOnly: fix === "role",
  };
}

/** When locked shifts open up, under a list of them. Joining the harvest
 *  pool counts as having the role, as it gives the volunteer the harvest
 *  role. */
export function unlockNote(fixes: readonly LockFix[]): string {
  const role = fixes.some((f) => f === "role" || f === "harvestPool");
  const training = fixes.includes("training");
  if (fixes.includes("induction")) {
    return role && training
      ? "These open up once your induction is done and you have the role and the training they need."
      : role
        ? "These open up once your induction is done and you have the role they need."
        : training
          ? "These open up once your induction is done and the training they need is current."
          : "These open up once your induction is done.";
  }
  return role && training
    ? "These open up once you have the role and the training they need."
    : role
      ? "These open up once you have the role they need."
      : "These open up as soon as the training they need is current.";
}
