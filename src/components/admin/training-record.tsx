import { DELIVERY_LABEL, INITIAL_VISIT_CODE } from "@/lib/domain";
import { formatDate, formatInstant } from "@/lib/dates";
import type { ModuleStatus } from "@/lib/training";
import { TrainingChip } from "@/components/shared/status-chip";
import { NotApplicableButton, RecordCompletionButton, TrainingCommentButton, UndoNotApplicableButton } from "@/components/admin/volunteer-admin-controls";
import { cn } from "@/lib/utils";

const METHOD_NOTE: Partial<Record<string, string>> = { SESSION: " (session)", ONLINE: " (online)", COORDINATOR: " (coordinator)" };

/** The required modules for one person, with the coordinator's buttons to
 *  record, comment on or rule out each. Shared by the volunteer and the
 *  employee profiles. */
export function TrainingRecord({
  person,
  statuses,
  today,
  visitBookedAt,
}: {
  person: { id: string; firstName: string };
  statuses: ModuleStatus[];
  today: string;
  visitBookedAt?: Date | null;
}) {
  const required = statuses.filter((s) => s.required);
  if (required.length === 0) {
    return <p className="rounded-2xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">No training is set for their roles yet.</p>;
  }
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
      {required.map((s) => (
        <li key={s.module.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          {/* The name keeps room to read; with too many buttons beside it,
              they wrap below as one group. */}
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-bold text-ink">{s.module.name}</p>
            <p className="text-xs text-muted-foreground">
              {s.module.validityMonths ? `${s.module.validityMonths}-month validity` : "Once only"} · {DELIVERY_LABEL[s.module.delivery]}
              {s.completedISO && (s.notApplicable ? ` · marked not applicable ${formatDate(s.completedISO)}` : ` · completed ${formatDate(s.completedISO)}${METHOD_NOTE[s.record?.method ?? ""] ?? ""}`)}
            </p>
            {s.module.code === INITIAL_VISIT_CODE && s.status === "NOT_STARTED" && visitBookedAt && <p className="text-xs font-semibold text-green-text">Booked for {formatInstant(visitBookedAt)}</p>}
            {s.expiresISO && <p className={cn("text-xs tabular", s.status === "OVERDUE" ? "text-status-bad" : s.status === "DUE_SOON" ? "text-status-warn" : "text-muted-foreground")}>{s.status === "OVERDUE" ? "Expired" : "Expires"} {formatDate(s.expiresISO)}</p>}
            {s.record?.comment && <p className="mt-1 whitespace-pre-line text-sm text-ink-soft">{s.record.comment}</p>}
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
            {s.record && <TrainingCommentButton recordId={s.record.id} comment={s.record.comment} moduleName={s.module.name} firstName={person.firstName} />}
            <TrainingChip status={s.status} notApplicable={s.notApplicable} size="sm" />
            {s.notApplicable && s.record && <UndoNotApplicableButton recordId={s.record.id} moduleName={s.module.name} />}
            {s.status === "NOT_STARTED" && <NotApplicableButton volunteerId={person.id} moduleId={s.module.id} moduleName={s.module.name} firstName={person.firstName} />}
            {s.status !== "COMPLETE" && (s.lockedBy ? (
              <span className="text-xs font-semibold text-muted-foreground">After {s.lockedBy.name}</span>
            ) : (
              <RecordCompletionButton volunteerId={person.id} moduleId={s.module.id} moduleName={s.module.name} firstName={person.firstName} today={today} />
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
