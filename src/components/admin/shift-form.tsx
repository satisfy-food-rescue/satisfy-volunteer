"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { HardHat, Loader2, Megaphone, Save, Send, Repeat, Trash2 } from "lucide-react";
import { saveShift, type ShiftFormInput } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SiteImage } from "@/components/shared/site-image";
import { OptionSelect } from "@/components/shared/option-select";
import { TIMES } from "@/components/admin/training-admin-controls";
import { FieldError } from "@/components/admin/field-error";
import type { ShiftKind } from "@/lib/domain";
import type { InductionSource } from "@/lib/harvest-admin";

/** "all 6 volunteers in the harvest pool", "the 1 driver help volunteer". */
export function calloutAudience(holders: number, roleLabel: string, harvest: boolean) {
  const people = holders === 1 ? "volunteer" : "volunteers";
  if (harvest) return `${holders === 1 ? "the" : "all"} ${holders} ${people} in the harvest pool`;
  return `${holders === 1 ? "the" : "all"} ${holders} ${roleLabel.toLowerCase()} ${people}`;
}

export type ShiftFormTemplate = {
  id: string;
  name: string;
  kind: ShiftKind;
  startTime: string;
  endTime: string;
  capacity: number;
  needed: number;
  /** Where it happens when the shift does not say, e.g. the warehouse. */
  defaultLocation: string;
  /** Active volunteers who hold the role: who a callout reaches. */
  holders: number;
  roleLabel: string;
};

type Values = Omit<ShiftFormInput, "publish" | "mapUrl"> & { mapUrl: string };
type Field = keyof ShiftFormInput;
const FIELD_INPUT: Partial<Record<Field, string>> = { date: "sf-date", endTime: "sf-end", title: "sf-title", location: "sf-loc", mapUrl: "sf-map", needed: "sf-needed", capacity: "sf-cap", siteInductionUrl: "sf-induction-url" };

/** Creates or edits a one-off shift. A new shift can be saved as a draft
 *  (coordinators only) or published straight away; publishing can send a
 *  callout to everyone who holds the role. */
export function ShiftForm({
  templates,
  initial,
  status,
  today,
  inductionSources = [],
}: {
  templates: ShiftFormTemplate[];
  initial: Values;
  /** Earlier harvests' site inductions to start from. */
  inductionSources?: InductionSource[];
  /** Null for a new shift. */
  status: "DRAFT" | "SCHEDULED" | null;
  today: string;
}) {
  const [v, setV] = useState<Values>(initial);
  const [pending, start] = useTransition();
  const [submitting, setSubmitting] = useState<"draft" | "publish" | null>(null);
  // A server error about one field shows under that field, not as a toast.
  const [fieldError, setFieldError] = useState<{ field: Field; message: string } | null>(null);
  const router = useRouter();
  const template = templates.find((t) => t.id === v.templateId) ?? templates[0];
  const harvest = template.kind === "HARVEST";
  const published = status === "SCHEDULED";
  const images = v.siteInductionImages ?? [];

  /** Updates values and clears an error shown against any field that changed. */
  const update = (patch: Partial<Values>) => {
    setV({ ...v, ...patch });
    if (fieldError && fieldError.field in patch) setFieldError(null);
  };
  const errorProps = (field: Field) =>
    fieldError?.field === field ? { "aria-invalid": true, "aria-describedby": `${FIELD_INPUT[field]}-error` } : {};
  const errorFor = (field: Field) =>
    fieldError?.field === field && <FieldError id={`${FIELD_INPUT[field]}-error`}>{fieldError.message}</FieldError>;

  const pickTemplate = (id: string) => {
    const t = templates.find((x) => x.id === id)!;
    update({ templateId: id, startTime: t.startTime, endTime: t.endTime, capacity: t.capacity, needed: t.needed, callout: t.kind === "HARVEST" });
  };

  const submit = (publish: boolean) =>
    start(async () => {
      setSubmitting(publish ? "publish" : "draft");
      const r = await saveShift({ ...v, publish });
      setSubmitting(null);
      if (r.ok) {
        setFieldError(null);
        toast.success(r.message);
        router.push(`/admin/roster/${r.id}`);
        router.refresh();
      } else if (r.field && FIELD_INPUT[r.field]) {
        setFieldError({ field: r.field, message: r.error });
        document.getElementById(FIELD_INPUT[r.field]!)?.focus();
      } else toast.error(r.error);
    });

  return (
    <form
      className="grid max-w-3xl grid-cols-1 gap-5 rounded-2xl border border-border bg-card p-5 @xl/admin:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit(true);
      }}
    >
      {status === null ? (
        <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
          <Label htmlFor="sf-type">Shift type</Label>
          <OptionSelect id="sf-type" value={v.templateId} onValueChange={pickTemplate} options={templates.map((t) => ({ value: t.id, label: t.name }))} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground @xl/admin:col-span-2">
          Shift type: <span className="font-semibold text-ink">{template.name}</span>
        </p>
      )}
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor="sf-title">{harvest ? "What's being picked" : "Title (optional)"}</Label>
        <Input id="sf-title" value={v.title} required={harvest} maxLength={80} onChange={(e) => update({ title: e.target.value })} className="h-11 text-base" placeholder={harvest ? "For example, Apple picking at Loburn" : template.name} {...errorProps("title")} />
        {errorFor("title")}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sf-date">Date</Label>
        <DatePicker id="sf-date" min={today} value={v.date} onChange={(date) => update({ date })} />
        {errorFor("date")}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {fieldError?.field === "endTime" && <div className="order-last col-span-2">{errorFor("endTime")}</div>}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sf-start">Start</Label>
          <OptionSelect
            id="sf-start"
            value={v.startTime}
            onValueChange={(startTime) => update({ startTime, endTime: v.endTime > startTime ? v.endTime : TIMES[Math.min(TIMES.length - 1, TIMES.findIndex((t) => t.value === startTime) + 8)].value })}
            options={TIMES}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sf-end">End</Label>
          <OptionSelect id="sf-end" value={v.endTime} onValueChange={(endTime) => update({ endTime })} options={TIMES.filter((t) => t.value > v.startTime)} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor="sf-loc">{harvest ? "Where" : "Location (optional)"}</Label>
        <Input id="sf-loc" value={v.location} required={harvest} maxLength={160} onChange={(e) => update({ location: e.target.value })} className="h-11 text-base" placeholder={harvest ? "Orchard or address" : template.defaultLocation} {...errorProps("location")} />
        {errorFor("location")}
      </div>
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor="sf-map">Map link (optional)</Label>
        <Input id="sf-map" type="url" inputMode="url" value={v.mapUrl} maxLength={500} onChange={(e) => update({ mapUrl: e.target.value.trim() })} className="h-11 text-base" placeholder="https://maps.app.goo.gl/..." aria-describedby="sf-map-hint" {...errorProps("mapUrl")} />
        {errorFor("mapUrl")}
        <p id="sf-map-hint" className="text-xs text-muted-foreground">In Google Maps, tap Share on the place or a dropped pin and paste the link. Volunteers get a Directions button.</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sf-needed">{harvest ? "Pickers needed" : "Minimum crew"}</Label>
        <Input id="sf-needed" type="number" min={1} max={60} value={v.needed} onChange={(e) => update({ needed: Number(e.target.value) })} className="h-11 text-base" {...errorProps("needed")} />
        {errorFor("needed")}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sf-cap">Maximum</Label>
        <Input id="sf-cap" type="number" min={1} max={60} value={v.capacity} onChange={(e) => update({ capacity: Number(e.target.value) })} className="h-11 text-base" {...errorProps("capacity")} />
        {errorFor("capacity")}
      </div>
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor="sf-notes">Details for volunteers</Label>
        <Textarea id="sf-notes" rows={4} maxLength={1000} value={v.notes} onChange={(e) => update({ notes: e.target.value })} aria-describedby="sf-notes-hint" className="text-base" placeholder={harvest ? "Parking, what to bring, who to meet, what's being picked and where it goes" : "Anything volunteers should know"} />
        <p id="sf-notes-hint" className="text-xs text-muted-foreground">Shown on the shift and included in the callout email.</p>
      </div>
      {harvest && (
        <fieldset className="flex min-w-0 flex-col gap-4 rounded-xl border border-border p-4 @xl/admin:col-span-2">
          <legend className="-ml-1 inline-flex items-center gap-1.5 px-1 text-sm font-semibold text-ink"><HardHat className="size-4 text-teal" aria-hidden /> Site induction</legend>
          <p className="-mt-2 text-sm text-muted-foreground">
            Health and safety for this site. Volunteers read it and tick that they accept it before signing up, and can look back at it any time. Changing it asks the people signed up to read it again. Leave it empty if this harvest has none.
          </p>
          {inductionSources.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sf-induction-from">Start from an earlier harvest</Label>
              <OptionSelect
                id="sf-induction-from"
                value=""
                placeholder="Pick a harvest to copy its site induction"
                onValueChange={(id) => {
                  const source = inductionSources.find((x) => x.id === id);
                  if (source) update({ siteInduction: source.siteInduction, siteInductionUrl: source.siteInductionUrl, siteInductionImages: source.siteInductionImages });
                }}
                options={inductionSources.map((x) => ({ value: x.id, label: x.label }))}
              />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sf-induction">What volunteers read</Label>
            <Textarea id="sf-induction" rows={6} maxLength={6000} value={v.siteInduction} onChange={(e) => update({ siteInduction: e.target.value })} className="text-base" placeholder="Hazards on site, where the first aid kit is, ladder rules, sun and water, who to report to" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sf-induction-url">Link to a document (optional)</Label>
            <Input id="sf-induction-url" type="url" inputMode="url" value={v.siteInductionUrl} maxLength={500} onChange={(e) => update({ siteInductionUrl: e.target.value.trim() })} className="h-11 text-base" placeholder="https://docs.google.com/document/d/..." aria-describedby="sf-induction-url-hint" {...errorProps("siteInductionUrl")} />
            {errorFor("siteInductionUrl")}
            <p id="sf-induction-url-hint" className="text-xs text-muted-foreground">A Google Drive document shows inside the app, so it is always the latest version.</p>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-ink">Photos and maps</p>
            {images.length > 0 && (
              <ul className="grid grid-cols-2 gap-3 @xl/admin:grid-cols-3">
                {images.map((i) => (
                  <li key={i.id} className="flex flex-col gap-1.5">
                    <SiteImage image={i} alt={i.caption || i.label} className="aspect-[4/3] w-full rounded-lg border border-border bg-muted object-contain" />
                    <p className="text-xs text-ink-soft">{i.caption || i.label}</p>
                    <Button type="button" variant="ghost" size="sm" className="h-9 self-start text-muted-foreground hover:text-status-bad" onClick={() => update({ siteInductionImages: images.filter((x) => x.id !== i.id) })}>
                      <Trash2 className="size-4" aria-hidden /> Remove<span className="sr-only"> {i.caption || i.label}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm text-muted-foreground">
              Add them on the harvest&apos;s{" "}
              {v.id ? <Link href={`/admin/roster/${v.id}/site-form`} className="font-semibold text-teal hover:underline">site form</Link> : "site form once this is saved"}
              , so they print with it, then use the form for the site induction.
            </p>
          </div>
        </fieldset>
      )}
      {!published && !harvest && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground @xl/admin:col-span-2">
          <Repeat className="mt-0.5 size-4 shrink-0 text-teal" aria-hidden />
          Volunteers whose regular slot is this shift type on that weekday are put on it when it is published, unless they are away or already on a shift that day.
        </p>
      )}
      {!published && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-teal-tint-soft p-4 @xl/admin:col-span-2">
          <Checkbox className="mt-0.5 size-5" checked={v.callout} onCheckedChange={(c) => update({ callout: c })} />
          <span className="flex flex-col gap-0.5">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink"><Megaphone className="size-4 text-teal" aria-hidden /> Send a callout when it&apos;s published</span>
            <span className="text-sm text-muted-foreground">
              Emails and notifies {calloutAudience(template.holders, template.roleLabel, harvest)}, with a Sign up button.
            </span>
          </span>
        </label>
      )}
      <div className="flex flex-wrap gap-2 @xl/admin:col-span-2">
        {published ? (
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save changes
          </Button>
        ) : (
          <>
            <Button type="submit" size="lg" disabled={pending}>
              {submitting === "publish" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Publish{v.callout ? " and send callout" : ""}
            </Button>
            <Button type="button" variant="outline" size="lg" disabled={pending} onClick={() => submit(false)}>
              {submitting === "draft" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save as draft
            </Button>
          </>
        )}
        <Button type="button" variant="ghost" size="lg" disabled={pending} onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
