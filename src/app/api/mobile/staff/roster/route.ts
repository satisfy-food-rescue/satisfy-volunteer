import type { StaffWeek } from "@satisfy/core/api";
import { failure, json, mobileHandler } from "@/lib/mobile-auth";
import { staffWeek } from "@/lib/mobile-api/staff";

export const dynamic = "force-dynamic";

/** The roster to read, for employees and coordinators. */
export const GET = mobileHandler(async (me, request) => {
  if (me.role === "VOLUNTEER") return failure(403, "The roster is for staff and coordinators.");
  const week = request.nextUrl.searchParams.get("week");
  if (week && !/^\d{4}-\d{2}-\d{2}$/.test(week)) return failure(400, "Pick a date as YYYY-MM-DD.");
  return json<StaffWeek>(await staffWeek(me, week ?? undefined));
});
