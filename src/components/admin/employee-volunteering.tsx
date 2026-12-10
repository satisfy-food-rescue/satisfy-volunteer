"use client";

import { useState } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import { setEmployeeVolunteering } from "@/app/admin/actions";
import { useAction } from "@/components/admin/volunteer-admin-controls";
import { EMPLOYEE_VOLUNTEER_ROLES, ROLE_LABEL, type VolunteerRole } from "@/lib/domain";
import { cn } from "@/lib/utils";

/** The volunteer roles an employee holds beside Employee, each switched on
 *  or off with a tap. */
export function EmployeeVolunteering({ employeeId, firstName, roles }: { employeeId: string; firstName: string; roles: VolunteerRole[] }) {
  const [pending, run] = useAction();
  const [tapped, setTapped] = useState<VolunteerRole | null>(null);
  const toggle = (role: VolunteerRole) => {
    setTapped(role);
    const next = roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role];
    run(() => setEmployeeVolunteering({ employeeId, roles: EMPLOYEE_VOLUNTEER_ROLES.filter((r) => next.includes(r)) }));
  };
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={`Roles ${firstName} volunteers in`}>
      {EMPLOYEE_VOLUNTEER_ROLES.map((role) => {
        const on = roles.includes(role);
        return (
          <button
            key={role}
            type="button"
            aria-pressed={on}
            disabled={pending}
            onClick={() => toggle(role)}
            className={cn(
              "inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 font-display text-sm font-semibold transition-colors disabled:opacity-60",
              on ? "border-teal bg-teal-tint text-teal-deep" : "border-border bg-card text-ink-soft hover:border-teal/60 hover:text-ink",
            )}
          >
            {pending && tapped === role ? <Loader2 className="size-4 animate-spin" aria-hidden /> : on ? <Check className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
            {ROLE_LABEL[role]}
          </button>
        );
      })}
    </div>
  );
}
