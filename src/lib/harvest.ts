// The volunteer Harvest page, shared by the web page and the native app: am I
// in the pool, what training harvests need, and what harvests are coming up.
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "./db";
import { ACTIVE_POOL } from "./pool";
import { HARVEST_ROLE, inHarvestPool, sortRoles } from "./domain";
import { inGrace, moduleStatuses } from "./training";
import { trainingContext, upcomingHarvests } from "./volunteer-data";

export async function loadHarvest(me: Volunteer, today: string) {
  const [training, harvests, poolCount] = await Promise.all([
    trainingContext(me, today),
    upcomingHarvests(today),
    db.volunteer.count({ where: { ...ACTIVE_POOL, roles: { has: HARVEST_ROLE } } }),
  ]);
  // Harvest training as it would stand in the pool, so someone thinking of
  // joining sees what it involves (and what they have already done).
  // Modules still in development are not required yet, so they wait on the
  // Training page's Coming soon list.
  const asPicker = { roles: sortRoles([...me.roles, HARVEST_ROLE]), joinedAt: me.joinedAt };
  const harvestTraining = moduleStatuses(asPicker, training.modules, training.records, today).filter((s) => s.required && s.module.requiredRoles.includes(HARVEST_ROLE));
  return {
    inPool: inHarvestPool(me),
    poolCount,
    harvestTraining,
    /** Every harvest training module is Complete or Due soon. */
    trained: harvestTraining.every((s) => s.status === "COMPLETE" || s.status === "DUE_SOON" || inGrace(s, HARVEST_ROLE)),
    harvests,
    statuses: training.statuses,
    induction: training.induction,
  };
}
