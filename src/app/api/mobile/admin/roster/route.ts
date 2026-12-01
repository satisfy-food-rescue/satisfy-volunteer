import type { AdminWeek } from "@satisfy/core/api";
import { adminHandler, json } from "@/lib/mobile-auth";
import { adminWeek, rosterDay } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

/** ?week= any day in the week; defaults to this week. */
export const GET = adminHandler(async (_admin, request) => json<AdminWeek>(await adminWeek(rosterDay(request.nextUrl.searchParams.get("week")))));
