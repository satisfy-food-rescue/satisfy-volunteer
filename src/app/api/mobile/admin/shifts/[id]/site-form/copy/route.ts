import { z } from "zod";
import type { SiteFormDetail } from "@satisfy/core/api";
import { adminHandler, failure, json, readBody } from "@/lib/mobile-auth";
import { siteFormDetail } from "@/lib/mobile-api/harvest-form";

export const dynamic = "force-dynamic";

const schema = z.object({ fromShiftId: z.string().min(1) });

/** An earlier form to start from, returned to edit; nothing is saved. */
export const POST = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { fromShiftId } = await readBody(request, schema);
  const detail = await siteFormDetail(admin, (await params).id, fromShiftId);
  return detail ? json<SiteFormDetail>(detail) : failure(404, "That form no longer exists.");
});
