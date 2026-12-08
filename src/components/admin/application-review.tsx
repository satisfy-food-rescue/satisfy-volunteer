"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Hourglass, Loader2, X } from "lucide-react";
import { approveApplication, declineApplication, waitlistApplication } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Step = "choose" | "waitlist" | "decline";

/** Approve, waitlist or decline one application. Waitlisting always tells
 *  the applicant; declining tells them only when the coordinator ticks it. */
export function ApplicationReview({ id, firstName, waitlisted = false }: { id: string; firstName: string; waitlisted?: boolean }) {
  const [step, setStep] = useState<Step>("choose");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState(true);
  const [pending, run] = useTransition();
  const [busy, setBusy] = useState<Step | "approve" | null>(null);
  const router = useRouter();
  const go = (which: Step | "approve", fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    run(async () => {
      setBusy(which);
      const r = await fn();
      setBusy(null);
      if (r.ok) {
        toast.success(r.message);
        router.refresh();
      } else toast.error(r.error);
    });
  const back = () => {
    setStep("choose");
    setMessage("");
    setNote("");
  };
  const spinner = <Loader2 className="size-4 animate-spin" aria-hidden />;

  if (step === "waitlist") {
    return (
      <form
        className="flex w-full flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          go("waitlist", () => waitlistApplication(id, { message }));
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`wl-${id}`}>A line for {firstName} (optional)</Label>
          <Textarea id={`wl-${id}`} value={message} onChange={(e) => setMessage(e.target.value)} rows={2} maxLength={1500} className="text-base" placeholder="For example, Saturday mornings fill up fast, so we will call you as soon as a place comes up." aria-describedby={`wl-${id}-hint`} />
          <p id={`wl-${id}-hint`} className="text-xs text-muted-foreground">{firstName} is emailed that they are on the waiting list, with this line. Approve or decline them from the waiting list later.</p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" className="h-10" onClick={back}>Back</Button>
          <Button type="submit" size="sm" className="h-10" disabled={pending}>{busy === "waitlist" ? spinner : <Hourglass className="size-4" aria-hidden />} Put on the waiting list</Button>
        </div>
      </form>
    );
  }

  if (step === "decline") {
    return (
      <form
        className="flex w-full flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          go("decline", () => declineApplication(id, { note, email, message: email ? message : "" }));
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`dn-${id}`}>Reason (optional, kept on file)</Label>
          <Textarea id={`dn-${id}`} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className="text-base" placeholder="Only coordinators see this" />
        </div>
        <label className="flex cursor-pointer items-start gap-3">
          <Checkbox className="mt-0.5 size-5" checked={email} onCheckedChange={(c) => setEmail(c)} />
          <span className="text-sm text-ink">Email {firstName} to let them know</span>
        </label>
        {email && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`dm-${id}`}>A line for {firstName} (optional)</Label>
            <Textarea id={`dm-${id}`} value={message} onChange={(e) => setMessage(e.target.value)} rows={2} maxLength={1500} className="text-base" placeholder="Added to the email, which thanks them and says we cannot offer a place at the moment" />
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" className="h-10" onClick={back}>Back</Button>
          <Button type="submit" variant="destructive" size="sm" className="h-10" disabled={pending}>{busy === "decline" ? spinner : <X className="size-4" aria-hidden />} Decline{email ? " and email" : ""}</Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="ghost" size="lg" className="text-muted-foreground" disabled={pending} onClick={() => setStep("decline")}><X className="size-4" aria-hidden /> Decline</Button>
      {!waitlisted && (
        <Button variant="outline" size="lg" disabled={pending} onClick={() => setStep("waitlist")}><Hourglass className="size-4" aria-hidden /> Waiting list</Button>
      )}
      <Button size="lg" disabled={pending} onClick={() => go("approve", () => approveApplication(id))}>{busy === "approve" ? spinner : <Check className="size-4" aria-hidden />} Approve {firstName}</Button>
    </div>
  );
}
