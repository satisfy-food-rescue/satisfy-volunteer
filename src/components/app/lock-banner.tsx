import Link from "next/link";
import { Lock } from "lucide-react";
import { summariseLocks, type LockFix } from "@satisfy/core/locks";
import type { ShiftKind } from "@satisfy/core/domain";
import { lockFix, type Eligibility } from "@/lib/training";

const ACTION: Record<LockFix, { href: string; label: string }> = {
  induction: { href: "/app/induction", label: "Finish my induction" },
  training: { href: "/app/training", label: "Go to my training" },
  harvestPool: { href: "/app/harvest", label: "Join the harvest pool" },
  role: { href: "/app/profile", label: "Ask to change my roles" },
};

/** Why some shifts are locked, said once above a list rather than on every
 *  card. Grey, not orange: orange is for shifts that need cover. One action,
 *  the first step the volunteer can take themselves (the wording and order
 *  are shared with the native app). When the only locks are roles a
 *  coordinator adds, there is nothing to do now, so it is one quiet line. */
export function LockBanner({ title, locks }: { title: string; locks: { kind: ShiftKind; elig: Eligibility }[] }) {
  const summary = summariseLocks(
    locks
      .filter((l) => !l.elig.eligible)
      .map(({ kind, elig }) => ({ kind, fix: lockFix(elig, kind), reason: elig.reason ?? "", moduleCode: elig.blockers[0]?.module.code ?? null })),
  );
  if (!summary) return null;
  const base = ACTION[summary.fix];
  const action = summary.moduleCode ? { ...base, href: `/app/training/${summary.moduleCode}` } : base;
  const link = (
    <Link href={action.href} className="inline-flex min-h-11 shrink-0 items-center font-semibold text-teal hover:underline">
      {action.label}
    </Link>
  );

  if (summary.rolesOnly) {
    return (
      <div className="flex items-start gap-3 rounded-2xl bg-status-neutral-bg px-4 py-1.5 text-sm leading-snug text-status-neutral">
        <Lock className="mt-3.5 size-4 shrink-0" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4">
          <p className="py-3">{summary.reasons.join(" ")}</p>
          {link}
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3 rounded-2xl bg-status-neutral-bg p-4 text-status-neutral">
      <Lock className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 text-sm leading-snug @3xl/app:flex @3xl/app:items-center @3xl/app:justify-between @3xl/app:gap-6">
        <div>
          <p className="font-bold text-ink">{title}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {summary.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
        <div className="mt-2 @3xl/app:mt-0">{link}</div>
      </div>
    </div>
  );
}
