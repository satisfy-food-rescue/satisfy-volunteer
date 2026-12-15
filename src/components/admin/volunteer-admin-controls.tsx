"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, Check, CircleSlash, ClipboardCheck, Loader2, MessageSquareText, Pencil, PhoneCall, Plus, Power, Save, Send, Undo2, UserPlus, X } from "lucide-react";
import { addRegularSlot, bookInitialVisit, createVolunteer, removeRegularSlot, type CreateVolunteerResult, logContact, markNotApplicable, recordCoordinatorCompletion, saveTrainingComment, saveVolunteerNotes, sendVolunteerInvite, setFirstAid, setRoleStartDate, setVolunteerRoles, setVolunteerStatus, undoNotApplicable, updateVolunteerProfile } from "@/app/admin/actions";
import type { ActionResult } from "@/lib/volunteer-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OptionSelect, type Option } from "@/components/shared/option-select";
import { TIMES } from "@/components/admin/training-admin-controls";
import { FieldError } from "@/components/admin/field-error";
import { REGULAR_FREQUENCIES, REGULAR_FREQUENCY_LABEL, ROLE_LABEL, TRAINING_ROLE, VOLUNTEER_ROLE_CHOICES, toggleRole, type RegularFrequency, type VolunteerRole } from "@/lib/domain";
import { formatDay, formatDayLong } from "@/lib/dates";
import { WEEK_OF_MONTH_LABEL, fortnightStarts, nextOccurrences, slotLabel } from "@satisfy/core/slots";
import { cn } from "@/lib/utils";

/** Runs a server action, toasts the result and refreshes. Resolves true on success. */
export function useAction() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (action: () => Promise<ActionResult>, onOk?: () => void) =>
    start(async () => {
      const r = await action();
      if (r.ok) {
        toast.success(r.message ?? "Saved.");
        onOk?.();
        router.refresh();
      } else toast.error(r.error);
    });
  return [pending, run] as const;
}

const Spinner = () => <Loader2 className="size-4 animate-spin" aria-hidden />;

export function NotesEditor({ volunteerId, initial }: { volunteerId: string; initial: string }) {
  const [notes, setNotes] = useState(initial);
  const [pending, run] = useAction();
  return (
    <div className="flex flex-col gap-2">
      <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} className="text-base" placeholder="Private coordinator notes. Volunteers never see these." aria-label="Coordinator notes" />
      <Button size="sm" className="h-10 self-end" disabled={pending || notes === initial} onClick={() => run(() => saveVolunteerNotes(volunteerId, notes))}>
        {pending ? <Spinner /> : <Save className="size-4" />} Save notes
      </Button>
    </div>
  );
}

export function RolesEditor({ volunteerId, initial }: { volunteerId: string; initial: VolunteerRole[] }) {
  const [roles, setRoles] = useState<VolunteerRole[]>(initial);
  const [pending, run] = useAction();
  const changed = roles.join() !== initial.join();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {VOLUNTEER_ROLE_CHOICES.map((r) => {
          const on = roles.includes(r);
          return (
            <label key={r} className={cn("flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors has-focus-visible:outline-3 has-focus-visible:outline-ring", on ? "border-teal bg-teal-tint text-teal-deep" : "border-border bg-card text-muted-foreground hover:text-ink")}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => setRoles(toggleRole(roles, r))} />
              {on && <Check className="size-4" aria-hidden />}
              {ROLE_LABEL[r]}
            </label>
          );
        })}
      </div>
      {changed && (
        <div className="flex flex-col gap-2 rounded-xl bg-status-info-bg p-3 text-sm text-status-info">
          <p>Saving emails the volunteer coordinator, since new roles can bring new training.</p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" className="h-9" disabled={pending} onClick={() => setRoles(initial)}>Undo</Button>
            <Button size="sm" className="h-9" disabled={pending} onClick={() => run(() => setVolunteerRoles(volunteerId, roles))}>
              {pending ? <Spinner /> : <Save className="size-4" />} Save roles
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function RecordCompletionButton({ volunteerId, moduleId, moduleName, firstName, today }: { volunteerId: string; moduleId: string; moduleName: string; firstName: string; today: string }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [comment, setComment] = useState("");
  const [pending, run] = useAction();
  return (
    <>
      <Button size="sm" variant="outline" className="h-9" onClick={() => { setDate(today); setComment(""); setOpen(true); }}>
        <ClipboardCheck className="size-4" /> Mark complete
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Mark {moduleName} complete</DialogTitle>
            <DialogDescription>Pick the day {firstName} completed it. Any refresher is due from that date, and shifts it unlocks open straight away.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`done-${moduleId}`}>Completed on</Label>
            <DatePicker id={`done-${moduleId}`} value={date} max={today} onChange={setDate} />
          </div>
          <CommentField id={`comment-${moduleId}`} value={comment} onChange={setComment} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={pending || !date} onClick={() => run(() => recordCoordinatorCompletion({ volunteerId, moduleId, completedISO: date, comment }), () => setOpen(false))}>
              {pending ? <Spinner /> : <Check className="size-4" />} Mark complete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Marks a module as not needed for this volunteer, e.g. a stage they have
 *  done elsewhere. It counts as done and opens the next stage. */
export function NotApplicableButton({ volunteerId, moduleId, moduleName, firstName }: { volunteerId: string; moduleId: string; moduleName: string; firstName: string }) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [pending, run] = useAction();
  return (
    <>
      <Button size="sm" variant="ghost" className="h-9 text-muted-foreground" onClick={() => { setComment(""); setOpen(true); }}>
        <CircleSlash className="size-4" /> Not applicable
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">{moduleName} not applicable</DialogTitle>
            <DialogDescription>{firstName} will not need {moduleName}. It counts as done, so anything that comes after it opens. You can undo this later.</DialogDescription>
          </DialogHeader>
          <CommentField id={`na-${moduleId}`} value={comment} onChange={setComment} placeholder="Why it does not apply, e.g. done at another site. Only coordinators see this." />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={pending} onClick={() => run(() => markNotApplicable({ volunteerId, moduleId, comment }), () => setOpen(false))}>
              {pending ? <Spinner /> : <CircleSlash className="size-4" />} Mark not applicable
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function UndoNotApplicableButton({ recordId, moduleName }: { recordId: string; moduleName: string }) {
  const [pending, run] = useAction();
  return (
    <Button size="sm" variant="ghost" className="h-9 text-muted-foreground" disabled={pending} onClick={() => run(() => undoNotApplicable(recordId))} aria-label={`Undo not applicable for ${moduleName}`}>
      {pending ? <Spinner /> : <Undo2 className="size-4" />} Undo
    </Button>
  );
}

/** Corrects when someone started a role. */
export function RoleStartButton({ periodId, roleLabel, startedISO, endedISO, today }: { periodId: string; roleLabel: string; startedISO: string; endedISO: string | null; today: string }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(startedISO);
  const [pending, run] = useAction();
  return (
    <>
      <Button size="icon-sm" variant="ghost" className="size-9 text-muted-foreground" onClick={() => { setDate(startedISO); setOpen(true); }} aria-label={`Change when they started ${roleLabel}`}>
        <Pencil className="size-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">{roleLabel}: start date</DialogTitle>
            <DialogDescription>When they started in this role. Useful for anyone who was volunteering before they were added here.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`rs-${periodId}`}>Started on</Label>
            <DatePicker id={`rs-${periodId}`} value={date} max={endedISO ?? today} onChange={setDate} />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={pending || !date} onClick={() => run(() => setRoleStartDate({ periodId, startedISO: date }), () => setOpen(false))}>
              {pending ? <Spinner /> : <Save className="size-4" />} Save date
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CommentField({ id, value, onChange, placeholder = "How it went, anything to follow up. Only coordinators see this." }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>
        Comments <span className="font-normal text-muted-foreground">(optional)</span>
      </Label>
      <Textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} rows={3} maxLength={500} className="text-base" placeholder={placeholder} />
    </div>
  );
}

/** Adds or edits the coordinator's comment on a training record that is
 *  already there: a session attendance, or a completion recorded earlier. */
export function TrainingCommentButton({ recordId, comment, moduleName, firstName }: { recordId: string; comment: string | null; moduleName: string; firstName: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(comment ?? "");
  const [pending, run] = useAction();
  return (
    <>
      <Button size="sm" variant="ghost" className="h-9 text-muted-foreground" onClick={() => { setText(comment ?? ""); setOpen(true); }}>
        <MessageSquareText className="size-4" /> {comment ? "Edit comment" : "Add comment"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">{comment ? "Edit" : "Add"} comment</DialogTitle>
            <DialogDescription>On {firstName}&apos;s {moduleName}. Only coordinators see it.</DialogDescription>
          </DialogHeader>
          <CommentField id={`comment-${recordId}`} value={text} onChange={setText} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={pending || text.trim() === (comment ?? "")} onClick={() => run(() => saveTrainingComment(recordId, text), () => setOpen(false))}>
              {pending ? <Spinner /> : <Save className="size-4" />} Save comment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export type ProfileValues = { phone: string; streetAddress: string; suburb: string; postcode: string; emergencyName: string; emergencyPhone: string; availabilityNote: string; lastMinuteOk: boolean; photoConsent: boolean | null; videoConsent: boolean | null };

type ConsentChoice = "yes" | "no" | "unanswered";
const CONSENT_OPTIONS: Option<ConsentChoice>[] = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "unanswered", label: "Not answered" }];
const toChoice = (v: boolean | null): ConsentChoice => (v === null ? "unanswered" : v ? "yes" : "no");
const fromChoice = (c: ConsentChoice): boolean | null => (c === "unanswered" ? null : c === "yes");

/** Edits contact details in place. For an employee (`staff`) only the
 *  contact fields show: availability, last-minute cover and consent are
 *  about volunteering, and are saved unchanged. */
export function ProfileEditor({ volunteerId, initial, staff = false, children }: { volunteerId: string; initial: ProfileValues; staff?: boolean; children: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(initial);
  const [pending, run] = useAction();
  const set = (k: keyof ProfileValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  if (!editing) {
    return (
      <div className="flex flex-col gap-3">
        {children}
        <Button variant="outline" size="sm" className="h-10 self-start" onClick={() => { setV(initial); setEditing(true); }}>
          <Pencil className="size-4" /> Edit details
        </Button>
      </div>
    );
  }
  const field = (id: keyof ProfileValues, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`pe-${id}`}>{label}</Label>
      <Input id={`pe-${id}`} value={v[id] as string} onChange={set(id)} className="h-11 bg-card text-base" {...props} />
    </div>
  );
  const toggle = (id: "lastMinuteOk", label: string, hint: string) => (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-lg border border-border bg-card p-3">
      <span>
        <span className="block text-sm font-semibold text-ink">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <Switch checked={v[id]} onCheckedChange={(c) => setV({ ...v, [id]: c })} aria-label={label} />
    </label>
  );
  return (
    <form
      className="@container flex flex-col gap-4"
      onSubmit={(e) => { e.preventDefault(); run(() => updateVolunteerProfile({ volunteerId, ...v }), () => setEditing(false)); }}
    >
      <div className="grid gap-3 @md:grid-cols-2">
        {field("phone", "Mobile", { type: "tel" })}
        {field("streetAddress", "Street address", { maxLength: 120 })}
        {field("suburb", "Suburb or town")}
        {field("postcode", "Postcode", { inputMode: "numeric", maxLength: 4 })}
        {field("emergencyName", "Emergency contact", { placeholder: "e.g. Sam, partner" })}
        {field("emergencyPhone", "Emergency phone", { type: "tel" })}
      </div>
      {!staff && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pe-availabilityNote">Availability</Label>
            <Textarea id="pe-availabilityNote" rows={3} value={v.availabilityNote} onChange={set("availabilityNote")} className="bg-card text-base" placeholder="e.g. Most weekday mornings, not Fridays" />
          </div>
          {toggle("lastMinuteOk", "Last-minute cover", "Gets a push notification when a shift they can do needs cover at short notice.")}
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-semibold text-ink">Happy to appear in</legend>
            <p className="-mt-1 text-xs text-muted-foreground">Volunteers answer this in their induction. Change it here if they tell you on paper or by phone.</p>
            <div className="grid gap-3 @md:grid-cols-2">
              {([["photoConsent", "Photos"], ["videoConsent", "Videos"]] as const).map(([k, label]) => (
                <div key={k} className="flex flex-col gap-1.5">
                  <Label htmlFor={`pe-${k}`}>{label}</Label>
                  <OptionSelect id={`pe-${k}`} value={toChoice(v[k])} options={CONSENT_OPTIONS} onValueChange={(c) => setV({ ...v, [k]: fromChoice(c) })} />
                </div>
              ))}
            </div>
          </fieldset>
        </>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="h-10 px-4" disabled={pending}>{pending ? <Spinner /> : <Check className="size-4" />} Save details</Button>
        <Button type="button" variant="ghost" size="sm" className="h-10 px-4" onClick={() => setEditing(false)}><X className="size-4" /> Cancel</Button>
      </div>
    </form>
  );
}

export function ContactLogForm({ volunteerId, firstName }: { volunteerId: string; firstName: string }) {
  const [kind, setKind] = useState<"CALL" | "NOTE">("CALL");
  const [summary, setSummary] = useState("");
  const [pending, run] = useAction();
  return (
    <form
      className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3"
      onSubmit={(e) => { e.preventDefault(); run(() => logContact({ volunteerId, kind, summary }), () => setSummary("")); }}
    >
      <div className="flex gap-1.5" role="radiogroup" aria-label="Entry type">
        {([["CALL", "Log a call", PhoneCall], ["NOTE", "Add a note", MessageSquareText]] as const).map(([k, label, Icon]) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cn("flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors", kind === k ? "border-teal bg-teal-tint text-teal-deep" : "border-border text-muted-foreground hover:text-ink")}>
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>
      <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={2} className="text-base" aria-label={kind === "CALL" ? "Call summary" : "Note"} placeholder={kind === "CALL" ? `What did you and ${firstName} talk about?` : `Anything to remember about ${firstName}`} />
      <Button type="submit" size="sm" className="h-10 self-end" disabled={pending || summary.trim().length < 2}>
        {pending ? <Spinner /> : <Save className="size-4" />} {kind === "CALL" ? "Log call" : "Add note"}
      </Button>
    </form>
  );
}

function addMinutes(hhmm: string, mins: number) {
  const [h, m] = hhmm.split(":").map(Number);
  const t = Math.min(h * 60 + m + mins, 20 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export function BookInitialVisitButton({
  volunteer,
  openSlots,
  today,
  defaultDate,
  rebook,
}: {
  volunteer: { id: string; firstName: string };
  /** Upcoming initial-visit sessions with a free place. */
  openSlots: Option[];
  today: string;
  /** Suggested date for a new time: the next working day. */
  defaultDate: string;
  /** True when a visit is already booked: the button moves it. */
  rebook: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [slot, setSlot] = useState(openSlots[0]?.value ?? "");
  const [v, setV] = useState({ date: defaultDate, startTime: "10:00", endTime: "11:00", location: "Satisfy warehouse, Rangiora" });
  const [pending, run] = useAction();
  const submit = () =>
    run(
      () => (mode === "existing" ? bookInitialVisit({ mode, volunteerId: volunteer.id, sessionId: slot }) : bookInitialVisit({ mode, volunteerId: volunteer.id, ...v })),
      () => setOpen(false),
    );
  return (
    <>
      <Button size={rebook ? "sm" : "lg"} variant={rebook ? "outline" : "default"} className={rebook ? "h-10" : undefined} onClick={() => { setMode("new"); setSlot(openSlots[0]?.value ?? ""); setOpen(true); }}>
        <CalendarPlus className="size-4" /> {rebook ? "Change initial visit" : "Book initial visit"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* Pinned to the top so switching modes changes height without moving the buttons under the pointer. */}
        <DialogContent className="top-[12vh] translate-y-0 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">{rebook ? "Change" : "Book"} {volunteer.firstName}&apos;s initial visit</DialogTitle>
            <DialogDescription>Agree a time on the call and book it here. {volunteer.firstName} gets an email confirming the details.</DialogDescription>
          </DialogHeader>
          {openSlots.length > 0 && (
            <div className="flex gap-1.5" role="radiogroup" aria-label="Visit time">
              {([["new", "A new time"], ["existing", `An open slot (${openSlots.length})`]] as const).map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)} className={cn("h-10 rounded-full border px-4 text-sm font-semibold transition-colors", mode === k ? "border-teal bg-teal-tint text-teal-deep" : "border-border text-muted-foreground hover:text-ink")}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {mode === "existing" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="iv-slot">Slot</Label>
              <OptionSelect id="iv-slot" value={slot} onValueChange={setSlot} options={openSlots} />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 flex flex-col gap-1.5"><Label htmlFor="iv-date">Date</Label><DatePicker id="iv-date" min={today} value={v.date} onChange={(date) => setV({ ...v, date })} /></div>
              <div className="flex flex-col gap-1.5"><Label htmlFor="iv-start">Start</Label><OptionSelect id="iv-start" value={v.startTime} onValueChange={(startTime) => setV({ ...v, startTime, endTime: v.endTime > startTime ? v.endTime : addMinutes(startTime, 60) })} options={TIMES.filter((t) => t.value < "20:00")} /></div>
              <div className="flex flex-col gap-1.5"><Label htmlFor="iv-end">End</Label><OptionSelect id="iv-end" value={v.endTime} onValueChange={(endTime) => setV({ ...v, endTime })} options={TIMES.filter((t) => t.value > v.startTime)} /></div>
              <div className="col-span-2 flex flex-col gap-1.5"><Label htmlFor="iv-loc">Where</Label><Input id="iv-loc" value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} className="h-11 text-base" /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={pending || (mode === "existing" && !slot)} onClick={submit}>
              {pending ? <Spinner /> : <Check className="size-4" />} {rebook ? "Move visit" : "Book visit"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function AccountControls({
  volunteer,
  isSelf,
  upcomingShifts,
  regularSlots,
}: {
  volunteer: { id: string; firstName: string; active: boolean; hasSignedIn: boolean };
  isSelf: boolean;
  upcomingShifts: number;
  regularSlots: number;
}) {
  const [pending, run] = useAction();
  const [confirming, setConfirming] = useState(false);
  const { id, firstName, active } = volunteer;
  if (!active) {
    return (
      <Button variant="outline" className="h-11 self-start px-4" disabled={pending} onClick={() => run(() => setVolunteerStatus(id, true))}>
        {pending ? <Spinner /> : <Power className="size-4" aria-hidden />} Reactivate {firstName}
      </Button>
    );
  }
  const consequences = [
    regularSlots > 0 && `taken off ${regularSlots} regular ${regularSlots === 1 ? "slot" : "slots"}`,
    upcomingShifts > 0 && `removed from ${upcomingShifts} upcoming ${upcomingShifts === 1 ? "shift, which will need" : "shifts, which will need"} cover`,
  ].filter(Boolean);
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" className="h-11 px-4" disabled={pending} onClick={() => run(() => sendVolunteerInvite(id))}>
        {pending ? <Spinner /> : <Send className="size-4" aria-hidden />} {volunteer.hasSignedIn ? "Send password reset link" : "Send sign-in invite"}
      </Button>
      {!isSelf && (
        <Button variant="ghost" className="h-11 px-4 text-muted-foreground hover:text-status-bad" disabled={pending} onClick={() => setConfirming(true)}>
          <Power className="size-4" aria-hidden /> Deactivate
        </Button>
      )}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Deactivate {firstName}?</DialogTitle>
            <DialogDescription>
              {firstName} will be signed out and will not be able to sign in{consequences.length ? `, and will be ${consequences.join(" and ")}` : ""}. Their history and training records are kept, and you can reactivate them at any time.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setConfirming(false)}>Keep active</Button>
            <Button variant="destructive" className="h-11" disabled={pending} onClick={() => run(() => setVolunteerStatus(id, false), () => setConfirming(false))}>
              {pending ? <Spinner /> : <Power className="size-4" aria-hidden />} Deactivate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const EMPTY_VOLUNTEER = { firstName: "", lastName: "", email: "", phone: "", roles: [TRAINING_ROLE] as VolunteerRole[], sendInvite: true };

type NewVolunteerField = Extract<CreateVolunteerResult, { ok: false }>["field"] & string;
const FIELD_INPUT: Record<NewVolunteerField, string> = { firstName: "nv-first", lastName: "nv-last", email: "nv-email", phone: "nv-phone", roles: "nv-roles" };

export function AddVolunteerButton() {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(EMPTY_VOLUNTEER);
  // A server error about one field shows under that field, not as a toast.
  const [fieldError, setFieldError] = useState<{ field: NewVolunteerField; message: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: "firstName" | "lastName" | "email" | "phone") => (e: React.ChangeEvent<HTMLInputElement>) => {
    setV({ ...v, [k]: e.target.value });
    if (fieldError?.field === k) setFieldError(null);
  };
  const errorProps = (field: NewVolunteerField) =>
    fieldError?.field === field ? { "aria-invalid": true, "aria-describedby": `${FIELD_INPUT[field]}-error` } : {};
  const errorFor = (field: NewVolunteerField) =>
    fieldError?.field === field && <FieldError id={`${FIELD_INPUT[field]}-error`}>{fieldError.message}</FieldError>;
  return (
    <>
      <Button size="lg" className="px-4" onClick={() => { setFieldError(null); setOpen(true); }}>
        <UserPlus className="size-4" aria-hidden /> Add volunteer
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[8vh] translate-y-0 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Add a volunteer</DialogTitle>
            <DialogDescription>For people who did not come through an application, such as existing volunteers. You can fill in the rest of their details on their profile.</DialogDescription>
          </DialogHeader>
          <form
            id="add-volunteer"
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await createVolunteer(v);
                if (!r.ok) {
                  if (!r.field) return void toast.error(r.error);
                  setFieldError({ field: r.field, message: r.error });
                  document.getElementById(FIELD_INPUT[r.field])?.focus();
                  return;
                }
                setFieldError(null);
                toast.success(r.message);
                setOpen(false);
                setV(EMPTY_VOLUNTEER);
                router.push(`/admin/volunteers/${r.id}`);
              });
            }}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="nv-first" className="text-base">First name</Label>
                <Input id="nv-first" required value={v.firstName} onChange={set("firstName")} className="h-11 text-base" {...errorProps("firstName")} />
                {errorFor("firstName")}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="nv-last" className="text-base">Last name</Label>
                <Input id="nv-last" value={v.lastName} onChange={set("lastName")} className="h-11 text-base" {...errorProps("lastName")} />
                {errorFor("lastName")}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nv-email" className="text-base">Email</Label>
              <Input id="nv-email" type="email" required value={v.email} onChange={set("email")} className="h-11 text-base" {...errorProps("email")} />
              {errorFor("email")}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nv-phone" className="text-base">Mobile</Label>
              <Input id="nv-phone" type="tel" value={v.phone} onChange={set("phone")} className="h-11 text-base" {...errorProps("phone")} />
              {errorFor("phone")}
            </div>
            <fieldset id="nv-roles" tabIndex={-1} className="flex flex-col gap-2 outline-none" {...errorProps("roles")}>
              <legend className="mb-1.5 text-base font-medium">Roles</legend>
              <div className="flex flex-wrap gap-2">
                {VOLUNTEER_ROLE_CHOICES.map((r) => {
                  const on = v.roles.includes(r);
                  return (
                    <label key={r} className={cn("flex h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors has-focus-visible:outline-3 has-focus-visible:outline-ring", on ? "border-teal bg-teal-tint text-teal-deep" : "border-border bg-card text-muted-foreground hover:text-ink")}>
                      <input type="checkbox" className="sr-only" checked={on} onChange={() => { setV({ ...v, roles: toggleRole(v.roles, r) }); if (fieldError?.field === "roles") setFieldError(null); }} />
                      {on && <Check className="size-4" aria-hidden />}
                      {ROLE_LABEL[r]}
                    </label>
                  );
                })}
              </div>
              {errorFor("roles")}
            </fieldset>
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
              <span>
                <span className="block font-semibold text-ink">Email them a sign-in invite</span>
                <span className="block text-sm text-muted-foreground">A link to choose a password, valid for 7 days.</span>
              </span>
              <Switch checked={v.sendInvite} onCheckedChange={(c) => setV({ ...v, sendInvite: c })} />
            </label>
          </form>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" form="add-volunteer" className="h-11" disabled={pending}>
              {pending ? <Spinner /> : <UserPlus className="size-4" aria-hidden />} Add volunteer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export type SlotRow = { id: string; weekday: number; label: string };
export type WeeklyType = { id: string; name: string; weekdays: number[]; roleLabel: string; allowed: boolean };

const WEEKDAY_NAME = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const FREQUENCY_OPTIONS = REGULAR_FREQUENCIES.map((f) => ({ value: f, label: REGULAR_FREQUENCY_LABEL[f] }));
const WEEK_OF_MONTH_OPTIONS = [1, 2, 3, 4, 5].map((w) => ({ value: String(w), label: WEEK_OF_MONTH_LABEL[w]! }));

/** A volunteer's regular slots: add one, every week, every second week or
 *  once a month (they go on that type's upcoming shifts it falls on), or end
 *  one (they come off them). Only shift types whose role they hold can be
 *  picked. */
export function RegularSlotsEditor({ volunteerId, firstName, slots, types, today }: { volunteerId: string; firstName: string; slots: SlotRow[]; types: WeeklyType[]; today: string }) {
  const allowed = types.filter((t) => t.allowed);
  const [adding, setAdding] = useState(false);
  const [templateId, setTemplateId] = useState(allowed[0]?.id ?? "");
  const type = allowed.find((t) => t.id === templateId);
  const [weekday, setWeekday] = useState(String(type?.weekdays[0] ?? ""));
  const [frequency, setFrequency] = useState<RegularFrequency>("WEEKLY");
  // Fortnightly: which of the next two weeks it starts; monthly: which week.
  const [startWeek, setStartWeek] = useState<"0" | "1">("0");
  const [weekOfMonth, setWeekOfMonth] = useState("1");
  const [ending, setEnding] = useState<SlotRow | null>(null);
  const [pending, run] = useAction();
  const pickType = (id: string) => {
    setTemplateId(id);
    const t = allowed.find((x) => x.id === id);
    if (t && !t.weekdays.includes(Number(weekday))) setWeekday(String(t.weekdays[0] ?? ""));
  };
  const starts = weekday ? fortnightStarts(Number(weekday), today) : null;
  const pattern = weekday
    ? { weekday: Number(weekday), frequency, startsOn: frequency === "FORTNIGHTLY" && starts ? starts[Number(startWeek)]! : null, weekOfMonth: frequency === "MONTHLY" ? Number(weekOfMonth) : null }
    : null;
  const next = pattern ? nextOccurrences(pattern, today, 3) : [];
  const missing = [...new Set(types.filter((t) => !t.allowed).map((t) => t.roleLabel.toLowerCase()))];
  return (
    <div className="mt-2 flex flex-col gap-3">
      {slots.length === 0 ? (
        <p className="text-sm text-muted-foreground">No regular slot. Books one-off shifts.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {slots.map((s) => (
            <li key={s.id} className="flex items-center gap-2 rounded-xl bg-teal-tint-soft py-1 pl-3 pr-1 text-sm">
              <span className="min-w-0 flex-1">{s.label}</span>
              <Button variant="ghost" size="sm" className="h-9 shrink-0 px-2.5 text-muted-foreground hover:text-status-bad" onClick={() => setEnding(s)} aria-label={`End ${s.label}`}>
                <X className="size-4" aria-hidden /> End
              </Button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form
          className="@container flex flex-col gap-3 rounded-xl border border-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!pattern) return;
            run(() => addRegularSlot({ volunteerId, templateId, ...pattern }), () => setAdding(false));
          }}
        >
          <div className="grid gap-3 @md:grid-cols-2">
            <div className="flex flex-col gap-1.5 @md:col-span-2">
              <Label htmlFor="slot-type">Shift type</Label>
              <OptionSelect id="slot-type" value={templateId} onValueChange={pickType} options={allowed.map((t) => ({ value: t.id, label: t.name }))} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="slot-day">Day</Label>
              <OptionSelect id="slot-day" value={weekday} onValueChange={setWeekday} options={(type?.weekdays ?? []).map((d) => ({ value: String(d), label: WEEKDAY_NAME[d]! }))} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="slot-frequency">How often</Label>
              <OptionSelect id="slot-frequency" value={frequency} onValueChange={(f) => setFrequency(f as RegularFrequency)} options={FREQUENCY_OPTIONS} />
            </div>
            {frequency === "FORTNIGHTLY" && starts && (
              <div className="flex flex-col gap-1.5 @md:col-span-2">
                <Label htmlFor="slot-start">Starting</Label>
                <OptionSelect id="slot-start" value={startWeek} onValueChange={(w) => setStartWeek(w as "0" | "1")} options={starts.map((d, i) => ({ value: String(i), label: formatDayLong(d) }))} />
              </div>
            )}
            {frequency === "MONTHLY" && (
              <div className="flex flex-col gap-1.5 @md:col-span-2">
                <Label htmlFor="slot-week">Which week</Label>
                <OptionSelect id="slot-week" value={weekOfMonth} onValueChange={setWeekOfMonth} options={WEEK_OF_MONTH_OPTIONS.map((o) => ({ ...o, label: `${o.label} ${WEEKDAY_NAME[Number(weekday)] ?? ""} of the month` }))} />
              </div>
            )}
          </div>
          {next.length > 0 && (
            <p className="text-sm text-ink-soft">
              <span className="font-semibold text-ink">{slotLabel(pattern!)}.</span> Next on {next.map(formatDay).join(", ")}.
            </p>
          )}
          <p className="text-xs text-muted-foreground">{firstName} goes on the upcoming shifts for this slot that are already on the roster, unless they are away, on another shift that day, or it is full.</p>
          <div className="flex gap-2">
            <Button type="submit" size="sm" className="h-10 px-4" disabled={pending || !templateId || !weekday}>{pending ? <Spinner /> : <Check className="size-4" />} Add slot</Button>
            <Button type="button" variant="ghost" size="sm" className="h-10 px-4" onClick={() => setAdding(false)}><X className="size-4" /> Cancel</Button>
          </div>
        </form>
      ) : allowed.length > 0 ? (
        <Button variant="outline" size="sm" className="h-10 self-start" onClick={() => setAdding(true)}>
          <CalendarPlus className="size-4" aria-hidden /> Add a regular slot
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">Give {firstName} a role first: a regular slot is on a {missing.length > 0 ? missing.join(", ") : "weekly"} shift.</p>
      )}
      <Dialog open={ending !== null} onOpenChange={(o) => !o && setEnding(null)}>
        <DialogContent className="sm:max-w-md">
          {ending && (
            <>
              <DialogHeader>
                <DialogTitle className="text-xl text-ink">End {firstName}&apos;s {WEEKDAY_NAME[ending.weekday]} slot?</DialogTitle>
                <DialogDescription>{firstName} comes off the upcoming shifts from this slot, and any left short will need cover. Past shifts stay in their history.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" className="h-11" disabled={pending} onClick={() => setEnding(null)}>Keep it</Button>
                <Button variant="destructive" className="h-11" disabled={pending} onClick={() => run(() => removeRegularSlot(ending.id), () => setEnding(null))}>
                  {pending ? <Spinner /> : null} End the slot
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Records someone's first aid certificate: when they gained it and when it
 *  runs out, if it does. A record only, shown as a "+" beside their name on
 *  rosters while current. */
export function FirstAidEditor({ volunteerId, firstName, onISO, expiresISO, today }: { volunteerId: string; firstName: string; onISO: string | null; expiresISO: string | null; today: string }) {
  const [open, setOpen] = useState(false);
  const [gained, setGained] = useState(onISO ?? "");
  const [expires, setExpires] = useState(expiresISO ?? "");
  const [pending, run] = useAction();
  const recorded = Boolean(onISO || expiresISO);
  const save = (values: { onISO: string | null; expiresISO: string | null }) => run(() => setFirstAid(volunteerId, values), () => setOpen(false));
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="h-10 self-start"
        onClick={() => {
          setGained(onISO ?? "");
          setExpires(expiresISO ?? "");
          setOpen(true);
        }}
      >
        {recorded ? <Pencil className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />} {recorded ? "Change" : "Record a certificate"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">{firstName}&apos;s first aid certificate</DialogTitle>
            <DialogDescription>For the record only: it does not change what {firstName} can book. While it is current, a + shows beside their name on shifts and harvests.</DialogDescription>
          </DialogHeader>
          <form
            id="first-aid"
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              save({ onISO: gained || null, expiresISO: expires || null });
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fa-gained">Gained</Label>
              <DatePicker id="fa-gained" value={gained} max={today} onChange={setGained} placeholder="Date on the certificate" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fa-expires">Expires (optional)</Label>
              <DatePicker id="fa-expires" value={expires} min={gained || undefined} onChange={setExpires} placeholder="Leave empty if it does not" />
              <p className="text-xs text-muted-foreground">Most New Zealand first aid certificates last two years.</p>
            </div>
          </form>
          <DialogFooter className="sm:justify-between">
            {recorded ? (
              <Button variant="ghost" className="h-11 text-muted-foreground hover:text-status-bad" disabled={pending} onClick={() => save({ onISO: null, expiresISO: null })}>
                Remove
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="outline" className="h-11" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" form="first-aid" className="h-11" disabled={pending || (!gained && !expires)}>
                {pending ? <Spinner /> : <Save className="size-4" aria-hidden />} Save
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
