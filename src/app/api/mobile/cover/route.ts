import type { CoverList } from "@satisfy/core/api";
import { todayISO } from "@/lib/dates";
import { json, mobileHandler } from "@/lib/mobile-auth";
import { shiftSummary } from "@/lib/mobile-api/shifts";
import { coverGaps, shiftMoment, trainingContext } from "@/lib/volunteer-data";

export const dynamic = "force-dynamic";

export const GET = mobileHandler(async (me) => {
  const today = todayISO();
  const [gaps, training, moment] = await Promise.all([coverGaps(me.id, today), trainingContext(me, today), shiftMoment(me.id, today)]);
  const ctx = { me, statuses: training.statuses, induction: training.induction, ...moment };
  return json<CoverList>({ today, shifts: gaps.map((g) => shiftSummary(g, ctx)) });
});
