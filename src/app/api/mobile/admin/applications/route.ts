import type { AdminApplications } from "@satisfy/core/api";
import { adminHandler, json } from "@/lib/mobile-auth";
import { adminApplications } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

export const GET = adminHandler(async () => json<AdminApplications>({ pending: await adminApplications() }));
