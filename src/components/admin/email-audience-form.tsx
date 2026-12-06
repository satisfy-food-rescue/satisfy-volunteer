"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2 } from "lucide-react";
import { saveEmailAudience } from "@/app/admin/email-actions";
import { Button } from "@/components/ui/button";
import { COORDINATOR_TYPES, COORDINATOR_TYPE_LABEL, ROLE_LABEL, VOLUNTEER_ROLES, type CoordinatorType, type VolunteerRole } from "@/lib/domain";
import { cn } from "@/lib/utils";

type Props = { templateKey: string; hasPush: boolean } & ({ choice: "volunteer"; chosen: VolunteerRole[] } | { choice: "coordinator"; chosen: CoordinatorType[] });

/** Who gets an automatic message: the usual people, or only some roles. */
export function EmailAudienceForm({ templateKey, hasPush, choice, chosen }: Props) {
  const options: { value: string; label: string }[] =
    choice === "volunteer" ? VOLUNTEER_ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] })) : COORDINATOR_TYPES.map((t) => ({ value: t, label: COORDINATOR_TYPE_LABEL[t] }));
  const [only, setOnly] = useState(chosen.length > 0);
  const [picked, setPicked] = useState<string[]>(chosen);
  const [pending, run] = useTransition();
  const router = useRouter();
  const usual = choice === "volunteer" ? "Everyone it is meant for" : "The coordinators it is about";
  const hint = choice === "volunteer" ? "Someone with several roles gets it if any one of them is ticked." : "Usually harvest news goes to harvest coordinators, the rest to supervisor coordinators, and global coordinators get both.";
  const save = () =>
    run(async () => {
      const value = only ? picked : [];
      const r = await saveEmailAudience({ key: templateKey, volunteerRoles: choice === "volunteer" ? (value as VolunteerRole[]) : [], coordinatorTypes: choice === "coordinator" ? (value as CoordinatorType[]) : [] });
      if (r.ok) {
        toast.success(r.message);
        router.refresh();
      } else toast.error(r.error);
    });
  return (
    <section aria-labelledby="who-h" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div>
        <h2 id="who-h" className="text-xl text-ink">Who gets it</h2>
        <p className="mt-1 text-sm text-muted-foreground">{hint}{hasPush ? " Applies to the email and the push notification." : ""}</p>
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="sr-only">Who gets it</legend>
        {[[false, usual], [true, choice === "volunteer" ? "Only volunteers with these roles" : "Only these coordinators"] as const].map(([value, label]) => (
          <label key={String(value)} className="flex min-h-10 cursor-pointer items-center gap-2.5 font-semibold text-ink">
            <input type="radio" name="audience" className="size-4 accent-teal" checked={only === value} onChange={() => setOnly(value as boolean)} />
            {label as string}
          </label>
        ))}
      </fieldset>
      {only && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Roles">
          {options.map((o) => {
            const on = picked.includes(o.value);
            return (
              <label key={o.value} className={cn("flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 font-display text-sm font-semibold transition-colors has-focus-visible:outline-3 has-focus-visible:outline-ring", on ? "border-teal bg-teal-tint-soft text-teal-deep" : "border-border bg-card text-muted-foreground hover:text-ink")}>
                <input type="checkbox" className="sr-only" checked={on} onChange={() => setPicked(on ? picked.filter((x) => x !== o.value) : [...picked, o.value])} />
                {on && <Check className="size-4 text-teal" aria-hidden />}
                {o.label}
              </label>
            );
          })}
        </div>
      )}
      <Button className="h-10 self-start px-4" onClick={save} disabled={pending || (only && picked.length === 0)}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />} Save who gets it
      </Button>
    </section>
  );
}
