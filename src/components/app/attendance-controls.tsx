"use client";

import { Check, LogIn, LogOut, X } from "lucide-react";
import { markAttendance } from "@/app/app/actions";
import { ToggleActionButton } from "@/components/admin/toggle-action-button";

/** Attendance for one person on the crew. On the day it is signing in and
 *  out, with the time kept; afterwards it is only whether they turned up.
 *  Pressing the one that is on clears it. Large enough to hit standing in an
 *  orchard. */
export function AttendanceToggles({ assignmentId, status, signedOut, onTheDay, name }: { assignmentId: string; status: string; signedOut: boolean; onTheDay: boolean; name: string }) {
  const here = status === "ATTENDED";
  return (
    <div className="grid grid-cols-2 gap-2" role="group" aria-label={`Attendance for ${name}`}>
      <ToggleActionButton
        pressed={here}
        className="h-11 text-base"
        action={() => markAttendance({ assignmentId, status: here ? "CONFIRMED" : "ATTENDED" })}
      >
        {onTheDay ? <LogIn className="size-5" aria-hidden /> : <Check className="size-5" aria-hidden />}
        {onTheDay ? (here ? "Signed in" : "Sign in") : "Attended"}
      </ToggleActionButton>
      <ToggleActionButton
        pressed={status === "NO_SHOW"}
        pressedVariant="destructive"
        className="h-11 text-base"
        action={() => markAttendance({ assignmentId, status: status === "NO_SHOW" ? "CONFIRMED" : "NO_SHOW" })}
      >
        <X className="size-5" aria-hidden /> No-show
      </ToggleActionButton>
      {onTheDay && here && (
        <ToggleActionButton
          pressed={signedOut}
          className="col-span-2 h-11 text-base"
          action={() => markAttendance({ assignmentId, status: signedOut ? "ATTENDED" : "SIGNED_OUT" })}
        >
          <LogOut className="size-5" aria-hidden /> {signedOut ? "Signed out" : "Sign out"}
        </ToggleActionButton>
      )}
    </div>
  );
}
