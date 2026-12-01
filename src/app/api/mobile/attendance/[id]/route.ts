import type { AttendanceDetail } from "@satisfy/core/api";
import { todayISO } from "@/lib/dates";
import { canSeeAttendance } from "@/lib/attendance";
import { attendanceDetail } from "@/lib/mobile-api/attendance";
import { failure, json, mobileHandler, mutation, readBody } from "@/lib/mobile-auth";
import { shiftById } from "@/lib/roster";
import { attendanceSchema, markAttendance } from "@/lib/volunteer-actions";

export const dynamic = "force-dynamic";

export const GET = mobileHandler<{ id: string }>(async (me, _request, { params }) => {
  const view = await shiftById((await params).id);
  if (!view || !canSeeAttendance(me, view)) return failure(404, "That harvest's attendance is not available to you.");
  return json<AttendanceDetail>(attendanceDetail(view, me, todayISO()));
});

/** The assignment must belong to this harvest. */
export const POST = mobileHandler<{ id: string }>(async (me, request, { params }) => {
  const input = await readBody(request, attendanceSchema);
  const view = await shiftById((await params).id);
  if (!view || !view.confirmed.some((a) => a.id === input.assignmentId)) return failure(404, "That person is no longer on this harvest.");
  return mutation(await markAttendance(me, input));
});
