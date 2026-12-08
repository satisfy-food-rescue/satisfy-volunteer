import type { AdminHarvests, ApiFailure, HarvestSaved } from "@satisfy/core/api";
import { adminHandler, failure, json } from "@/lib/mobile-auth";
import { adminHarvests } from "@/lib/mobile-api/admin";
import { saveHarvest } from "@/lib/mobile-api/harvest-form";

export const dynamic = "force-dynamic";

export const GET = adminHandler(async () => json<AdminHarvests>(await adminHarvests()));

/** Plans a harvest from the app, as a draft or published. */
export const POST = adminHandler(async (admin, request) => {
  const r = await saveHarvest(admin, await request.json().catch(() => null), null);
  if (r.ok) return json<HarvestSaved>({ message: r.message ?? "Saved.", id: r.id! });
  if (r.notFound) return failure(404, r.error);
  return json<ApiFailure>({ error: r.error, ...(r.field ? { fields: { [r.field]: r.error } } : {}) }, 422);
});
