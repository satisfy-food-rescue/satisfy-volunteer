// What coordinators do with a harvest's lead and site induction, and the
// messages they send. The rules for volunteers are in attendance.ts and
// site-induction.ts.
import { type SiteInductionImage } from "@satisfy/core/site-form";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { HARVEST_ROLE } from "./domain";
import { queueEmailAndPush } from "./emails";
import { dateToISO, formatDay, todayISO } from "./dates";
import type { ShiftView } from "./roster";
import { readInductionImages } from "./site-image-lists";
import { siteInductionStatus } from "./site-induction";
import * as T from "./email-templates";

/** Who can lead a harvest: the harvest pool, and coordinators. */
export const LEAD_CANDIDATES = {
  status: "ACTIVE",
  OR: [{ role: "ADMIN" }, { roles: { has: HARVEST_ROLE } }],
} satisfies Prisma.VolunteerWhereInput;

function harvestParams(view: ShiftView, firstName: string) {
  return { firstName, shiftName: view.name, dateISO: view.iso, start: view.shift.startTime, end: view.shift.endTime, location: view.location, shiftId: view.shift.id };
}

/** Tells the lead they are leading it, once per harvest and lead (taken off
 *  and put back on is not told twice). Only once
 *  the harvest is published and still to come; a draft's lead is told when
 *  it is published. */
export async function tellLead(view: ShiftView): Promise<boolean> {
  const lead = view.shift.lead;
  if (!lead || view.shift.status !== "SCHEDULED" || view.iso < todayISO()) return false;
  const ref = `harvest-lead:${view.shift.id}:${lead.id}`;
  if (await db.email.findFirst({ where: { ref }, select: { id: true } })) return false;
  const p = harvestParams(view, lead.firstName);
  await queueEmailAndPush(lead, T.harvestLead(p), T.harvestLeadPush(p), ref);
  return true;
}

/** After the site induction changed: asks everyone signed up to read it
 *  again. Returns how many were told. */
export async function tellSiteInductionChanged(view: ShiftView): Promise<number> {
  if (view.shift.status !== "SCHEDULED" || view.iso < todayISO() || !view.shift.siteInductionUpdatedAt) return 0;
  const stamp = view.shift.siteInductionUpdatedAt.getTime();
  let told = 0;
  for (const a of view.confirmed) {
    if (a.status !== "CONFIRMED" || siteInductionStatus(view.shift, a.volunteerId)?.current) continue;
    const ref = `site-induction:${view.shift.id}:${a.volunteerId}:${stamp}`;
    if (await db.email.findFirst({ where: { ref }, select: { id: true } })) continue;
    const p = harvestParams(view, a.volunteer.firstName);
    await queueEmailAndPush(a.volunteer, T.siteInductionUpdated(p), T.siteInductionUpdatedPush(p), ref);
    told++;
  }
  return told;
}

export async function leadCandidates() {
  return db.volunteer.findMany({ where: LEAD_CANDIDATES, select: { id: true, firstName: true, lastName: true, role: true }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] });
}

export type InductionSource = { id: string; label: string; siteInduction: string; siteInductionUrl: string; siteInductionImages: SiteInductionImage[] };

/** Earlier harvests' site inductions, newest first, so a coordinator can
 *  start from the last one at the same orchard. One per wording. */
export async function inductionSources(exceptShiftId?: string): Promise<InductionSource[]> {
  const shifts = await db.shift.findMany({
    where: { template: { kind: "HARVEST" }, status: { not: "CANCELLED" }, OR: [{ siteInduction: { not: null } }, { siteInductionUrl: { not: null } }, { NOT: { siteInductionImages: { equals: [] } } }], ...(exceptShiftId ? { id: { not: exceptShiftId } } : {}) },
    select: { id: true, date: true, title: true, location: true, siteInduction: true, siteInductionUrl: true, siteInductionImages: true, template: { select: { name: true } } },
    orderBy: { date: "desc" },
    take: 40,
  });
  const seen = new Set<string>();
  const sources: InductionSource[] = [];
  for (const s of shifts) {
    const images = readInductionImages(s.siteInductionImages);
    const key = [s.siteInduction ?? "", s.siteInductionUrl ?? "", ...images.map((i) => i.id)].join("\u0000");
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({ id: s.id, label: `${s.title || s.template.name}${s.location ? `, ${s.location}` : ""} (${formatDay(dateToISO(s.date))})`, siteInduction: s.siteInduction ?? "", siteInductionUrl: s.siteInductionUrl ?? "", siteInductionImages: images });
    if (sources.length === 12) break;
  }
  return sources;
}
