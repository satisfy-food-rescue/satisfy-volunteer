import type { AttendanceList } from "@satisfy/core/api";
import { todayISO } from "@/lib/dates";
import { attendanceShifts, offersAttendance } from "@/lib/attendance";
import { attendanceShift } from "@/lib/mobile-api/attendance";
import { failure, json, mobileHandler } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export const GET = mobileHandler(async (me) => {
  const today = todayISO();
  if (!(await offersAttendance(me, today))) return failure(404, "You are not leading a harvest right now.");
  const shifts = await attendanceShifts(me, today);
  return json<AttendanceList>({ today, shifts: shifts.map((v) => attendanceShift(v, me, today)) });
});
