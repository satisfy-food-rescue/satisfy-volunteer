"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, Loader2, Plus, Printer, Save, Trash2 } from "lucide-react";
import { copySiteForm, saveSiteForm } from "@/app/admin/actions";
import type { SiteFormData } from "@/lib/site-forms";
import {
  CONTACTS_CHECK_KEY,
  SITE_CONTACT_FIELDS,
  SITE_FORM_CHECKS,
  SITE_FORM_CHECK_LABEL,
  SITE_FORM_SECTIONS,
  emptyContact,
  siteFormProgress,
  siteInductionUpdate,
  takesSiteImages,
  type GlossaryEntry,
  type SiteContact,
  type SiteFormAnswer,
  type SiteFormCheck,
  type SiteFormImage,
  type SiteInductionImage,
} from "@satisfy/core/site-form";
import { SITE_FORM_STATUSES, SITE_FORM_STATUS_LABEL, type SiteFormStatus } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SiteFormImages, useImageUploads } from "@/components/admin/site-form-images";
import { SiteFormPrint } from "@/components/admin/site-form-print";
import { OptionSelect } from "@/components/shared/option-select";
import { cn } from "@/lib/utils";

const EMPTY_ANSWER: SiteFormAnswer = { value: "", check: "PENDING" };
const STATUS_OPTIONS = SITE_FORM_STATUSES.map((s) => ({ value: s, label: SITE_FORM_STATUS_LABEL[s] }));
const CHECK_TONE: Record<SiteFormCheck, string> = {
  PENDING: "border-teal bg-teal-tint text-teal-deep",
  COMPLETED: "border-green bg-green-tint text-green-deep",
  NA: "border-ink-soft bg-muted text-ink",
};

type Form = Omit<SiteFormData, "updatedLabel" | "status"> & { status: SiteFormStatus };

/** Satisfy's site induction template as a form: the site's details, key
 *  people, each question with its Pending / Completed / N/A tick, and a
 *  glossary. Saving keeps it with the harvest; it can also become the
 *  harvest's site induction words for volunteers. */
export function SiteFormEditor({
  shiftId,
  harvest,
  initial,
  earlier,
  currentInduction,
  canUpdateInduction,
  signedUp,
}: {
  shiftId: string;
  /** The harvest and its day, for the printed form. */
  harvest: string;
  initial: SiteFormData;
  earlier: { shiftId: string; label: string }[];
  currentInduction: { words: string; images: SiteInductionImage[] };
  canUpdateInduction: boolean;
  signedUp: number;
}) {
  const start = (d: SiteFormData): Form => ({ ...d, status: d.status ?? "DRAFT", contacts: d.contacts.length ? d.contacts : [emptyContact()] });
  const [form, setForm] = useState<Form>(() => start(initial));
  const [saved, setSaved] = useState(() => JSON.stringify(start(initial)));
  const [useForInduction, setUseForInduction] = useState(false);
  const [copyFrom, setCopyFrom] = useState(earlier[0]?.shiftId ?? "");
  const [confirmCopy, setConfirmCopy] = useState(false);
  const [pending, run] = useTransition();
  const router = useRouter();

  const dirty = JSON.stringify(form) !== saved;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const progress = siteFormProgress(form.answers);
  const inductionChanges = useMemo(() => siteInductionUpdate(form, currentInduction)?.changed ?? false, [form, currentInduction]);
  const started = initial.status !== null || Object.values(form.answers).some((a) => a.value) || form.contacts.some((c) => c.name) || form.images.length > 0;

  const answer = (key: string) => form.answers[key] ?? EMPTY_ANSWER;
  const setAnswer = (key: string, patch: Partial<SiteFormAnswer>) =>
    setForm((f) => {
      const next = { ...(f.answers[key] ?? EMPTY_ANSWER), ...patch };
      // Writing an answer to a question still pending is the usual way to
      // complete it, so the tick follows unless it was set by hand.
      if (patch.value !== undefined && patch.check === undefined && (f.answers[key]?.check ?? "PENDING") === "PENDING" && patch.value.trim()) next.check = "COMPLETED";
      return { ...f, answers: { ...f.answers, [key]: next } };
    });
  const setContact = (i: number, key: keyof SiteContact, value: string) => setForm((f) => ({ ...f, contacts: f.contacts.map((c, j) => (j === i ? { ...c, [key]: value } : c)) }));
  const setGlossary = (i: number, key: keyof GlossaryEntry, value: string) => setForm((f) => ({ ...f, glossary: f.glossary.map((g, j) => (j === i ? { ...g, [key]: value } : g)) }));

  const setImages = (change: (images: SiteFormImage[]) => SiteFormImage[]) => setForm((f) => ({ ...f, images: change(f.images) }));
  const uploads = useImageUploads(form.images.length, (field, image) =>
    setForm((f) => {
      const a = f.answers[field] ?? EMPTY_ANSWER;
      // A photo or map answers the question as writing does.
      return { ...f, images: [...f.images, { ...image, field, caption: "" }], answers: a.check === "PENDING" ? { ...f.answers, [field]: { ...a, check: "COMPLETED" } } : f.answers };
    }),
  );

  /** Prints once every image has loaded. The page's title is what browsers
   *  name the PDF. */
  const print = async () => {
    await Promise.allSettled([...document.querySelectorAll<HTMLImageElement>("[data-site-form-print] img")].map((img) => img.decode()));
    const title = document.title;
    document.title = `Site form - ${form.siteName || harvest}`;
    window.addEventListener("afterprint", () => (document.title = title), { once: true });
    window.print();
  };

  const save = () =>
    run(async () => {
      const r = await saveSiteForm(shiftId, { ...form, useForInduction: useForInduction && inductionChanges });
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Saved.");
      setSaved(JSON.stringify(form));
      setUseForInduction(false);
      router.refresh();
    });

  const copy = () =>
    run(async () => {
      const r = await copySiteForm(copyFrom);
      setConfirmCopy(false);
      if (!r.ok) return void toast.error(r.error);
      setForm({ ...start(r.form), status: "DRAFT" });
      toast.success("Copied. Check each answer for this visit, then save.");
    });

  return (
    <>
    <SiteFormPrint form={form} harvest={harvest} />
    <form
      className="flex flex-col gap-6 print:hidden"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {earlier.length > 0 && (
        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-dashed border-border bg-card p-4 print:hidden">
          <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1.5">
            <Label htmlFor="sf-copy">Start from an earlier form</Label>
            <OptionSelect id="sf-copy" value={copyFrom} onValueChange={setCopyFrom} options={earlier.map((f) => ({ value: f.shiftId, label: f.label }))} />
          </div>
          <Button type="button" variant="outline" className="h-11" disabled={pending || !copyFrom} onClick={() => (started ? setConfirmCopy(true) : copy())}>
            <Copy className="size-4" aria-hidden /> Copy answers
          </Button>
        </div>
      )}

      <section aria-labelledby="sf-site-h" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 @3xl/admin:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="sf-site-h" className="text-xl text-ink">The site</h2>
          {initial.updatedLabel && <p className="text-xs text-muted-foreground">{initial.updatedLabel}</p>}
        </div>
        <div className="grid gap-4 @2xl/admin:grid-cols-2">
          <div className="flex flex-col gap-1.5 @2xl/admin:col-span-2">
            <Label htmlFor="sf-name">Site name</Label>
            <Input id="sf-name" value={form.siteName} onChange={(e) => setForm({ ...form, siteName: e.target.value })} className="h-11 text-base" placeholder="e.g. Te Mata orchard, Havelock North" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sf-date">Date of site visit</Label>
            <Input id="sf-date" type="date" value={form.visitedOn ?? ""} onChange={(e) => setForm({ ...form, visitedOn: e.target.value || null })} className="h-11 text-base" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sf-status">Status</Label>
            <OptionSelect id="sf-status" value={form.status} onValueChange={(s) => setForm({ ...form, status: s })} options={STATUS_OPTIONS} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sf-completed">Completed by</Label>
            <Input id="sf-completed" value={form.completedBy} onChange={(e) => setForm({ ...form, completedBy: e.target.value })} className="h-11 text-base" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sf-reviewed">Reviewed by</Label>
            <Input id="sf-reviewed" value={form.reviewedBy} onChange={(e) => setForm({ ...form, reviewedBy: e.target.value })} className="h-11 text-base" />
          </div>
        </div>
      </section>

      <section aria-labelledby="sf-people-h" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 @3xl/admin:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="sf-people-h" className="text-xl text-ink">Key people on site</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">First aid, the health and safety rep, the owner or manager: anyone Satisfy may need on the day.</p>
          </div>
          <CheckPicker name={CONTACTS_CHECK_KEY} label="Key people on site" value={answer(CONTACTS_CHECK_KEY).check} onChange={(check) => setAnswer(CONTACTS_CHECK_KEY, { check })} />
        </div>
        <ol className="flex flex-col gap-4">
          {form.contacts.map((c, i) => (
            <li key={i} className="flex flex-col gap-3 rounded-xl border border-border p-3 @3xl/admin:p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-xs font-bold uppercase tracking-wide text-muted-foreground">Person {i + 1}</p>
                {form.contacts.length > 1 && (
                  <Button type="button" variant="ghost" size="sm" className="h-9 text-muted-foreground hover:text-status-bad print:hidden" onClick={() => setForm({ ...form, contacts: form.contacts.filter((_, j) => j !== i) })}>
                    <Trash2 className="size-4" aria-hidden /> Remove<span className="sr-only"> person {i + 1}</span>
                  </Button>
                )}
              </div>
              <div className="grid gap-3 @2xl/admin:grid-cols-2">
                {SITE_CONTACT_FIELDS.map((f) => (
                  <div key={f.key} className={cn("flex flex-col gap-1.5", f.key === "description" && "@2xl/admin:col-span-2")}>
                    <Label htmlFor={`sf-c${i}-${f.key}`}>{f.label}</Label>
                    <Input id={`sf-c${i}-${f.key}`} value={c[f.key]} onChange={(e) => setContact(i, f.key, e.target.value)} className="h-11 text-base" aria-describedby={i === 0 ? `sf-c-${f.key}-hint` : undefined} />
                    {i === 0 && <p id={`sf-c-${f.key}-hint`} className="text-xs text-muted-foreground">{f.guidance}</p>}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ol>
        <Button type="button" variant="outline" className="h-11 self-start print:hidden" onClick={() => setForm({ ...form, contacts: [...form.contacts, emptyContact()] })}>
          <Plus className="size-4" aria-hidden /> Add a person
        </Button>
      </section>

      {SITE_FORM_SECTIONS.map((section) => (
        <section key={section.key} aria-labelledby={`sf-${section.key}-h`} className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 @3xl/admin:p-5">
          <div>
            <h2 id={`sf-${section.key}-h`} className="text-xl text-ink">{section.title}</h2>
            {section.hint && <p className="mt-0.5 text-sm text-muted-foreground">{section.hint}</p>}
          </div>
          <div className="flex flex-col divide-y divide-border">
            {section.fields.map((f) => {
              const a = answer(f.key);
              return (
                <div key={f.key} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0" {...(a.check !== "NA" && takesSiteImages(f.key) ? uploads.dropProps(f.key) : {})}>
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                    <div className="min-w-0 flex-1 basis-56">
                      <Label htmlFor={`sf-${f.key}`} className="text-base">{f.label}</Label>
                      <p id={`sf-${f.key}-hint`} className="text-sm text-muted-foreground">{f.guidance}</p>
                    </div>
                    <CheckPicker name={f.key} label={f.label} value={a.check} onChange={(check) => setAnswer(f.key, { check })} />
                  </div>
                  <Textarea
                    id={`sf-${f.key}`}
                    rows={a.value.length > 160 ? 4 : 2}
                    value={a.value}
                    onChange={(e) => setAnswer(f.key, { value: e.target.value })}
                    aria-describedby={`sf-${f.key}-hint`}
                    disabled={a.check === "NA"}
                    placeholder={a.check === "NA" ? "Not applicable on this site" : undefined}
                    className="text-base"
                  />
                  {takesSiteImages(f.key) && (
                    <SiteFormImages field={f.key} label={f.label} images={form.images.filter((i) => i.field === f.key)} onChange={setImages} uploads={uploads} disabled={a.check === "NA"} />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <section aria-labelledby="sf-glossary-h" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 @3xl/admin:p-5">
        <div>
          <h2 id="sf-glossary-h" className="text-xl text-ink">Glossary</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Any jargon or acronyms used above, and what they mean.</p>
        </div>
        {form.glossary.length > 0 && (
          <ul className="flex flex-col gap-3">
            {form.glossary.map((g, i) => (
              <li key={i} className="grid items-start gap-2 @2xl/admin:grid-cols-[12rem_1fr_auto]">
                <Input aria-label={`Term ${i + 1}`} placeholder="Term" value={g.term} onChange={(e) => setGlossary(i, "term", e.target.value)} className="h-11 text-base" />
                <Input aria-label={`Meaning of term ${i + 1}`} placeholder="What it means" value={g.meaning} onChange={(e) => setGlossary(i, "meaning", e.target.value)} className="h-11 text-base" />
                <Button type="button" variant="ghost" size="icon" className="size-11 text-muted-foreground hover:text-status-bad print:hidden" aria-label={`Remove term ${i + 1}`} onClick={() => setForm({ ...form, glossary: form.glossary.filter((_, j) => j !== i) })}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Button type="button" variant="outline" className="h-11 self-start print:hidden" onClick={() => setForm({ ...form, glossary: [...form.glossary, { term: "", meaning: "" }] })}>
          <Plus className="size-4" aria-hidden /> Add a term
        </Button>
      </section>

      {/* Stays in reach while the long form scrolls. */}
      <div className="sticky bottom-0 z-10 -mx-1 flex flex-col gap-3 rounded-t-2xl border border-b-0 border-border bg-card/95 p-4 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.18)] backdrop-blur print:hidden">
        {canUpdateInduction && inductionChanges && (
          <label className="flex cursor-pointer items-start gap-3">
            <Checkbox checked={useForInduction} onCheckedChange={(c) => setUseForInduction(c === true)} className="mt-0.5" />
            <span className="text-sm">
              <span className="block font-semibold text-ink">Use it for the harvest&apos;s site induction</span>
              {/* On a phone the bar has to stay small, so this waits for the tick. */}
              <span className={cn("text-muted-foreground @2xl/admin:block", useForInduction ? "block" : "hidden")}>
                Volunteers read who to look for, the facilities, hazards, what to bring and the emergency steps before they sign up.
                {form.images.length > 0 ? " The images under those questions go with it." : ""}
                {currentInduction.words || currentInduction.images.length > 0 ? " It replaces what is there now." : ""}
                {signedUp > 0 ? ` The ${signedUp} signed up will be asked to read it again.` : ""}
              </span>
            </span>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 basis-full text-sm @2xl/admin:basis-0 text-ink-soft tabular" aria-live="polite">
            <span className="font-semibold text-ink">{progress.done} of {progress.total}</span> ticked Completed or N/A{dirty ? " · unsaved changes" : ""}
          </p>
          <Button type="button" variant="ghost" className="h-11 flex-1 @2xl/admin:flex-none" onClick={print} disabled={uploads.busy}>
            <Printer className="size-4" aria-hidden />
            <span className="@2xl/admin:hidden">Print or PDF</span>
            <span className="hidden @2xl/admin:inline">Print or save as PDF</span>
          </Button>
          <Button type="submit" className="h-11 flex-1 px-5 @2xl/admin:flex-none" disabled={pending || uploads.busy}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />} Save form
          </Button>
        </div>
      </div>

      <Dialog open={confirmCopy} onOpenChange={setConfirmCopy}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Replace what is here?</DialogTitle>
            <DialogDescription>The answers, images, people and glossary from {earlier.find((f) => f.shiftId === copyFrom)?.label ?? "that form"} replace what is in this form now. Nothing is saved until you save.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setConfirmCopy(false)}>Keep this form</Button>
            <Button className="h-11" disabled={pending} onClick={copy}>
              {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Copy className="size-4" aria-hidden />} Copy answers
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
    </>
  );
}

/** The template's Pending / Completed / N/A tick, as three radio pills. */
function CheckPicker({ name, label, value, onChange }: { name: string; label: string; value: SiteFormCheck; onChange: (check: SiteFormCheck) => void }) {
  return (
    <div role="radiogroup" aria-label={`${label}: progress`} className="flex shrink-0 gap-1">
      {SITE_FORM_CHECKS.map((c) => {
        const on = value === c;
        return (
          <label key={c} className={cn("flex h-9 cursor-pointer items-center gap-1 rounded-full border px-3 text-sm font-semibold transition-colors has-focus-visible:outline-3 has-focus-visible:outline-ring", on ? CHECK_TONE[c] : "border-border bg-card text-muted-foreground hover:text-ink")}>
            <input type="radio" className="sr-only" name={`check-${name}`} checked={on} onChange={() => onChange(c)} />
            {on && <Check className="size-3.5" aria-hidden />}
            {SITE_FORM_CHECK_LABEL[c]}
          </label>
        );
      })}
    </div>
  );
}
