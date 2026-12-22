// A harvest's own site induction: the on-site health and safety a volunteer
// reads and accepts before signing up, and can look back over afterwards.
// It lives on the shift (words, a link to a document, images, or any mix). Changing it
// moves siteInductionUpdatedAt on, and acceptances from before then are
// asked again; the volunteer stays signed up.
import type { Shift, SiteInductionAcceptance } from "@/generated/prisma/client";
import { readInductionImages } from "./site-image-lists";

type InductionFields = Pick<Shift, "siteInduction" | "siteInductionUrl" | "siteInductionImages" | "siteInductionUpdatedAt">;

export function hasSiteInduction(shift: Pick<Shift, "siteInduction" | "siteInductionUrl" | "siteInductionImages">): boolean {
  return Boolean(shift.siteInduction?.trim() || shift.siteInductionUrl || readInductionImages(shift.siteInductionImages).length);
}

/** Accepted since it last changed. A missing date (never edited since it was
 *  added) counts any acceptance. */
export function acceptanceIsCurrent(acceptedAt: Date, shift: Pick<Shift, "siteInductionUpdatedAt">): boolean {
  return !shift.siteInductionUpdatedAt || acceptedAt.getTime() >= shift.siteInductionUpdatedAt.getTime();
}

export type SiteInductionStatus = {
  /** When they last accepted it, even if it has changed since. */
  acceptedAt: Date | null;
  /** Accepted, and nothing changed since. */
  current: boolean;
};

/** Where one volunteer stands with a shift's site induction, or null when the
 *  shift has none. */
export function siteInductionStatus(
  shift: InductionFields & { siteInductionAcceptances: Pick<SiteInductionAcceptance, "volunteerId" | "acceptedAt">[] },
  volunteerId: string,
): SiteInductionStatus | null {
  if (!hasSiteInduction(shift)) return null;
  const acceptance = shift.siteInductionAcceptances.find((a) => a.volunteerId === volunteerId);
  return { acceptedAt: acceptance?.acceptedAt ?? null, current: acceptance ? acceptanceIsCurrent(acceptance.acceptedAt, shift) : false };
}

/** The induction is there and this volunteer has not accepted it as it
 *  stands. */
export function needsSiteInduction(...args: Parameters<typeof siteInductionStatus>): boolean {
  const status = siteInductionStatus(...args);
  return status !== null && !status.current;
}

/** Said when signing up without ticking it. Older app builds cannot show the
 *  induction, so it also says how to get it. */
export const SITE_INDUCTION_REQUIRED = "Read the site induction and tick that you accept it first. If you can't see it, update the app or sign up on the website.";
