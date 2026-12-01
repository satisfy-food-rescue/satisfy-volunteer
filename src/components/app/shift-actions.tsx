"use client";

import { useState } from "react";
import Link from "next/link";
import { Ban, CalendarOff, CheckCircle2, HandHelping, Lock } from "lucide-react";
import { bookShift, cancelBooking } from "@/app/app/actions";
import { ActionButton } from "./action-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { LockFix } from "@/lib/training";

export type ShiftActionState = {
  shiftId: string;
  mine: { id: string; source: string } | null;
  isPast: boolean;
  isCancelled: boolean;
  isFull: boolean;
  isGap: boolean;
  eligible: boolean;
  reason: string | null;
  blockerModuleCode: string | null;
  /** What unblocks it, when it is locked. */
  fix: LockFix | null;
  /** A harvest: the missing role is the harvest pool, which they join themselves. */
  harvest: boolean;
  /** The harvest has a site induction they have not accepted as it stands:
   *  signing up asks them to tick that they have read it. */
  siteInductionNeeded?: boolean;
};

export function ShiftActions({ state, compact = false }: { state: ShiftActionState; compact?: boolean }) {
  if (state.isPast) return null;
  if (state.isCancelled) {
    return (
      <p className="inline-flex items-center gap-2 font-semibold text-status-neutral">
        <Ban className="size-5" aria-hidden /> This shift has been cancelled.
      </p>
    );
  }
  if (state.mine) {
    return (
      <div className="flex flex-col gap-3">
        <p className="inline-flex items-center gap-2 font-semibold text-green-text">
          <CheckCircle2 className="size-5" aria-hidden />
          {state.mine.source === "REGULAR" ? "This is your regular slot" : state.mine.source === "COVER" ? "You're covering this shift" : "You're booked on"}
        </p>
        {!compact &&
          (state.mine.source === "REGULAR" ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">Going to be away? Your place goes to someone who can cover.</p>
              <Button variant="outline" size="lg" className="h-12 text-base" render={<Link href="/app/slot" />}>
                <CalendarOff className="size-5" aria-hidden /> Mark me away
              </Button>
            </div>
          ) : (
            <ActionButton variant="outline" className="h-12 text-base" action={() => cancelBooking(state.mine!.id)} confirm={{ title: "Cancel this booking?", description: "Your place opens up for someone else. You can book it again while there is room.", confirmLabel: "Cancel booking", cancelLabel: "Keep booking" }}>
              Cancel my booking
            </ActionButton>
          ))}
      </div>
    );
  }
  if (!state.eligible) {
    return (
      // Grey like every lock: orange is for shifts that need cover.
      <div className="rounded-xl bg-status-neutral-bg p-4 text-status-neutral">
        <p className="flex items-start gap-2 font-semibold text-ink">
          <Lock className="mt-0.5 size-5 shrink-0 text-status-neutral" aria-hidden />
          <span>{state.reason}</span>
        </p>
        <Button
          variant="outline"
          size="lg"
          className="mt-3 h-12 w-full bg-card text-base"
          render={<Link href={state.fix === "harvestPool" ? "/app/harvest" : state.fix === "role" ? "/app/profile" : state.fix === "induction" ? "/app/induction" : state.blockerModuleCode ? `/app/training/${state.blockerModuleCode}` : "/app/training"} />}
        >
          {state.fix === "harvestPool" ? "Join the harvest pool" : state.fix === "role" ? "Ask to change my roles" : state.fix === "induction" ? "Finish my induction" : "Go to training"}
        </Button>
      </div>
    );
  }
  if (state.isFull) {
    return <p className="font-semibold text-muted-foreground">This shift is full.</p>;
  }
  if (state.siteInductionNeeded) return <SignUpWithInduction shiftId={state.shiftId} />;
  return (
    <ActionButton
      className={state.isGap ? "h-12 w-full bg-orange text-base text-ink hover:bg-orange-hover" : "h-12 w-full text-base"}
      action={() => bookShift(state.shiftId)}
    >
      {state.isGap && <HandHelping className="size-5" aria-hidden />}
      {state.isGap ? "I can cover this" : state.harvest ? "Sign me up" : "Book this shift"}
    </ActionButton>
  );
}

/** Signing up for a harvest with a site induction: they tick that they have
 *  read it (it is on the page) before the button works. */
function SignUpWithInduction({ shiftId }: { shiftId: string }) {
  const [accepted, setAccepted] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-3 has-focus-visible:ring-2 has-focus-visible:ring-ring">
        <Checkbox className="mt-0.5 size-5" checked={accepted} onCheckedChange={setAccepted} />
        <span className="text-ink">
          I have read the <a href="#site-induction" className="font-semibold text-teal underline-offset-2 hover:underline">site induction</a> and accept it.
        </span>
      </label>
      <ActionButton className="h-12 w-full text-base" disabled={!accepted} action={() => bookShift(shiftId, { acceptSiteInduction: true })}>
        Sign me up
      </ActionButton>
    </div>
  );
}
