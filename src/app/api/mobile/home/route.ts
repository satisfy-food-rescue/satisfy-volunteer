import type { Home } from "@satisfy/core/api";
import { IMPACT } from "@/lib/brand";
import { todayISO } from "@/lib/dates";
import { loadHome } from "@/lib/home";
import { json, mobileHandler } from "@/lib/mobile-auth";
import { shiftSummary } from "@/lib/mobile-api/shifts";
import { bookedSession } from "@/lib/sessions";
import { unmarked } from "@/lib/attendance";

export const dynamic = "force-dynamic";

export const GET = mobileHandler(async (me) => {
  const today = todayISO();
  const { next, training, coverable, harvest, alert, empty, sessions, leading } = await loadHome(me, today);
  const ctx = { me, statuses: training.statuses, induction: training.induction, today };
  return json<Home>({
    today,
    next: next ? shiftSummary(next, ctx) : null,
    empty,
    alert,
    cover: { count: coverable.length, next: coverable[0] ? { iso: coverable[0].iso, name: coverable[0].name } : null },
    harvest: harvest ? { id: harvest.shift.id, title: harvest.name, iso: harvest.iso, going: harvest.confirmed.some((a) => a.volunteerId === me.id) } : null,
    sessions: sessions.map(bookedSession),
    leading: leading ? { id: leading.shift.id, name: leading.name, iso: leading.iso, crewCount: leading.confirmedCount, toMark: unmarked(leading) } : null,
    impact: { kgRescued: IMPACT.kgRescued, meals: IMPACT.meals, co2Tonnes: IMPACT.co2Tonnes, co2Period: IMPACT.co2Period, yearsRunning: IMPACT.yearsRunning },
  });
});
