import { CheckCircle2 } from "lucide-react";
import { dateToISO, formatDate } from "@/lib/dates";
import { ROLE_SHORT, type VolunteerRole } from "@/lib/domain";
import { MOJ_STATUS_LABEL, type Moj } from "@/lib/induction";
import { RecordMojCheckButton, RemoveMojCheckButton } from "@/components/admin/induction-controls";
import { Chip } from "@/components/shared/status-chip";
import { cn } from "@/lib/utils";

type Check = { id: string; checkedOn: Date; note: string | null; recordedBy: { firstName: string } | null };

/** Someone's Ministry of Justice check on their profile, volunteer or
 *  employee: the checks recorded, newest first, and recording a new one.
 *  `titled` names the row, for when it sits in a list of other things. */
export function MojCheckRow({ person, checks, moj, mojCheckRoles, today, titled = true }: { person: { id: string; firstName: string; status: string }; checks: readonly Check[]; moj: Moj; mojCheckRoles: readonly VolunteerRole[]; today: string; titled?: boolean }) {
  const mojOn = mojCheckRoles.length > 0;
  return (
    <div className="flex flex-wrap items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        {titled && <p className="font-bold text-ink">Ministry of Justice check</p>}
        <p className={titled ? "text-xs text-muted-foreground" : "text-sm text-ink-soft"}>
          {moj.required ? `Needed for ${moj.roles.map((r) => ROLE_SHORT[r].toLowerCase()).join(" and ")}` : mojOn ? "Not needed for their roles" : "Not required yet: turn it on in Induction"}. Renewed every three years.
        </p>
        {checks.length > 0 ? (
          <ul className="mt-1.5 flex flex-col gap-0.5">
            {checks.map((c, i) => {
              const iso = dateToISO(c.checkedOn);
              return (
                <li key={c.id} className={cn("flex items-center gap-2 text-sm tabular", i > 0 && "text-muted-foreground")}>
                  <span className="min-w-0 flex-1">Dated {formatDate(iso)}{i === 0 && moj.renewsISO ? `, ${moj.status === "EXPIRED" ? "ran out" : "renews"} ${formatDate(moj.renewsISO)}` : ""}{c.recordedBy ? ` · recorded by ${c.recordedBy.firstName}` : ""}{c.note ? ` · ${c.note}` : ""}</span>
                  <RemoveMojCheckButton checkId={c.id} label={formatDate(iso)} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-ink-soft">Nothing recorded yet.</p>
        )}
        {moj.dueISO && <p className="mt-1 text-sm font-semibold text-status-warn">Go-live grace: they can train and book without one until {formatDate(moj.dueISO)}.</p>}
      </div>
      {moj.status === "CURRENT" ? (
        <Chip tone="good" size="sm" icon={CheckCircle2}>Current</Chip>
      ) : (
        <>
          <MojChip moj={moj} mojOn={mojOn} hasCheck={checks.length > 0} />
          {person.status !== "DELETED" && <RecordMojCheckButton volunteer={{ id: person.id, firstName: person.firstName }} today={today} renewing={checks.length > 0} />}
        </>
      )}
    </div>
  );
}

function MojChip({ moj, mojOn, hasCheck }: { moj: Moj; mojOn: boolean; hasCheck: boolean }) {
  const { status } = moj;
  const tone = moj.dueISO ? "warn" : status === "EXPIRED" ? "bad" : status === "RENEWAL_DUE" ? "warn" : status === "NEEDED" ? "info" : "muted";
  return <Chip tone={tone} size="sm">{status !== "NOT_REQUIRED" ? MOJ_STATUS_LABEL[status] : mojOn ? "Not needed" : hasCheck ? "Ran out" : "Not recorded"}</Chip>;
}
