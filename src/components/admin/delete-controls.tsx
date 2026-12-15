"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";
import { deleteApplication, deletePerson } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAction } from "./volunteer-admin-controls";

const Spinner = () => <Loader2 className="size-4 animate-spin" aria-hidden />;

/** Deleting someone for good. It cannot be undone, so the coordinator types
 *  the name, and is pointed at Deactivate, which usually fits better. */
export function DeletePersonButton({ person, listHref }: { person: { id: string; firstName: string; name: string; active: boolean }; listHref: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const id = useId();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await deletePerson(person.id, typed);
      if (!r.ok) return setError(r.error);
      toast.success(r.message);
      // Their page is gone, so never refresh it or leave it in history.
      router.replace(listHref);
    });
  };
  return (
    <div className="border-t border-border pt-3">
      <Button variant="ghost" className="-ml-3 h-11 px-3 text-muted-foreground hover:text-status-bad" onClick={() => { setTyped(""); setError(null); setOpen(true); }}>
        <Trash2 className="size-4" aria-hidden /> Delete permanently
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={submit} className="contents">
            <DialogHeader>
              <DialogTitle className="text-xl text-ink">Delete {person.name} permanently?</DialogTitle>
              <DialogDescription>
                This removes {person.firstName}&apos;s account and everything recorded about them: shifts, hours, training, agreements, checks, notes, messages and their application. Past shifts and reports will no longer count them. It cannot be undone.
              </DialogDescription>
            </DialogHeader>
            {person.active && (
              <p className="rounded-xl bg-status-info-bg px-3 py-2 text-sm text-status-info">If {person.firstName} has only stopped for now, deactivate them instead. That keeps their record and lets them come back.</p>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={id}><span>Type <span className="font-bold">{person.name}</span> to confirm</span></Label>
              <Input id={id} value={typed} onChange={(e) => { setTyped(e.target.value); setError(null); }} autoComplete="off" className="h-11 text-base" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
              {error && <p id={`${id}-error`} role="alert" className="text-sm font-semibold text-status-bad">{error}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="destructive" className="h-11" disabled={pending || typed.trim() === ""}>
                {pending ? <Spinner /> : <Trash2 className="size-4" aria-hidden />} Delete permanently
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Clears a declined application, such as a test one. */
export function DeleteApplicationButton({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [pending, run] = useAction();
  return (
    <>
      <Button variant="ghost" size="sm" className="h-9 text-muted-foreground hover:text-status-bad" onClick={() => setOpen(true)} aria-label={`Delete ${name}'s application`}>
        <Trash2 className="size-4" aria-hidden /> Delete
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Delete {name}&apos;s application?</DialogTitle>
            <DialogDescription>Their details, your note and the emails about it are removed. It cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setOpen(false)}>Keep it</Button>
            <Button variant="destructive" className="h-11" disabled={pending} onClick={() => run(() => deleteApplication(id), () => setOpen(false))}>
              {pending ? <Spinner /> : <Trash2 className="size-4" aria-hidden />} Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
