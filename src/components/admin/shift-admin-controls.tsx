"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, UserMinus, UserPlus, X, Ban, HandHelping, Loader2, Phone, Zap, Send, Trash2, Megaphone } from "lucide-react";
import { addToShift, cancelShift, deleteDraftShift, publishShift, removeFromShift, setAttendance, setHarvestLead, setShiftStaff, setStaffSlot } from "@/app/admin/actions";
import { OptionSelect } from "@/components/shared/option-select";
import { Checkbox } from "@/components/ui/checkbox";
import { calloutAudience } from "@/components/admin/shift-form";
import { ActionButton } from "@/components/app/action-button";
import { ToggleActionButton } from "@/components/admin/toggle-action-button";
import { AvatarBadge } from "@/components/shared/avatar-badge";
import { Chip } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fullName, type VolunteerRole } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { WEEKDAY_LONG, WEEKDAY_SHORT } from "@/lib/dates";

export function AttendanceControls({ assignmentId, status, isPast }: { assignmentId: string; status: string; isPast: boolean }) {
  return (
    <div className="flex items-center gap-1.5">
      {isPast ? (
        <>
          <ToggleActionButton pressed={status === "ATTENDED"} className="h-9 px-2.5" action={() => setAttendance(assignmentId, status === "ATTENDED" ? "CONFIRMED" : "ATTENDED")}>
            <Check className="size-4" /> Attended
          </ToggleActionButton>
          <ToggleActionButton pressed={status === "NO_SHOW"} pressedVariant="destructive" className="h-9 px-2.5" action={() => setAttendance(assignmentId, status === "NO_SHOW" ? "CONFIRMED" : "NO_SHOW")}>
            <X className="size-4" /> No-show
          </ToggleActionButton>
        </>
      ) : (
        <ActionButton size="sm" variant="ghost" className="h-9 px-2.5 text-muted-foreground hover:text-destructive" action={() => removeFromShift(assignmentId)} confirm={{ title: "Remove this volunteer from the shift?", confirmLabel: "Remove volunteer", cancelLabel: "Keep volunteer" }}>
          <UserMinus className="size-4" /> Remove
        </ActionButton>
      )}
    </div>
  );
}

export type Candidate = {
  id: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  lastMinuteOk: boolean;
  coversBefore: number;
  roles: readonly VolunteerRole[];
};

function coveredBefore(n: number) {
  return n === 1 ? "Covered once before" : `Covered ${n} times before`;
}

function CandidateRow({ c, shiftId, isGap }: { c: Candidate; shiftId: string; isGap: boolean }) {
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <AvatarBadge person={c} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold text-ink">{fullName(c)}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {c.phone && <span className="inline-flex items-center gap-1 tabular"><Phone className="size-3" aria-hidden />{c.phone}</span>}
          {c.coversBefore > 0 && <span>{coveredBefore(c.coversBefore)}</span>}
        </span>
      </span>
      <ActionButton size="sm" className={cn("h-9 px-3", isGap && "bg-orange text-ink hover:bg-orange-hover")} action={() => addToShift(shiftId, c.id)}>
        <UserPlus className="size-4" /> Add
      </ActionButton>
    </li>
  );
}

export function AddVolunteerPanel({ shiftId, candidates, isGap }: { shiftId: string; candidates: Candidate[]; isGap: boolean }) {
  const [q, setQ] = useState("");
  const query = q.trim();
  const filtered = candidates.filter((c) => fullName(c).toLowerCase().includes(query.toLowerCase()));
  const lastMinute = filtered.filter((c) => c.lastMinuteOk);
  const others = filtered.filter((c) => !c.lastMinuteOk);
  return (
    <div className="flex flex-col gap-3">
      <Input placeholder="Search eligible volunteers" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 text-base" aria-label="Search eligible volunteers" />
      {query && filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground" aria-live="polite">No one matches &ldquo;{query}&rdquo;.</p>
      ) : (
        <>
          {lastMinute.length > 0 && (
            <div>
              <p className="font-display mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-orange-text"><Zap className="size-3.5" aria-hidden /> Last-minute available</p>
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-orange/50 bg-card">{lastMinute.map((c) => <CandidateRow key={c.id} c={c} shiftId={shiftId} isGap={isGap} />)}</ul>
            </div>
          )}
          <div>
            <p className="font-display mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">Eligible and free ({others.length})</p>
            {others.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">{query ? <>No one else matches &ldquo;{query}&rdquo;.</> : "No other eligible volunteers are free that day."}</p>
            ) : (
              <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card">{others.map((c) => <CandidateRow key={c.id} c={c} shiftId={shiftId} isGap={isGap} />)}</ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function CancelShiftButton({ shiftId, label, booked }: { shiftId: string; label: string; booked: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const submit = () =>
    start(async () => {
      const r = await cancelShift({ shiftId, reason });
      if (r.ok) {
        toast.success(r.message);
        setOpen(false);
        router.push("/admin/roster");
        router.refresh();
      } else toast.error(r.error);
    });
  return (
    <>
      <Button variant="outline" size="sm" className="h-10 text-destructive" onClick={() => { setReason(""); setOpen(true); }}>
        <Ban className="size-4" /> Cancel shift
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Cancel this shift?</DialogTitle>
            <DialogDescription>
              <span className="font-semibold text-ink">{label}.</span>{" "}
              {booked === 0
                ? "Nobody is booked on it yet. It comes off the roster for everyone."
                : `The ${booked === 1 ? "volunteer" : `${booked} volunteers`} booked on it will be emailed straight away, with a push notification for anyone using the app, so nobody turns up for it.`}
            </DialogDescription>
          </DialogHeader>
          {booked > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`cancel-reason-${shiftId}`}>Reason (optional)</Label>
              <Textarea id={`cancel-reason-${shiftId}`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={200} className="text-base" placeholder="For example, the truck is in for repairs" />
              <p className="text-xs text-muted-foreground">Included in the email to volunteers.</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Keep shift</Button>
            <Button variant="destructive" disabled={pending} onClick={submit}>
              {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Ban className="size-4" />} Cancel shift
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Publishes a draft from the shift page, optionally with a callout. */
export function PublishShiftButton({ shiftId, label, holders, roleLabel, harvest }: { shiftId: string; label: string; holders: number; roleLabel: string; harvest: boolean }) {
  const [open, setOpen] = useState(false);
  const [callout, setCallout] = useState(harvest);
  const [pending, start] = useTransition();
  const router = useRouter();
  const submit = () =>
    start(async () => {
      const r = await publishShift(shiftId, callout);
      if (r.ok) {
        toast.success(r.message);
        setOpen(false);
        router.refresh();
      } else toast.error(r.error);
    });
  return (
    <>
      <Button size="sm" className="h-10" onClick={() => { setCallout(harvest); setOpen(true); }}>
        <Send className="size-4" /> Publish
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Publish this shift?</DialogTitle>
            <DialogDescription>
              <span className="font-semibold text-ink">{label}.</span> Volunteers who can do it will see it and can book straight away.
            </DialogDescription>
          </DialogHeader>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-teal-tint-soft p-3">
            <Checkbox className="mt-0.5 size-5" checked={callout} onCheckedChange={setCallout} />
            <span className="flex flex-col gap-0.5">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink"><Megaphone className="size-4 text-teal" aria-hidden /> Send a callout</span>
              <span className="text-sm text-muted-foreground">Emails and notifies {calloutAudience(holders, roleLabel, harvest)}, with a Sign up button.</span>
            </span>
          </label>
          <DialogFooter>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Not yet</Button>
            <Button disabled={pending} onClick={submit}>
              {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" />} Publish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DeleteDraftButton({ shiftId, back }: { shiftId: string; back: string }) {
  return (
    <ActionButton
      variant="outline"
      size="sm"
      className="h-10 text-destructive"
      confirm={{ title: "Delete this draft?", description: "Nobody has seen it, so nobody is told.", confirmLabel: "Delete draft", cancelLabel: "Keep draft" }}
      action={() => deleteDraftShift(shiftId)}
      redirectTo={back}
    >
      <Trash2 className="size-4" /> Delete draft
    </ActionButton>
  );
}

export function SourceChip({ source }: { source: string }) {
  if (source === "COVER") return <Chip tone="info" size="sm" icon={HandHelping}>Covering</Chip>;
  if (source === "REGULAR") return <span className="text-xs text-muted-foreground">Regular</span>;
  if (source === "ADMIN") return <span className="text-xs text-muted-foreground">Added by coordinator</span>;
  return <span className="text-xs text-muted-foreground">Booked</span>;
}

export type LeadOption = { id: string; name: string; coordinator: boolean };

/** Picks who leads a harvest on site and marks attendance from their phone. */
export function HarvestLeadPicker({ shiftId, leadId, options }: { shiftId: string; leadId: string | null; options: LeadOption[] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const choose = (id: string | null) =>
    start(async () => {
      const r = await setHarvestLead(shiftId, id);
      if (r.ok) {
        toast.success(r.message);
        router.refresh();
      } else toast.error(r.error);
    });
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="harvest-lead">Harvest lead</Label>
      <div className="flex items-center gap-2">
        <OptionSelect
          id="harvest-lead"
          value={leadId ?? ""}
          placeholder="Pick who leads it on site"
          onValueChange={(id) => choose(id)}
          options={options.map((o) => ({ value: o.id, label: o.coordinator ? `${o.name} (coordinator)` : o.name }))}
          aria-describedby="harvest-lead-hint"
        />
        {pending && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-label="Saving" />}
        {leadId && !pending && (
          <Button variant="ghost" size="sm" className="h-11 shrink-0 text-muted-foreground" onClick={() => choose(null)}>
            Remove
          </Button>
        )}
      </div>
      <p id="harvest-lead-hint" className="text-xs text-muted-foreground">Anyone in the harvest pool, or a coordinator. They are told, see the crew with phone numbers, and mark attendance from their phone on the day.</p>
    </div>
  );
}

export type StaffChoice = { id: string; name: string; coordinator: boolean; busy?: string | null };

/** "Phillipa (coordinator, away)". */
function staffChoiceLabel(o: StaffChoice): string {
  const notes = [o.coordinator && "coordinator", o.busy].filter(Boolean);
  return notes.length ? `${o.name} (${notes.join(", ")})` : o.name;
}

/** Who drives or supervises on one day. Starts as the shift type's usual
 *  person for the weekday; changing it tells the crew who they are with and
 *  the new person that they are on. */
export function ShiftStaffPicker({ shiftId, staffId, title, options }: { shiftId: string; staffId: string | null; title: string; options: StaffChoice[] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const label = title.charAt(0).toUpperCase() + title.slice(1);
  const choose = (id: string | null) =>
    start(async () => {
      const r = await setShiftStaff(shiftId, id);
      if (r.ok) {
        toast.success(r.message);
        router.refresh();
      } else toast.error(r.error);
    });
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="shift-staff">{label}</Label>
      <div className="flex items-center gap-2">
        <OptionSelect
          id="shift-staff"
          value={staffId ?? ""}
          placeholder={`Pick the ${title}`}
          onValueChange={(id) => choose(id)}
          options={options.map((o) => ({ value: o.id, label: staffChoiceLabel(o) }))}
          aria-describedby="shift-staff-hint"
        />
        {pending && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-label="Saving" />}
        {staffId && !pending && (
          <Button variant="ghost" size="sm" className="h-11 shrink-0 text-muted-foreground" onClick={() => choose(null)}>
            Remove
          </Button>
        )}
      </div>
      <p id="shift-staff-hint" className="text-xs text-muted-foreground">For this day only: the usual {title} for the weekday is set on the shift type. The crew are told who they are with, and the new {title} that they are on.</p>
    </div>
  );
}

const NOBODY = "none";

/** The usual driver or supervisor on each weekday a shift type runs. New
 *  shifts start with them; changing one moves the upcoming shifts that had
 *  the old usual person (a day changed by hand keeps its change). */
export function StaffSlotsEditor({ templateId, templateName, title, weekdays, slots, options, hint }: { templateId: string; templateName: string; title: string; weekdays: number[]; slots: Record<number, string>; options: StaffChoice[]; hint?: string }) {
  const [pending, start] = useTransition();
  const [saving, setSaving] = useState<number | null>(null);
  const router = useRouter();
  const choose = (weekday: number, id: string) => {
    setSaving(weekday);
    start(async () => {
      const r = await setStaffSlot(templateId, weekday, id === NOBODY ? null : id);
      setSaving(null);
      if (r.ok) {
        toast.success(r.message);
        router.refresh();
      } else toast.error(r.error);
    });
  };
  const choices = [{ value: NOBODY, label: "Nobody usually" }, ...options.map((o) => ({ value: o.id, label: o.coordinator ? `${o.name} (coordinator)` : o.name }))];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-semibold text-ink">Usual {title}</legend>
      {hint && <p className="max-w-[75ch] text-pretty text-xs text-muted-foreground">{hint}</p>}
      <div className="grid grid-cols-1 gap-2 @xl/admin:grid-cols-2 @5xl/admin:grid-cols-3">
        {weekdays.map((d) => {
          const id = `staff-${templateId}-${d}`;
          return (
            <div key={d} className="flex items-center gap-2">
              <Label htmlFor={id} className="w-10 shrink-0 text-sm font-semibold text-muted-foreground">{WEEKDAY_SHORT[d]}</Label>
              <OptionSelect id={id} value={slots[d] ?? NOBODY} onValueChange={(v) => choose(d, v)} options={choices} aria-label={`Usual ${title} on ${templateName}, ${WEEKDAY_LONG[d]}`} className="min-w-0 flex-1" />
              <span className="flex size-4 shrink-0 items-center">{pending && saving === d && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Saving" />}</span>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
