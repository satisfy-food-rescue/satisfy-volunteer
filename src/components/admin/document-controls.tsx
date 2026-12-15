"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, Check, FilePlus2, Loader2, Pencil, Send, X } from "lucide-react";
import { linkKind } from "@satisfy/core/documents";
import { publishDocumentVersion, saveDocument, setDocumentArchived } from "@/app/admin/document-actions";
import type { DocumentInput } from "@/lib/document-admin";
import { useAction } from "@/components/admin/volunteer-admin-controls";
import { ActionButton } from "@/components/app/action-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RESOURCE_KINDS, RESOURCE_SECTION, ROLE_SHORT, VOLUNTEER_ROLE_CHOICES, type DocumentAcceptance, type DocumentKind } from "@/lib/domain";
import { addDays, addMonths, todayISO } from "@/lib/dates";
import { GRACE_MONTHS } from "@/lib/training";
import { cn } from "@/lib/utils";

const Spinner = () => <Loader2 className="size-4 animate-spin" aria-hidden />;

/** How volunteers accept a document: an agreement is signed, or read and
 *  understood, during induction; a resource is never ticked. */
export type DocumentAccept = "resource" | "sign" | "read";

export type DocumentForm = Omit<DocumentInput, "notify" | "acceptance"> & { acceptance: DocumentAcceptance };

const RESOURCE_PLACEHOLDER: Record<DocumentKind, string> = {
  AGREEMENT: "",
  HEALTH_SAFETY: "For example, Emergency procedures at the warehouse",
  POLICY: "For example, Privacy Policy",
  GUIDE: "For example, How to book and swap shifts (video)",
  OTHER: "For example, Annual Report 2025",
};

const blank = (kind: DocumentKind): DocumentForm => ({ id: null, kind, acceptance: "SIGN", title: "", summary: "", url: "", body: "", roles: kind === "AGREEMENT" ? [...VOLUNTEER_ROLE_CHOICES] : [] });

const ACCEPTANCE_OPTIONS: { value: DocumentAcceptance; label: string; hint: string }[] = [
  { value: "SIGN", label: "Signed", hint: "\u201cI have read it and agree to it\u201d, like the volunteer agreement." },
  { value: "READ", label: "Read and understood", hint: "\u201cI have read and understood it\u201d, not signed, like the job description." },
];

/** What a resource's link does once volunteers open it. */
function linkHint(url: string, agreement: boolean): { text: string; warn: boolean } {
  const drive = "In Drive, share it as Anyone with the link: Viewer.";
  if (!url) {
    return agreement
      ? { text: `Volunteers see the document inside the app, always the latest from Drive. ${drive}`, warn: false }
      : { text: `A Google Drive file or Google Doc, or a YouTube, Vimeo or Loom video, shows inside the app. Any other https page, such as one on Satisfy's website, opens in a new tab. ${drive}`, warn: false };
  }
  const kind = linkKind(url);
  if (kind === "DOCUMENT") return { text: `Shown inside the app, always the latest from Drive. ${drive}`, warn: false };
  if (agreement) return { text: "This link opens in a new tab rather than inside the app. A Google Drive file or Google Doc can be shown inside the app.", warn: true };
  if (kind === "VIDEO") return { text: "The video plays inside the app. Unlisted videos work too.", warn: false };
  return { text: "This page opens in a new tab.", warn: false };
}

/** Adds an agreement or a resource, or edits one. Editing an agreement
 *  changes nothing for volunteers until a new version is published; a
 *  resource changes straight away. */
export function DocumentEditor({ document, kind }: { document?: DocumentForm; kind: DocumentKind }) {
  const initial = document ?? blank(kind);
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const agreement = v.kind === "AGREEMENT";
  // Telling everyone about a new resource is the usual thing; an agreement
  // blocks bookings, so that is a deliberate choice.
  const [notify, setNotify] = useState(!agreement);
  const [pending, run] = useAction();
  const key = v.id ?? `new-${kind}`;
  const hint = linkHint(v.url, agreement);

  if (!open) {
    return document ? (
      <Button variant="outline" size="sm" className="h-9" onClick={() => { setV(initial); setOpen(true); }}>
        <Pencil className="size-4" aria-hidden /> Edit
      </Button>
    ) : (
      <Button size="lg" variant={kind === "AGREEMENT" ? "default" : "outline"} onClick={() => { setV(initial); setNotify(kind !== "AGREEMENT"); setOpen(true); }}>
        <FilePlus2 className="size-4" aria-hidden /> {kind === "AGREEMENT" ? "Add an agreement" : "Add a resource"}
      </Button>
    );
  }

  return (
    <form
      className={cn("grid w-full basis-full gap-x-4 gap-y-5 rounded-xl border border-teal/25 bg-teal-tint-soft p-4 @xl/admin:grid-cols-2", document && "order-first mb-1")}
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveDocument({ ...v, notify: !document && notify }), () => setOpen(false));
      }}
    >
      {!document && <h3 className="text-xl text-ink @xl/admin:col-span-2">{agreement ? "New agreement" : "New resource"}</h3>}
      {!agreement && (
        <fieldset className="flex flex-col gap-2 @xl/admin:col-span-2">
          <legend className="mb-2 text-sm font-medium">Section</legend>
          <div className="grid gap-2 @xl/admin:grid-cols-2 @5xl/admin:grid-cols-4">
            {RESOURCE_KINDS.map((k) => (
              <label key={k} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-3 has-focus-visible:outline-3 has-focus-visible:outline-ring", v.kind === k ? "border-teal" : "border-border")}>
                <input type="radio" name={`d-kind-${key}`} className="mt-1 size-4 accent-teal" checked={v.kind === k} onChange={() => setV({ ...v, kind: k })} />
                <span className="flex flex-col">
                  <span className="text-sm font-semibold text-ink">{RESOURCE_SECTION[k].title}</span>
                  <span className="text-xs text-muted-foreground">{RESOURCE_SECTION[k].hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor={`d-title-${key}`}>Title</Label>
        <Input id={`d-title-${key}`} required value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className="h-11 bg-card text-base" placeholder={agreement ? "For example, Volunteer Agreement or Volunteer Job Description" : RESOURCE_PLACEHOLDER[v.kind]} />
      </div>
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor={`d-sum-${key}`}>Summary</Label>
        <Input id={`d-sum-${key}`} required value={v.summary} onChange={(e) => setV({ ...v, summary: e.target.value })} className="h-11 bg-card text-base" placeholder="One line shown in the list" />
      </div>
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor={`d-url-${key}`}>{agreement ? "Google Drive link" : "Link"}</Label>
        <Input id={`d-url-${key}`} type="url" inputMode="url" value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} aria-describedby={`d-url-hint-${key}`} className="h-11 bg-card text-base" placeholder={agreement || v.kind === "POLICY" || v.kind === "HEALTH_SAFETY" ? "https://drive.google.com/file/d/..." : v.kind === "GUIDE" ? "https://www.youtube.com/watch?v=..." : "https://..."} />
        <p id={`d-url-hint-${key}`} className={cn("text-xs", hint.warn ? "text-status-warn" : "text-muted-foreground")}>{hint.text}</p>
      </div>
      <div className="flex flex-col gap-1.5 @xl/admin:col-span-2">
        <Label htmlFor={`d-body-${key}`}>Words shown with it <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Textarea id={`d-body-${key}`} rows={4} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} className="bg-card text-base leading-relaxed" placeholder={agreement ? "The key points, or the whole agreement if it is not in Drive." : "A short introduction, or all of it if there is no link."} />
      </div>
      {agreement && (
        <fieldset className="flex flex-col gap-2 @xl/admin:col-span-2">
          <legend className="mb-2 text-sm font-medium">Volunteers tick to say</legend>
          <div className="grid gap-2 @xl/admin:grid-cols-2">
            {ACCEPTANCE_OPTIONS.map((o) => (
              <label key={o.value} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-3 has-focus-visible:outline-3 has-focus-visible:outline-ring", v.acceptance === o.value ? "border-teal" : "border-border")}>
                <input type="radio" name={`d-acc-${key}`} className="mt-1 size-4 accent-teal" checked={v.acceptance === o.value} onChange={() => setV({ ...v, acceptance: o.value })} />
                <span className="flex flex-col">
                  <span className="text-sm font-semibold text-ink">{o.label}</span>
                  <span className="text-xs text-muted-foreground">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset className="flex flex-col gap-2 @xl/admin:col-span-2">
        <legend className="mb-2 text-sm font-medium">{agreement ? (v.acceptance === "READ" ? "Read by" : "Signed by") : "For"}</legend>
        <div className="flex flex-wrap gap-2">
          {VOLUNTEER_ROLE_CHOICES.map((r) => {
            const on = v.roles.includes(r);
            return (
              <label key={r} className={cn("flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 font-display text-sm font-semibold transition-colors has-focus-visible:outline-3 has-focus-visible:outline-ring", on ? "border-teal bg-card text-teal-deep" : "border-border bg-card/60 text-muted-foreground hover:text-ink")}>
                <input type="checkbox" className="sr-only" checked={on} onChange={() => setV({ ...v, roles: on ? v.roles.filter((x) => x !== r) : VOLUNTEER_ROLE_CHOICES.filter((x) => x === r || v.roles.includes(x)) })} />
                {on && <Check className="size-4 text-teal" aria-hidden />}
                {ROLE_SHORT[r]}
              </label>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">{agreement ? `Volunteers with any of these roles ${v.acceptance === "READ" ? "read" : "sign"} it before training or booking.` : "Leave them all off for something every volunteer sees. Employees always see it."}</p>
      </fieldset>
      {!document && (
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 @xl/admin:col-span-2">
          <Checkbox className="mt-0.5 size-5" checked={notify} onCheckedChange={setNotify} />
          <span className="flex flex-col">
            <span className="text-sm font-semibold text-ink">{agreement ? "Email and notify volunteers now" : "Let people know"}</span>
            <span className="text-xs text-muted-foreground">{agreement ? `Everyone it is for is asked to ${v.acceptance === "READ" ? "read" : "sign"} it. Until they do, they cannot book new shifts.` : "Everyone it is for gets a push on their phone, or an email if they do not have the app, saying it is in Resources."}</span>
          </span>
        </label>
      )}
      {!document && agreement && !notify && <p className="text-sm text-status-warn @xl/admin:col-span-2">Volunteers with these roles will need to {v.acceptance === "READ" ? "read" : "sign"} it before their next booking, even without an email.</p>}
      <div className="flex gap-2 @xl/admin:col-span-2">
        <Button type="submit" size="sm" className="h-10 px-4" disabled={pending}>{pending ? <Spinner /> : <Check className="size-4" aria-hidden />} {document ? "Save" : agreement ? "Add agreement" : "Add resource"}</Button>
        <Button type="button" variant="ghost" size="sm" className="h-10 px-4" onClick={() => { setV(initial); setOpen(false); }}><X className="size-4" aria-hidden /> Cancel</Button>
      </div>
    </form>
  );
}

/** A new version of an agreement: volunteers sign or read it again, before
 *  their next booking or, with a grace period, by a date. */
export function PublishVersionButton({ id, title, accept, nextVersion, audience }: { id: string; title: string; accept: "sign" | "read"; nextVersion: number; audience: number }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(true);
  const [grace, setGrace] = useState(true);
  const [until, setUntil] = useState("");
  const [pending, run] = useAction();
  const today = todayISO();
  const verb = accept === "read" ? "read" : "sign";
  return (
    <>
      <Button size="sm" className="h-9" onClick={() => { setNote(""); setNotify(true); setGrace(true); setUntil(addMonths(todayISO(), GRACE_MONTHS)); setOpen(true); }}>
        <Send className="size-4" aria-hidden /> Publish a new version
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Publish version {nextVersion} of the {title}?</DialogTitle>
            <DialogDescription>
              {`Do this once the new wording is final in Drive. All ${audience} volunteers it is for ${verb} it again.`}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`pub-note-${id}`}>What changed <span className="font-normal text-muted-foreground">(shown to volunteers)</span></Label>
              <Textarea id={`pub-note-${id}`} rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="text-base" placeholder="For example, Now covers photos taken at harvests." />
            </div>
            <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
              <label className="flex cursor-pointer items-start gap-3">
                <Checkbox className="mt-0.5 size-5" checked={grace} onCheckedChange={setGrace} />
                <span className="flex flex-col">
                  <span className="text-sm font-semibold text-ink">Give current volunteers a grace period</span>
                  <span className="text-xs text-muted-foreground">{grace ? `Volunteers who accepted an earlier version keep booking shifts until the date below, then need to ${verb} it before their next booking. Anyone new ${verb}s it before their first.` : `Everyone ${verb}s it before their next booking.`}</span>
                </span>
              </label>
              {grace && (
                <div className="flex flex-col gap-1.5 pl-8">
                  <Label htmlFor={`pub-until-${id}`}>{verb === "read" ? "Read" : "Signed"} by</Label>
                  <Input id={`pub-until-${id}`} type="date" required min={addDays(today, 1)} value={until} onChange={(e) => setUntil(e.target.value)} className="h-11 w-auto self-start text-base" />
                </div>
              )}
            </div>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
              <Checkbox className="mt-0.5 size-5" checked={notify} onCheckedChange={setNotify} />
              <span className="flex flex-col">
                <span className="text-sm font-semibold text-ink">Email and notify volunteers</span>
                <span className="text-xs text-muted-foreground">An email, and a push to anyone with the app. Without it, they see it next time they open the app.</span>
              </span>
            </label>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={pending || (grace && !until)} onClick={() => run(() => publishDocumentVersion({ id, note, notify, graceUntil: grace ? until : null }), () => setOpen(false))}>
              {pending ? <Spinner /> : <Send className="size-4" aria-hidden />} Publish version {nextVersion}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ArchiveDocumentButton({ id, title, archived, accept }: { id: string; title: string; archived: boolean; accept: DocumentAccept }) {
  return archived ? (
    <ActionButton variant="outline" size="sm" className="h-9" action={() => setDocumentArchived(id, false)}>
      <ArchiveRestore className="size-4" aria-hidden /> Restore
    </ActionButton>
  ) : (
    <ActionButton
      variant="ghost"
      size="sm"
      className="h-9 text-muted-foreground"
      action={() => setDocumentArchived(id, true)}
      confirm={{
        title: `Archive the ${title}?`,
        description: accept === "sign" ? "Volunteers stop seeing it and no longer need to sign it. The record of who signed it is kept." : accept === "read" ? "Volunteers stop seeing it and no longer need to read it. The record of who read it is kept." : "Volunteers stop seeing it under Resources.",
        confirmLabel: "Archive",
        cancelLabel: "Keep it",
      }}
    >
      <Archive className="size-4" aria-hidden /> Archive
    </ActionButton>
  );
}
