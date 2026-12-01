import type { AdminSessionDetail } from "@satisfy/core/api";
import { adminHandler, failure, json } from "@/lib/mobile-auth";
import { adminSessionDetail } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

export const GET = adminHandler<{ id: string }>(async (_admin, _request, { params }) => {
  const detail = await adminSessionDetail((await params).id);
  return detail ? json<AdminSessionDetail>(detail) : failure(404, "That session no longer exists.");
});
