import type { AdminShiftDetail, ApiFailure, HarvestSaved } from "@satisfy/core/api";
import { adminHandler, failure, json } from "@/lib/mobile-auth";
import { adminShiftDetail } from "@/lib/mobile-api/admin";
import { saveHarvest } from "@/lib/mobile-api/harvest-form";

export const dynamic = "force-dynamic";

export const GET = adminHandler<{ id: string }>(async (_admin, _request, { params }) => {
  const detail = await adminShiftDetail((await params).id);
  return detail ? json<AdminShiftDetail>(detail) : failure(404, "That shift no longer exists.");
});

/** Edits a harvest still to come. Other shifts are edited on the website. */
export const PUT = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const r = await saveHarvest(admin, await request.json().catch(() => null), (await params).id);
  if (r.ok) return json<HarvestSaved>({ message: r.message ?? "Saved.", id: r.id! });
  if (r.notFound) return failure(404, r.error);
  return json<ApiFailure>({ error: r.error, ...(r.field ? { fields: { [r.field]: r.error } } : {}) }, 422);
});
