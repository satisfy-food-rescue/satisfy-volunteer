"use client";

import { Check, X } from "lucide-react";
import { markAttendance } from "@/app/app/actions";
import { ToggleActionButton } from "@/components/admin/toggle-action-button";

/** Attended and No-show for one person on the crew. Pressing the one that is
 *  on clears it. Large enough to hit standing in an orchard. */
export function AttendanceToggles({ assignmentId, status, name }: { assignmentId: string; status: string; name: string }) {
  return (
    <div className="grid grid-cols-2 gap-2" role="group" aria-label={`Attendance for ${name}`}>
      <ToggleActionButton
        pressed={status === "ATTENDED"}
        className="h-11 text-base"
        action={() => markAttendance({ assignmentId, status: status === "ATTENDED" ? "CONFIRMED" : "ATTENDED" })}
      >
        <Check className="size-5" aria-hidden /> Attended
      </ToggleActionButton>
      <ToggleActionButton
        pressed={status === "NO_SHOW"}
        pressedVariant="destructive"
        className="h-11 text-base"
        action={() => markAttendance({ assignmentId, status: status === "NO_SHOW" ? "CONFIRMED" : "NO_SHOW" })}
      >
        <X className="size-5" aria-hidden /> No-show
      </ToggleActionButton>
    </div>
  );
}
