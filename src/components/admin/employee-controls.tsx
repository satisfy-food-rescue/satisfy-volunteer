"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Power, Send, UserPlus } from "lucide-react";
import { createEmployee, sendVolunteerInvite, setEmployeeActive, type CreateEmployeeResult } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/admin/field-error";
import { useAction } from "@/components/admin/volunteer-admin-controls";

const Spinner = () => <Loader2 className="size-4 animate-spin" aria-hidden />;

type Field = NonNullable<Extract<CreateEmployeeResult, { ok: false }>["field"]>;
const FIELD_INPUT: Record<Field, string> = { firstName: "ne-first", lastName: "ne-last", email: "ne-email", phone: "ne-phone" };
const EMPTY = { firstName: "", lastName: "", email: "", phone: "", sendInvite: true };

/** Adds a member of paid staff. They get their own account, separate from
 *  any volunteer one. */
export function AddEmployeeButton() {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(EMPTY);
  const [fieldError, setFieldError] = useState<{ field: Field; message: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const set = (k: Field) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setV({ ...v, [k]: e.target.value });
    if (fieldError?.field === k) setFieldError(null);
  };
  const errorProps = (field: Field) => (fieldError?.field === field ? { "aria-invalid": true, "aria-describedby": `${FIELD_INPUT[field]}-error` } : {});
  const errorFor = (field: Field) => fieldError?.field === field && <FieldError id={`${FIELD_INPUT[field]}-error`}>{fieldError.message}</FieldError>;

  const submit = () =>
    start(async () => {
      const r = await createEmployee(v);
      if (r.ok) {
        toast.success(r.message);
        setOpen(false);
        setV(EMPTY);
        router.push(`/admin/employees/${r.id}`);
        return;
      }
      if (!r.field) return void toast.error(r.error);
      setFieldError({ field: r.field, message: r.error });
      document.getElementById(FIELD_INPUT[r.field])?.focus();
    });

  return (
    <>
      <Button size="lg" className="px-4" onClick={() => { setFieldError(null); setOpen(true); }}>
        <UserPlus className="size-4" aria-hidden /> Add employee
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[8vh] translate-y-0 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Add an employee</DialogTitle>
            <DialogDescription>Paid staff can see the roster, do the training set for employees and be picked as a driver, supervisor or trainer. They cannot change anything.</DialogDescription>
          </DialogHeader>
          <form id="add-employee" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ne-first" className="text-base">First name</Label>
                <Input id="ne-first" required value={v.firstName} onChange={set("firstName")} className="h-11 text-base" {...errorProps("firstName")} />
                {errorFor("firstName")}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ne-last" className="text-base">Last name</Label>
                <Input id="ne-last" value={v.lastName} onChange={set("lastName")} className="h-11 text-base" {...errorProps("lastName")} />
                {errorFor("lastName")}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ne-email" className="text-base">Work email</Label>
              <Input id="ne-email" type="email" required value={v.email} onChange={set("email")} className="h-11 text-base" {...errorProps("email")} />
              {errorFor("email")}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ne-phone" className="text-base">Mobile</Label>
              <Input id="ne-phone" type="tel" value={v.phone} onChange={set("phone")} className="h-11 text-base" {...errorProps("phone")} />
              {errorFor("phone")}
            </div>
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
            <Button type="submit" form="add-employee" className="h-11" disabled={pending}>
              {pending ? <Spinner /> : <UserPlus className="size-4" aria-hidden />} Add employee
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Invite or reset link, and deactivating, which takes them off the days
 *  they drive, supervise or train. */
export function EmployeeAccountControls({ employee, duties, usualDays }: { employee: { id: string; firstName: string; active: boolean; hasSignedIn: boolean }; duties: number; usualDays: number }) {
  const [pending, run] = useAction();
  const [confirming, setConfirming] = useState(false);
  const { id, firstName, active } = employee;
  if (!active) {
    return (
      <Button variant="outline" className="h-11 self-start px-4" disabled={pending} onClick={() => run(() => setEmployeeActive(id, true))}>
        {pending ? <Spinner /> : <Power className="size-4" aria-hidden />} Reactivate {firstName}
      </Button>
    );
  }
  const consequences = [
    usualDays > 0 && `taken off ${usualDays} usual ${usualDays === 1 ? "day" : "days"}`,
    duties > 0 && `taken off ${duties} upcoming ${duties === 1 ? "shift or session, which will need" : "shifts and sessions, which will need"} someone else`,
  ].filter(Boolean);
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" className="h-11 px-4" disabled={pending} onClick={() => run(() => sendVolunteerInvite(id))}>
        {pending ? <Spinner /> : <Send className="size-4" aria-hidden />} {employee.hasSignedIn ? "Send password reset link" : "Send sign-in invite"}
      </Button>
      <Button variant="ghost" className="h-11 px-4 text-muted-foreground hover:text-status-bad" disabled={pending} onClick={() => setConfirming(true)}>
        <Power className="size-4" aria-hidden /> Deactivate
      </Button>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl text-ink">Deactivate {firstName}?</DialogTitle>
            <DialogDescription>
              {firstName} will be signed out and will not be able to sign in{consequences.length ? `, and will be ${consequences.join(" and ")}` : ""}. Their training records are kept, and you can reactivate them at any time.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setConfirming(false)}>Keep active</Button>
            <Button variant="destructive" className="h-11" disabled={pending} onClick={() => run(() => setEmployeeActive(id, false), () => setConfirming(false))}>
              {pending ? <Spinner /> : <Power className="size-4" aria-hidden />} Deactivate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
