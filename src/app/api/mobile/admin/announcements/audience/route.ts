import { z } from "zod";
import type { AudiencePreview } from "@satisfy/core/api";
import { adminHandler, failure, json, readBody } from "@/lib/mobile-auth";
import { previewAudience } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

export const POST = adminHandler(async (admin, request) => {
  const r = await previewAudience(admin, await readBody(request, z.unknown()));
  if (!r.ok) return failure(422, r.error);
  return json<AudiencePreview>({ label: r.label, count: r.count, names: r.names });
});
