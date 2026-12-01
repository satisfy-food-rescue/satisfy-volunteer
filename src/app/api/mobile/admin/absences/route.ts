import type { AdminAbsences } from "@satisfy/core/api";
import { adminHandler, json } from "@/lib/mobile-auth";
import { adminAbsences } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

export const GET = adminHandler(async () => json<AdminAbsences>(await adminAbsences()));
