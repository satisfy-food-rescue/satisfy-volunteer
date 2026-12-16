"use client";

import { useState } from "react";
import Link from "next/link";
import { Ban, CalendarOff, CalendarX2, CheckCircle2, Flag, HandHelping, Lock, LogOut, UserX } from "lucide-react";
import type { MyPlace, ShiftAction } from "@satisfy/core/api";
import { bookShift, cancelBooking } from "@/app/app/actions";
import { ActionButton } from "./action-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { LockFix } from "@/lib/training";
import { useBecameTrue } from "@/hooks/use-became-true";
import { cn } from "@/lib/utils";

const FIX: Record<LockFix, { label: string; href: (moduleCode: string | null) => string }> = {
  induction: { label: "Finish my induction", href: () => "/app/induction" },
  training: { label: "Go to my training", href: (code) => (code ? `/app/training/${code}` : "/app/training") },
  harvestPool: { label: "Join the harvest pool", href: () => "/app/harvest" },
  role: { label: "Ask to change my roles", href: () => "/app/profile" },
};

/** Once the day is under way: signed in or out by the lead, or marked as
 *  not there. Nothing to cancel by then. */
const ON_THE_DAY: Record<Exclude<MyPlace, "BOOKED">, { icon: typeof CheckCircle2; text: string; tone: string }> = {
  SIGNED_IN: { icon: CheckCircle2, text: "You're signed in", tone: "text-green-text" },
  SIGNED_OUT: { icon: LogOut, text: "You've signed out. Thanks for coming.", tone: "text-green-text" },
  ATTENDED: { icon: CheckCircle2, text: "You've been marked as attended. Thanks for coming.", tone: "text-green-text" },
  NO_SHOW: { icon: UserX, text: "You've been marked as not there. If that's wrong, let your lead know.", tone: "text-status-neutral" },
};

/** What the volunteer can do with a shift, from the server's ShiftAction:
 *  the same decision the native app reads. */
export function ShiftActions({ shiftId, action, harvest = false, compact = false }: { shiftId: string; action: ShiftAction; harvest?: boolean; compact?: boolean }) {
  // The booking has just gone through, rather than the page loading booked.
  const justBooked = useBecameTrue(action.kind === "MINE");
  switch (action.kind) {
    case "PAST":
      return null;
    case "CANCELLED":
      return (
        <p className="inline-flex items-center gap-2 font-semibold text-status-neutral">
          <Ban className="size-5" aria-hidden /> This shift has been cancelled.
        </p>
      );
    case "MINE": {
      const place = action.place ?? "BOOKED";
      if (place !== "BOOKED") {
        const { icon: Icon, text, tone } = ON_THE_DAY[place];
        return (
          <p className={`inline-flex items-start gap-2 font-semibold ${tone}`}>
            <Icon className="mt-0.5 size-5 shrink-0" aria-hidden /> {text}
          </p>
        );
      }
      return (
        <div className={cn("flex flex-col gap-3", justBooked && "confirm-arrive")}>
          <p className="inline-flex items-center gap-2 font-semibold text-green-text">
            <CheckCircle2 data-tick className="size-5" aria-hidden />
            {action.leading ? "You're leading this harvest" : action.source === "REGULAR" ? "This is your regular slot" : action.source === "COVER" ? "You're covering this shift" : "You're booked on"}
          </p>
          {!compact &&
            (action.leading ? (
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <Flag className="mt-0.5 size-4 shrink-0" aria-hidden />
                Can&apos;t make it? Let a coordinator know, so they can find another lead.
              </p>
            ) : action.source === "REGULAR" ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">Going to be away? Your place goes to someone who can cover.</p>
                <Button variant="outline" size="lg" className="h-12 text-base" render={<Link href="/app/slot" />}>
                  <CalendarOff className="size-5" aria-hidden /> Mark me away
                </Button>
              </div>
            ) : (
              <ActionButton variant="outline" className="h-12 text-base" action={() => cancelBooking(action.assignmentId)} confirm={{ title: "Cancel this booking?", description: "Your place opens up for someone else. You can book it again while there is room.", confirmLabel: "Cancel booking", cancelLabel: "Keep booking" }}>
                Cancel my booking
              </ActionButton>
            ))}
        </div>
      );
    }
    case "BLOCKED": {
      const fix = FIX[action.fix];
      return (
        // Grey like every lock: orange is for shifts that need cover.
        <div className="rounded-xl bg-status-neutral-bg p-4 text-status-neutral">
          <p className="flex items-start gap-2 font-semibold text-ink">
            <Lock className="mt-0.5 size-5 shrink-0 text-status-neutral" aria-hidden />
            <span>{action.reason}</span>
          </p>
          <Button variant="outline" size="lg" className="mt-3 h-12 w-full bg-card text-base" render={<Link href={fix.href(action.moduleCode)} />}>
            {fix.label}
          </Button>
        </div>
      );
    }
    case "FULL":
      return <p className="font-semibold text-muted-foreground">This shift is full.</p>;
    case "BOOK":
      // One shift a day: say which one before they try, not after.
      if (action.sameDay) {
        return (
          <p className="flex items-start gap-2 text-sm text-ink-soft">
            <CalendarX2 className="mt-0.5 size-4.5 shrink-0 text-status-neutral" aria-hidden />
            <span>
              You&apos;re already on{" "}
              <Link href={`/app/shifts/${action.sameDay.id}`} className="font-semibold text-teal-deep underline-offset-4 hover:underline">
                {action.sameDay.name}
              </Link>{" "}
              that day, and it&apos;s one shift a day.
            </span>
          </p>
        );
      }
      if (action.siteInduction) return <SignUpWithInduction shiftId={shiftId} />;
      return (
        <ActionButton className={action.cover ? "h-12 w-full bg-orange text-base text-ink hover:bg-orange-hover" : "h-12 w-full text-base"} action={() => bookShift(shiftId)}>
          {action.cover && <HandHelping className="size-5" aria-hidden />}
          {action.cover ? "I can cover this" : harvest ? "Sign me up" : "Book this shift"}
        </ActionButton>
      );
  }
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
