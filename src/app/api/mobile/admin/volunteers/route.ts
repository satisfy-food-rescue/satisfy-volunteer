import type { AdminVolunteerList } from "@satisfy/core/api";
import { adminHandler, json } from "@/lib/mobile-auth";
import { adminVolunteerList } from "@/lib/mobile-api/admin";

export const dynamic = "force-dynamic";

export const GET = adminHandler(async () => json<AdminVolunteerList>({ volunteers: await adminVolunteerList() }));
