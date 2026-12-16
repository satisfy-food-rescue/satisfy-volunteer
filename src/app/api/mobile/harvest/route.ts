import type { HarvestOverview } from "@satisfy/core/api";
import { todayISO } from "@/lib/dates";
import { loadHarvest } from "@/lib/harvest";
import { json, mobileHandler } from "@/lib/mobile-auth";
import { shiftSummary } from "@/lib/mobile-api/shifts";
import { moduleSummary } from "@/lib/mobile-api/training";
import { shiftMoment } from "@/lib/volunteer-data";

export const dynamic = "force-dynamic";

export const GET = mobileHandler(async (me) => {
  const today = todayISO();
  const [h, moment] = await Promise.all([loadHarvest(me, today), shiftMoment(me.id, today)]);
  const ctx = { me, statuses: h.statuses, induction: h.induction, ...moment };
  return json<HarvestOverview>({
    today,
    inPool: h.inPool,
    poolCount: h.poolCount,
    training: h.harvestTraining.map((s) => moduleSummary(s, { me, induction: h.induction })),
    trained: h.trained,
    harvests: h.harvests.map((v) => shiftSummary(v, ctx)),
  });
});
