import type { AdminVolunteerDetail } from "@satisfy/core/api";
import { adminHandler, failure, json } from "@/lib/mobile-auth";
import { adminVolunteerDetail } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

export const GET = adminHandler<{ id: string }>(async (_admin, _request, { params }) => {
  const detail = await adminVolunteerDetail((await params).id);
  return detail ? json<AdminVolunteerDetail>(detail) : failure(404, "That volunteer is not here any more.");
});
