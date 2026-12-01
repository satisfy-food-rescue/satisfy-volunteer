import type { AdminToday } from "@satisfy/core/api";
import { adminHandler, json } from "@/lib/mobile-auth";
import { adminToday } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

export const GET = adminHandler(async () => json<AdminToday>(await adminToday()));
