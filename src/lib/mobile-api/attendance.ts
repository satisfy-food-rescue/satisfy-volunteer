// Harvest attendance for the native app, matching src/app/app/attendance.
import type { AttendanceDetail, AttendanceShift } from "@satisfy/core/api";
import type { Volunteer } from "@/generated/prisma/client";
import { formatInstantTime } from "../dates";
import { fullName } from "../domain";
import { isFirstAider } from "../first-aid";
import type { ShiftView } from "../roster";
import { attendanceWindow, leadsShift, unmarked } from "../attendance";
import { hasSiteInduction, siteInductionStatus } from "../site-induction";

export function attendanceShift(view: ShiftView, me: Pick<Volunteer, "id">, today: string): AttendanceShift {
  return {
    id: view.shift.id,
    name: view.name,
    iso: view.iso,
    startTime: view.shift.startTime,
    endTime: view.shift.endTime,
    location: view.location,
    crewCount: view.confirmedCount,
    toMark: unmarked(view),
    leading: leadsShift(me, view),
    stage: attendanceWindow(view, today),
  };
}

export function attendanceDetail(view: ShiftView, me: Pick<Volunteer, "id">, today: string): AttendanceDetail {
  const induction = hasSiteInduction(view.shift);
  return {
    ...attendanceShift(view, me, today),
    capacity: view.shift.capacity,
    onTheDay: view.iso === today,
    leadName: view.shift.lead ? fullName(view.shift.lead) : null,
    crew: view.confirmed.map((a) => ({
      assignmentId: a.id,
      firstName: a.volunteer.firstName,
      lastName: a.volunteer.lastName,
      phone: a.volunteer.phone,
      status: a.status === "ATTENDED" || a.status === "NO_SHOW" ? a.status : "CONFIRMED",
      signedInTime: a.signedInAt ? formatInstantTime(a.signedInAt) : null,
      signedOutTime: a.signedOutAt ? formatInstantTime(a.signedOutAt) : null,
      siteInductionAccepted: induction ? Boolean(siteInductionStatus(view.shift, a.volunteerId)?.current) : null,
      isMe: a.volunteerId === me.id,
      firstAider: isFirstAider(a.volunteer, today),
    })),
  };
}
