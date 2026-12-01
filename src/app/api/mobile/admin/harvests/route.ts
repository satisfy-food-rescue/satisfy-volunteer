import type { AdminHarvests } from "@satisfy/core/api";
import { adminHandler, json } from "@/lib/mobile-auth";
import { adminHarvests } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

export const GET = adminHandler(async () => json<AdminHarvests>(await adminHarvests()));
