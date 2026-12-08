import type { SiteFormDetail } from "@satisfy/core/api";
import { adminHandler, failure, json, mutation } from "@/lib/mobile-auth";
import { siteFormDetail } from "@/lib/mobile-api/harvest-form";
import { saveSiteForm } from "@/lib/site-forms";

export const dynamic = "force-dynamic";

export const GET = adminHandler<{ id: string }>(async (admin, _request, { params }) => {
  const detail = await siteFormDetail(admin, (await params).id);
  return detail ? json<SiteFormDetail>(detail) : failure(404, "That harvest no longer exists.");
});

export const PUT = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  return mutation(await saveSiteForm(admin, (await params).id, await request.json().catch(() => null)));
});
