import "server-only";
import { db } from "./db";
import { todayISO } from "./dates";
import { isDemo } from "./env";
import { reportError } from "./error-reporting";
import { runMojReminders, runReminders, runShiftReminders } from "./reminders";
import { runCoverChecks } from "./cover";
import { sweepOutbox } from "./emails";
import { ensureDemoData } from "./demo/seed";
import { refreshImpact } from "./impact";
import { pruneSiteImages } from "./site-images";

// The scheduled work, run hourly by /api/cron/tick. Every job is idempotent
// (messages carry de-duplication refs), so a missed or repeated tick is
// harmless: the next one catches up.

/** Drops sessions, sign-in links and passkey challenges that can no longer
 *  be used, and site images nothing shows. */
async function cleanUp(now = new Date()) {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const [sessions, tokens, challenges, siteImages] = await Promise.all([
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.authToken.deleteMany({ where: { OR: [{ expiresAt: { lt: dayAgo } }, { usedAt: { lt: dayAgo } }] } }),
    db.passkeyChallenge.deleteMany({ where: { expiresAt: { lt: now } } }),
    pruneSiteImages(now),
  ]);
  return { sessions: sessions.count, tokens: tokens.count, challenges: challenges.count, siteImages };
}

const JOBS = {
  trainingReminders: () => runReminders(todayISO()),
  mojReminders: () => runMojReminders(todayISO()),
  shiftReminders: () => runShiftReminders(),
  coverChecks: () => runCoverChecks(),
  outbox: () => sweepOutbox(),
  cleanUp: () => cleanUp(),
  impact: () => refreshImpact(),
} as const;

export type TickResult = { ok: boolean; results: Record<string, unknown> };

// One container runs the app, so an in-process flag is enough to stop two
// overlapping ticks from racing on the same reminders.
let running = false;

export async function runTick(): Promise<TickResult> {
  if (running) return { ok: true, results: { skipped: "a tick is already running" } };
  running = true;
  try {
    if (isDemo()) {
      // The demo sends nothing. It regenerates its data each new day and
      // shows the same impact figures as production.
      const results: Record<string, unknown> = { demoReseeded: await ensureDemoData() };
      try {
        results.impact = await refreshImpact();
        return { ok: true, results };
      } catch (err) {
        console.error("[tick] impact failed", err);
        void reportError(err, { source: "job", route: "impact" });
        return { ok: false, results: { ...results, impact: { error: err instanceof Error ? err.message : String(err) } } };
      }
    }
    const results: Record<string, unknown> = {};
    let ok = true;
    for (const [name, job] of Object.entries(JOBS)) {
      try {
        results[name] = await job();
      } catch (err) {
        ok = false;
        console.error(`[tick] ${name} failed`, err);
        void reportError(err, { source: "job", route: name });
        results[name] = { error: err instanceof Error ? err.message : String(err) };
      }
    }
    return { ok, results };
  } finally {
    running = false;
  }
}
