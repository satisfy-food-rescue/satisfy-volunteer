import type { AdminShiftDetail } from "@satisfy/core/api";
import { adminHandler, failure, json } from "@/lib/mobile-auth";
import { adminShiftDetail } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

export const GET = adminHandler<{ id: string }>(async (_admin, _request, { params }) => {
  const detail = await adminShiftDetail((await params).id);
  return detail ? json<AdminShiftDetail>(detail) : failure(404, "That shift no longer exists.");
});
