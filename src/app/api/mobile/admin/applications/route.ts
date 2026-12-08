import type { AdminApplications } from "@satisfy/core/api";
import { adminHandler, json } from "@/lib/mobile-auth";
import { adminApplications } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

export const GET = adminHandler(async () => {
  const [pending, waitlisted] = await Promise.all([adminApplications("PENDING"), adminApplications("WAITLISTED")]);
  return json<AdminApplications>({ pending, waitlisted });
});
