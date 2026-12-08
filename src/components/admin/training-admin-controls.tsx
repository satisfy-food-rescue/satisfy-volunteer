"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, CalendarPlus, Check, Link2, Loader2, Pencil, Play, Plus, Save, Trash2, X } from "lucide-react";
import { cancelSession, createSession, markSessionAttendance, runRemindersNow, saveModule, updateSession, type ModuleInput } from "@/app/admin/actions";
import { ActionButton } from "@/components/app/action-button";
import { ToggleActionButton } from "@/components/admin/toggle-action-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { OptionSelect, type Option } from "@/components/shared/option-select";
import { formatTime } from "@/lib/dates";
import { ROLE_SHORT, VOLUNTEER_ROLES } from "@/lib/domain";
import { cn } from "@/lib/utils";

export type ModuleForm = Omit<ModuleInput, "id"> & { id: string | null };

const DELIVERY: Option<ModuleForm["delivery"]>[] = [
  { value: "IN_PERSON", label: "In-person session" },
  { value: "ONLINE_CONFIRM", label: "Online module" },
];

// New modules never expire until the coordinator says otherwise: in-person
// stages such as T1 to T4 are done once.
const BLANK_MODULE: ModuleForm = { id: null, name: "", description: "", validityMonths: null, requiredRoles: [], mandatoryBeforeFirstShift: false, delivery: "ONLINE_CONFIRM", content: "", links: [], prerequisiteId: null, inDevelopment: false, giveGrace: true };

const NO_PREREQUISITE = "none";

// Link rows carry a client-only key, made when the row is added, so typing in
// one row or removing another never shifts focus or text between rows.
type LinkRow = ModuleForm["links"][number] & { key: string };
type ModuleDraft = Omit<ModuleForm, "links"> & { links: LinkRow[] };

let linkKeys = 0;
const linkRow = (l: ModuleForm["links"][number]): LinkRow => ({ ...l, key: `link-${++linkKeys}` });
const toDraft = (m: ModuleForm): ModuleDraft => ({ ...m, links: m.links.map(linkRow) });
const fromDraft = (d: ModuleDraft): ModuleForm => ({ ...d, links: d.links.map(({ label, url }) => ({ label, url })) });

// Session times in 15-minute steps across the working day.
export const TIMES: Option[] = Array.from({ length: (20 - 6) * 4 + 1 }, (_, i) => {
  const mins = 6 * 60 + i * 15;
  const value = `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  return { value, label: formatTime(value) };
});

/** Edits a module, or adds one when `module` is omitted. `modules` are the
 *  others, for "Comes after". */
export function ModuleEditor({ module, modules }: { module?: ModuleForm; modules: { id: string; name: string }[] }) {
  const initial = module ?? BLANK_MODULE;
  const earlier: Option[] = [{ value: NO_PREREQUISITE, label: "Nothing: it can be done any time" }, ...modules.filter((m) => m.id !== module?.id).map((m) => ({ value: m.id, label: m.name }))];
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(() => toDraft(initial));
  const [pending, run] = useTransition();
  const router = useRouter();
  const key = v.id ?? "new";
  if (!open) {
    return module ? (
      <Button variant="outline" size="sm" className="h-9" onClick={() => setOpen(true)}><Pencil className="size-4" /> Edit module</Button>
    ) : (
      <Button size="lg" className="self-start" onClick={() => setOpen(true)}><Plus className="size-4" /> Add a module</Button>
    );
  }
  const online = v.delivery === "ONLINE_CONFIRM";
  const setLink = (key: string, patch: Partial<ModuleForm["links"][number]>) => setV({ ...v, links: v.links.map((l) => (l.key === key ? { ...l, ...patch } : l)) });
  return (
    <form
      className={cn("grid gap-x-4 gap-y-5 rounded-xl border border-teal/25 bg-teal-tint-soft p-4 @xl/admin:grid-cols-2", module && "mt-3")}
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const r = await saveModule(fromDraft(v));
          if (r.ok) {
            toast.success(r.message);
            setOpen(false);
            if (!module) setV(toDraft(BLANK_MODULE));
            router.refresh();
          } else toast.error(r.error);
        });
      }}
    >
      {!module && <h2 className="text-xl text-ink @xl/admin:col-span-2">New module</h2>}
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor={`m-name-${key}`}>Module name</Label>
        <Input id={`m-name-${key}`} required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className="h-11 bg-card text-base" placeholder="For example, Use of Ladders" />
      </div>
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor={`m-desc-${key}`}>Summary</Label>
        <Input id={`m-desc-${key}`} required value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} className="h-11 bg-card text-base" placeholder="One line shown on the training list" />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Expiry</legend>
        <div className="flex flex-wrap items-center gap-2">
          {([["never", "Never expires"], ["months", "Expires after"]] as const).map(([value, label]) => {
            const on = (v.validityMonths == null) === (value === "never");
            return (
              <label key={value} className={cn("flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 font-display text-sm font-semibold transition-colors has-focus-visible:outline-3 has-focus-visible:outline-ring", on ? "border-teal bg-card text-teal-deep" : "border-border bg-card/60 text-muted-foreground hover:text-ink")}>
                <input type="radio" name={`m-exp-${key}`} className="sr-only" checked={on} onChange={() => setV({ ...v, validityMonths: value === "never" ? null : (initial.validityMonths ?? 12) })} />
                {on && <Check className="size-4 text-teal" aria-hidden />}
                {label}
              </label>
            );
          })}
          {v.validityMonths != null && (
            <span className="flex items-center gap-2">
              <Input aria-label="Months until it expires" type="number" min={1} max={60} required value={v.validityMonths} onChange={(e) => setV({ ...v, validityMonths: e.target.value ? Number(e.target.value) : 1 })} className="h-10 w-20 bg-card text-base" />
              <span className="text-sm text-muted-foreground">months</span>
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{v.validityMonths == null ? "Done once, valid for good. In-person stages such as T1 to T4 work like this." : "Volunteers are reminded 30 days before it runs out, and need a refresher to keep booking."}</p>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`m-del-${key}`}>Delivery</Label>
        <OptionSelect id={`m-del-${key}`} value={v.delivery} onValueChange={(d) => setV({ ...v, delivery: d })} options={DELIVERY} />
      </div>
      <fieldset className="flex flex-col gap-2 @xl/admin:col-span-2">
        <legend className="mb-2 text-sm font-medium">Required for</legend>
        <div className="flex flex-wrap gap-2">
          {VOLUNTEER_ROLES.map((r) => {
            const on = v.requiredRoles.includes(r);
            return (
              <label key={r} className={cn("flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 font-display text-sm font-semibold transition-colors has-focus-visible:outline-3 has-focus-visible:outline-ring", on ? "border-teal bg-card text-teal-deep" : "border-border bg-card/60 text-muted-foreground hover:text-ink")}>
                <input type="checkbox" className="sr-only" checked={on} onChange={() => setV({ ...v, requiredRoles: on ? v.requiredRoles.filter((x) => x !== r) : [...v.requiredRoles, r] })} />
                {on && <Check className="size-4 text-teal" aria-hidden />}
                {ROLE_SHORT[r]}
              </label>
            );
          })}
        </div>
      </fieldset>
      {online && (
        <>
          <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
            <Label htmlFor={`m-content-${key}`}>What volunteers read</Label>
            <Textarea id={`m-content-${key}`} rows={8} value={v.content} onChange={(e) => setV({ ...v, content: e.target.value })} aria-describedby={`m-content-hint-${key}`} className="bg-card text-base leading-relaxed" placeholder={"Bend your knees, not your back.\n\nTest the weight first."} />
            <p id={`m-content-hint-${key}`} className="text-xs text-muted-foreground">Leave a blank line between points. Each point is shown as a numbered card, and volunteers scroll to the last one before they can confirm.</p>
          </div>
          <fieldset className="flex flex-col gap-2 @xl/admin:col-span-2" aria-describedby={`m-links-hint-${key}`}>
            <legend className="mb-1 text-sm font-medium">Videos and links</legend>
            <p id={`m-links-hint-${key}`} className="-mt-1 mb-1 text-xs text-muted-foreground">Volunteers must open each one before they can confirm. YouTube videos, MPI courses or any https page.</p>
            {v.links.map((l, i) => (
              <div key={l.key} className="grid grid-cols-[1fr_auto] gap-2 rounded-lg border border-border bg-card p-2.5 @2xl/admin:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]">
                <Input aria-label={`Link ${i + 1} label`} value={l.label} onChange={(e) => setLink(l.key, { label: e.target.value })} className="h-10 text-base" placeholder="Video title" />
                <Input aria-label={`Link ${i + 1} address`} type="url" inputMode="url" value={l.url} onChange={(e) => setLink(l.key, { url: e.target.value })} className="col-span-1 row-start-2 h-10 text-base @2xl/admin:row-start-auto" placeholder="https://www.youtube.com/watch?v=" />
                <Button type="button" variant="ghost" size="icon" className="row-span-2 self-center text-muted-foreground hover:text-destructive @2xl/admin:row-span-1" aria-label={`Remove link ${i + 1}`} onClick={() => setV({ ...v, links: v.links.filter((x) => x.key !== l.key) })}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            {v.links.length < 10 && (
              <Button type="button" variant="outline" size="sm" className="h-10 self-start bg-card" onClick={() => setV({ ...v, links: [...v.links, linkRow({ label: "", url: "" })] })}>
                <Link2 className="size-4" /> Add a video or link
              </Button>
            )}
          </fieldset>
        </>
      )}
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor={`m-pre-${key}`}>Comes after</Label>
        <OptionSelect id={`m-pre-${key}`} value={v.prerequisiteId ?? NO_PREREQUISITE} onValueChange={(id) => setV({ ...v, prerequisiteId: id === NO_PREREQUISITE ? null : id })} options={earlier} aria-describedby={`m-pre-hint-${key}`} />
        <p id={`m-pre-hint-${key}`} className="text-xs text-muted-foreground">Stages done in order: volunteers cannot start this one, and it cannot be recorded, until the one before it is done.</p>
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 @xl/admin:col-span-2">
        <Checkbox className="mt-0.5 size-5" checked={v.mandatoryBeforeFirstShift} onCheckedChange={(c) => setV({ ...v, mandatoryBeforeFirstShift: c })} />
        <span className="flex flex-col">
          <span className="text-sm font-semibold text-ink">Mandatory before first shift</span>
          <span className="text-xs text-muted-foreground">New volunteers cannot book until this module is complete.</span>
        </span>
      </label>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 @xl/admin:col-span-2">
        <Checkbox className="mt-0.5 size-5" checked={v.inDevelopment} onCheckedChange={(c) => setV({ ...v, inDevelopment: c })} />
        <span className="flex flex-col">
          <span className="text-sm font-semibold text-ink">Still in development</span>
          <span className="text-xs text-muted-foreground">Volunteers see it as coming soon. It is not required and cannot be completed until you untick this.</span>
        </span>
      </label>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 @xl/admin:col-span-2">
        <Checkbox className="mt-0.5 size-5" checked={v.giveGrace} onCheckedChange={(c) => setV({ ...v, giveGrace: c })} />
        <span className="flex flex-col">
          <span className="text-sm font-semibold text-ink">Give current volunteers 2 months to complete it</span>
          <span className="text-xs text-muted-foreground">Applies when a role newly needs this module. Current volunteers can keep booking in the meantime; new volunteers need it straight away.</span>
        </span>
      </label>
      <div className="flex gap-2 @xl/admin:col-span-2">
        <Button type="submit" size="sm" className="h-10 px-4" disabled={pending}>{pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} {module ? "Save module" : "Add module"}</Button>
        <Button type="button" variant="ghost" size="sm" className="h-10 px-4" onClick={() => { setV(toDraft(initial)); setOpen(false); }}><X className="size-4" /> Cancel</Button>
      </div>
    </form>
  );
}

/** Who can run a session: employees and coordinators. */
export type TrainerOption = { id: string; name: string; coordinator: boolean };

const NO_TRAINER = "none";

function TrainerSelect({ id, value, options, onChange }: { id: string; value: string | null; options: TrainerOption[]; onChange: (trainerId: string | null) => void }) {
  return (
    <OptionSelect
      id={id}
      value={value ?? NO_TRAINER}
      onValueChange={(v) => onChange(v === NO_TRAINER ? null : v)}
      options={[{ value: NO_TRAINER, label: "Not picked yet" }, ...options.map((o) => ({ value: o.id, label: o.coordinator ? `${o.name} (coordinator)` : o.name }))]}
    />
  );
}

export function NewSessionForm({ modules, today, trainers }: { modules: { id: string; name: string }[]; today: string; trainers: TrainerOption[] }) {
  const blank = { moduleId: modules[0]?.id ?? "", date: today, startTime: "12:30", endTime: "13:15", location: "Satisfy warehouse, Rangiora", capacity: 10, notes: "", trainerId: null as string | null };
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(blank);
  const [pending, run] = useTransition();
  const router = useRouter();
  if (!open) return <Button size="lg" onClick={() => setOpen(true)}><CalendarPlus className="size-4" /> Schedule a session</Button>;
  return (
    <form className="grid grid-cols-1 gap-4 rounded-2xl border border-teal/30 bg-card p-4 @xl/admin:grid-cols-2 @4xl/admin:grid-cols-3" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await createSession(v); if (r.ok) { toast.success(r.message); setOpen(false); setV(blank); router.refresh(); } else toast.error(r.error); }); }}>
      <div className="flex flex-col gap-1.5 @4xl/admin:col-span-3">
        <Label htmlFor="s-mod">Module</Label>
        <OptionSelect id="s-mod" value={v.moduleId} onValueChange={(moduleId) => setV({ ...v, moduleId })} options={modules.map((m) => ({ value: m.id, label: m.name }))} />
      </div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="s-date">Date</Label><DatePicker id="s-date" min={today} value={v.date} onChange={(date) => setV({ ...v, date })} /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="s-start">Start</Label><OptionSelect id="s-start" value={v.startTime} onValueChange={(startTime) => setV({ ...v, startTime, endTime: v.endTime > startTime ? v.endTime : TIMES[Math.min(TIMES.length - 1, TIMES.findIndex((t) => t.value === startTime) + 3)].value })} options={TIMES} /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="s-end">End</Label><OptionSelect id="s-end" value={v.endTime} onValueChange={(endTime) => setV({ ...v, endTime })} options={TIMES.filter((t) => t.value > v.startTime)} /></div>
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2"><Label htmlFor="s-loc">Location</Label><Input id="s-loc" value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} className="h-11 text-base" /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="s-cap">Capacity</Label><Input id="s-cap" type="number" min={1} max={60} value={v.capacity} onChange={(e) => setV({ ...v, capacity: Number(e.target.value) })} className="h-11 text-base" /></div>
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2 @4xl/admin:col-span-3">
        <Label htmlFor="s-trainer">Trainer</Label>
        <TrainerSelect id="s-trainer" value={v.trainerId} options={trainers} onChange={(trainerId) => setV({ ...v, trainerId })} />
        <p className="text-xs text-muted-foreground">They are emailed, and sent a push notification if they use the app.</p>
      </div>
      <div className="flex flex-col gap-1.5 @4xl/admin:col-span-3"><Label htmlFor="s-notes">Notes for volunteers</Label><Textarea id="s-notes" rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} className="text-base" /></div>
      <div className="flex gap-2 @4xl/admin:col-span-3">
        <Button type="submit" size="sm" className="h-10" disabled={pending}>{pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Schedule</Button>
        <Button type="button" variant="ghost" size="sm" className="h-10" onClick={() => { setV(blank); setOpen(false); }}><X className="size-4" /> Cancel</Button>
      </div>
    </form>
  );
}

export type SessionValues = { date: string; startTime: string; endTime: string; location: string; capacity: number; notes: string; trainerId: string | null };

/** Changes an upcoming session's time, place, size, trainer or notes. */
export function EditSessionButton({ sessionId, initial, today, booked, trainers }: { sessionId: string; initial: SessionValues; today: string; booked: number; trainers: TrainerOption[] }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const [pending, run] = useTransition();
  const router = useRouter();
  const submit = () =>
    run(async () => {
      const r = await updateSession(sessionId, v);
      if (r.ok) {
        toast.success(r.message);
        setOpen(false);
        router.refresh();
      } else toast.error(r.error);
    });
  return (
    <>
      <Button variant="outline" size="sm" className="h-10" onClick={() => { setV(initial); setOpen(true); }}>
        <Pencil className="size-4" /> Edit session
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Edit session</DialogTitle>
            <DialogDescription>
              {booked === 0 ? "Nobody is booked in yet." : `If the time or place changes, the ${booked === 1 ? "person" : `${booked} people`} booked in will be emailed the new details. Their booking stands.`}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5 sm:col-span-3"><Label htmlFor="e-date">Date</Label><DatePicker id="e-date" min={today} value={v.date} onChange={(date) => setV({ ...v, date })} /></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="e-start">Start</Label><OptionSelect id="e-start" value={v.startTime} onValueChange={(startTime) => setV({ ...v, startTime, endTime: v.endTime > startTime ? v.endTime : TIMES[Math.min(TIMES.length - 1, TIMES.findIndex((t) => t.value === startTime) + 3)].value })} options={TIMES} /></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="e-end">End</Label><OptionSelect id="e-end" value={v.endTime} onValueChange={(endTime) => setV({ ...v, endTime })} options={TIMES.filter((t) => t.value > v.startTime)} /></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="e-cap">Capacity</Label><Input id="e-cap" type="number" min={Math.max(1, booked)} max={60} value={v.capacity} onChange={(e) => setV({ ...v, capacity: Number(e.target.value) })} className="h-11 text-base" /></div>
            <div className="flex flex-col gap-1.5 sm:col-span-3"><Label htmlFor="e-loc">Location</Label><Input id="e-loc" value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} className="h-11 text-base" /></div>
            <div className="flex flex-col gap-1.5 sm:col-span-3"><Label htmlFor="e-trainer">Trainer</Label><TrainerSelect id="e-trainer" value={v.trainerId} options={trainers} onChange={(trainerId) => setV({ ...v, trainerId })} /></div>
            <div className="flex flex-col gap-1.5 sm:col-span-3"><Label htmlFor="e-notes">Notes for volunteers</Label><Textarea id="e-notes" rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} className="text-base" /></div>
          </div>
          <DialogFooter>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={pending} onClick={submit}>{pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" />} Save session</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Cancels an upcoming session, emailing anyone booked in. */
export function CancelSessionButton({ sessionId, label, booked }: { sessionId: string; label: string; booked: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const submit = () =>
    start(async () => {
      const r = await cancelSession(sessionId, { reason });
      if (r.ok) {
        toast.success(r.message);
        setOpen(false);
        router.push("/admin/training?tab=sessions");
        router.refresh();
      } else toast.error(r.error);
    });
  return (
    <>
      <Button variant="outline" size="sm" className="h-10 text-destructive" onClick={() => { setReason(""); setOpen(true); }}>
        <Ban className="size-4" /> Cancel session
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Cancel this session?</DialogTitle>
            <DialogDescription>
              <span className="font-semibold text-ink">{label}.</span>{" "}
              {booked === 0 ? "Nobody is booked in yet. It comes off everyone's training page." : `The ${booked === 1 ? "person" : `${booked} people`} booked in will be emailed straight away, so nobody turns up for it.`}
            </DialogDescription>
          </DialogHeader>
          {booked > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`cancel-session-${sessionId}`}>Reason (optional)</Label>
              <Textarea id={`cancel-session-${sessionId}`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} className="text-base" placeholder="For example, the trainer is unwell" />
              <p className="text-xs text-muted-foreground">Included in the email.</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Keep session</Button>
            <Button variant="destructive" disabled={pending} onClick={submit}>
              {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Ban className="size-4" />} Cancel session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function AttendanceToggle({ rsvpId, attended }: { rsvpId: string; attended: boolean }) {
  return (
    <ToggleActionButton pressed={attended} className="h-9" action={() => markSessionAttendance(rsvpId, !attended)}>
      <Check className="size-4" /> {attended ? "Attended" : "Mark attended"}
    </ToggleActionButton>
  );
}

export function RunRemindersButton() {
  return (
    <ActionButton size="lg" action={() => runRemindersNow()}>
      <Play className="size-4" /> Run reminder check now
    </ActionButton>
  );
}
