import { z } from "zod";
import type { AnnouncementOptions } from "@satisfy/core/api";
import { adminHandler, json, mutation, readBody } from "@/lib/mobile-auth";
import { announcementOptions } from "@/lib/mobile-api/admin";
import { announce } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

export const GET = adminHandler(async () => json<AnnouncementOptions>(await announcementOptions()));

export const POST = adminHandler(async (admin, request) => mutation(await announce(admin, await readBody(request, z.unknown()))));
