import "server-only";
// Planning a harvest and filling in its site form from the app: the same
// rules as the website's shift form (saveShift) and site form page.
import type { SiteFormDetail } from "@satisfy/core/api";
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "../db";
import { absoluteUrl } from "../env";
import { saveShift, type ShiftFormResult } from "../admin-actions";
import { shiftById } from "../roster";
import { copiedSiteForm, earlierSiteForms, inductionDiffers, siteFormFor } from "../site-forms";

type Admin = Pick<Volunteer, "id" | "firstName" | "lastName">;

/** Creates a harvest (`id` null) or edits one. Only harvest types: other
 *  one-off shifts are added on the website. */
export async function saveHarvest(admin: Admin, body: unknown, id: string | null): Promise<ShiftFormResult> {
  if (!body || typeof body !== "object") return { ok: false, error: "Please check the harvest details." };
  const input: Record<string, unknown> = { ...(body as Record<string, unknown>), id: id ?? undefined };
  const templateId = typeof input.templateId === "string" ? input.templateId : "";
  const template = await db.shiftTemplate.findUnique({ where: { id: templateId }, select: { kind: true } });
  if (template && template.kind !== "HARVEST") return { ok: false, error: "Only harvests can be planned from the app. Add other shifts on the website." };
  if (id) {
    const before = await db.shift.findUnique({ where: { id }, select: { template: { select: { kind: true } } } });
    if (!before) return { ok: false, error: "That harvest no longer exists.", notFound: true };
    if (before.template.kind !== "HARVEST") return { ok: false, error: "Only harvests can be edited from the app. Edit this shift on the website." };
  }
  return saveShift(admin, input);
}

/** The harvest's site form for the app, or an earlier one copied in to
 *  start from (`fromShiftId`, nothing saved). */
export async function siteFormDetail(admin: Admin, shiftId: string, fromShiftId?: string): Promise<SiteFormDetail | null> {
  const view = await shiftById(shiftId, { drafts: true });
  if (!view || view.kind !== "HARVEST") return null;
  const form = fromShiftId ? await copiedSiteForm(fromShiftId, admin) : await siteFormFor(shiftId, admin);
  if (!form) return null;
  return {
    shiftId,
    shiftName: view.name,
    iso: view.iso,
    ...form,
    earlier: await earlierSiteForms(shiftId, form.siteName),
    inductionDiffers: inductionDiffers(form, view.shift.siteInduction),
    webUrl: absoluteUrl(`/admin/roster/${shiftId}/site-form`),
  };
}
