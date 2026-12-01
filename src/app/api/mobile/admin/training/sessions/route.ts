import type { AdminSessions } from "@satisfy/core/api";
import { adminHandler, json } from "@/lib/mobile-auth";
import { adminSessions } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

export const GET = adminHandler(async () => json<AdminSessions>(await adminSessions()));
