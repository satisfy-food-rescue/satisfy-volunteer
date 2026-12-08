import Link from "next/link";
import { CircleCheck, Clock, IdCard, Power } from "lucide-react";
import { requireAdmin } from "@/lib/session";
import { db } from "@/lib/db";
import { dateToISO, formatInstant, isoToDate, relativeDay, todayISO } from "@/lib/dates";
import { fullName, staffTitle } from "@/lib/domain";
import { shiftName } from "@/lib/roster";
import { moduleStatuses, trainingSummary } from "@/lib/training";
import { isFirstAider } from "@/lib/first-aid";
import { usualDays } from "@/lib/staff";
import { PageHeader } from "@/components/shared/page-header";
import { AvatarBadge } from "@/components/shared/avatar-badge";
import { TrainingChip } from "@/components/shared/status-chip";
import { FirstAidMark } from "@/components/shared/first-aid-mark";
import { AddEmployeeButton } from "@/components/admin/employee-controls";

export const metadata = { title: "Employees" };

export default async function EmployeesPage() {
  await requireAdmin();
  const today = todayISO();
  const now = new Date();
  const [employees, modules] = await Promise.all([
    db.volunteer.findMany({
      where: { role: "STAFF" },
      include: {
        trainingRecords: true,
        staffSlots: { include: { template: true }, orderBy: { weekday: "asc" } },
        staffShifts: { where: { date: { gte: isoToDate(today) }, status: { not: "CANCELLED" } }, include: { template: true }, orderBy: [{ date: "asc" }, { startTime: "asc" }], take: 1 },
        trainedSessions: { where: { startsAt: { gte: now } }, include: { module: true }, orderBy: { startsAt: "asc" }, take: 1 },
        authTokens: { where: { purpose: "INVITE", usedAt: null, expiresAt: { gt: now } }, select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: [{ status: "asc" }, { firstName: "asc" }, { lastName: "asc" }],
    }),
    db.trainingModule.findMany({ orderBy: { order: "asc" } }),
  ]);
  const active = employees.filter((e) => e.status === "ACTIVE").length;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <PageHeader
        eyebrow="People"
        title="Employees"
        description={`${active} active ${active === 1 ? "employee" : "employees"}. Paid staff see the roster, keep their training up to date and can be picked as a driver, supervisor or trainer.`}
        actions={<AddEmployeeButton />}
      />
      <div className="grid items-start gap-6 @4xl/admin:grid-cols-[minmax(0,1fr)_20rem]">
        {employees.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
            <IdCard className="size-8 text-sky" aria-hidden />
            <p className="font-bold text-ink">No employees yet</p>
            <p className="max-w-sm text-sm text-ink-soft">Add your drivers and warehouse staff so you can put them on the roster and keep track of their training.</p>
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card" aria-label="Employees">
            {employees.map((e) => {
              const summary = trainingSummary(moduleStatuses(e, modules, e.trainingRecords, today));
              const inactive = e.status !== "ACTIVE";
              const invite = e.authTokens[0];
              const usual = usualDays(e.staffSlots);
              const shift = e.staffShifts[0];
              const session = e.trainedSessions[0];
              const shiftISO = shift ? dateToISO(shift.date) : null;
              const sessionISO = session ? todayISO(session.startsAt) : null;
              const next = shift && (!sessionISO || shiftISO! <= sessionISO)
                ? usual.some((u) => u.templateId === shift.templateId) ? relativeDay(shiftISO!, today) : `${relativeDay(shiftISO!, today)}, ${staffTitle(shift.template.kind)} on ${shiftName(shift)}`
                : session ? `${relativeDay(sessionISO!, today)}, running ${session.module.name} training` : null;
              return (
                <li key={e.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-3 p-4 hover:bg-muted/40" aria-label={fullName(e)}>
                  <AvatarBadge person={e} />
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex items-center gap-2">
                      <Link href={`/admin/employees/${e.id}`} className="font-bold text-ink after:absolute after:inset-0 hover:underline">{fullName(e)}</Link>
                      {isFirstAider(e, today) && <FirstAidMark />}
                    </p>
                    <p className="truncate text-sm text-ink-soft">{e.email}{e.phone && <span className="tabular"> · {e.phone}</span>}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {inactive ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-status-bad"><Power className="size-3.5" aria-hidden /> Inactive: cannot sign in</span>
                      ) : e.lastSignInAt ? (
                        <span className="inline-flex items-center gap-1"><CircleCheck className="size-3.5 text-status-good" aria-hidden /> Last signed in {formatInstant(e.lastSignInAt)}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-status-warn"><Clock className="size-3.5" aria-hidden /> {invite ? `Invited ${formatInstant(invite.createdAt)}, not signed in yet` : "Not signed in yet"}</span>
                      )}
                    </p>
                  </div>
                  {!inactive && (
                    <div className="flex min-w-0 basis-64 flex-col gap-1 text-sm @4xl/admin:basis-72">
                      {usual.length ? (
                        usual.map((u) => (
                          <p key={u.templateId} className="leading-snug">
                            <span className="block font-semibold text-ink">{u.name}</span>
                            <span className="text-ink-soft">{u.detail}</span>
                          </p>
                        ))
                      ) : (
                        <p className="text-muted-foreground">No usual days</p>
                      )}
                      <p className="text-xs text-muted-foreground">{next ? `Next: ${next}` : "Nothing coming up"}</p>
                    </div>
                  )}
                  {summary.required > 0 && <TrainingChip status={summary.worst} size="sm" />}
                </li>
              );
            })}
          </ul>
        )}

        <aside className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-sm text-ink-soft" aria-labelledby="emp-how-h">
          <div className="flex items-center gap-2">
            <IdCard className="size-5 text-teal" aria-hidden />
            <h2 id="emp-how-h" className="text-lg text-ink">How employees work</h2>
          </div>
          <p>Employees sign in to the volunteer app and website with their own account. They see the roster and their training, and cannot change anything. They are not in the volunteer lists.</p>
          <p><span className="font-semibold text-ink">Usual days</span> are set per shift type on <Link href="/admin/shift-types" className="font-semibold text-teal hover:underline">Shift types</Link>. New shifts start with that person as the driver or supervisor.</p>
          <p><span className="font-semibold text-ink">Off sick?</span> Change the driver or supervisor on that day&apos;s shift. The volunteers on it are told who they are with. Recording an absence takes them off every shift in those days.</p>
          <p><span className="font-semibold text-ink">Training</span> for employees is any module with the Employee role ticked on <Link href="/admin/training" className="font-semibold text-teal hover:underline">Training</Link>.</p>
          <p><span className="font-semibold text-ink">Coordinators</span> can also be drivers, supervisors and trainers. They are managed on <Link href="/admin/coordinators" className="font-semibold text-teal hover:underline">Coordinators</Link>.</p>
        </aside>
      </div>
    </div>
  );
}
