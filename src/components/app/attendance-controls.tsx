"use client";

import { Check, LogIn, LogOut, RotateCcw, X } from "lucide-react";
import { markAttendance } from "@/app/app/actions";
import { ActionButton } from "./action-button";

/** What can be done next for one person on the crew; where they are now is
 *  the chip above. On the day it is signing in and out, with the times kept;
 *  afterwards it is only whether they turned up. One clear next step a row,
 *  big enough to hit standing in an orchard, and undoing a sign-in or sign-out
 *  (which clears its time) asks first. */
export function AttendanceToggles({ assignmentId, status, signedOut, onTheDay, name }: { assignmentId: string; status: string; signedOut: boolean; onTheDay: boolean; name: string }) {
  const mark = (to: "ATTENDED" | "NO_SHOW" | "CONFIRMED" | "SIGNED_OUT") => () => markAttendance({ assignmentId, status: to });
  const first = name.split(" ")[0] ?? name;

  if (status === "CONFIRMED") {
    return (
      <div className="flex gap-2" role="group" aria-label={`Attendance for ${name}`}>
        <ActionButton className="h-12 flex-1 text-base" action={mark("ATTENDED")}>
          {onTheDay ? <LogIn className="size-5" aria-hidden /> : <Check className="size-5" aria-hidden />}
          {onTheDay ? "Sign in" : "Attended"}
        </ActionButton>
        <ActionButton variant="outline" className="h-12 text-base" action={mark("NO_SHOW")}>
          <X className="size-5" aria-hidden /> No-show
        </ActionButton>
      </div>
    );
  }

  const here = status === "ATTENDED";
  const undo = here
    ? onTheDay && signedOut
      ? { to: "ATTENDED" as const, confirm: { title: `Undo ${first}'s sign-out?`, description: "Their sign-out time is cleared and they show as on site again.", confirmLabel: "Undo sign-out", cancelLabel: "Keep it" } }
      : { to: "CONFIRMED" as const, confirm: { title: onTheDay ? `Undo ${first}'s sign-in?` : `Undo ${first}'s attendance?`, description: onTheDay ? "Their sign-in time is cleared and they show as not marked." : "They show as not marked again.", confirmLabel: "Undo", cancelLabel: "Keep it" } }
    : { to: "CONFIRMED" as const, confirm: undefined };
  return (
    <div className="flex gap-2" role="group" aria-label={`Attendance for ${name}`}>
      {onTheDay && here && !signedOut && (
        <ActionButton variant="outline" className="h-12 flex-1 text-base" action={mark("SIGNED_OUT")}>
          <LogOut className="size-5" aria-hidden /> Sign out
        </ActionButton>
      )}
      <ActionButton variant="ghost" className="ml-auto h-12 text-base text-ink-soft" action={mark(undo.to)} confirm={undo.confirm}>
        <RotateCcw className="size-4.5" aria-hidden /> Undo
      </ActionButton>
    </div>
  );
}
