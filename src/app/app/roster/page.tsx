import { redirect } from "next/navigation";
import { UserRound } from "lucide-react";
import { requireVolunteer } from "@/lib/session";
import { addDays, formatTimeRange, groupWeekDuties, todayISO, weekMonday } from "@/lib/dates";
import { shiftsBetween } from "@/lib/roster";
import { sessionsBetween } from "@/lib/sessions";
import { staffTitle } from "@/lib/domain";
import { AppPage, AppPageHeader } from "@/components/app/app-page-header";
import { RosterNav, WeekView } from "@/components/admin/roster-calendar";

export const metadata = { title: "Roster" };

/** The roster for employees, to read: who is on each shift and who they are
 *  with. Their own days as driver, supervisor or trainer are marked. */
export default async function StaffRosterPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const me = await requireVolunteer();
  if (me.role === "VOLUNTEER") redirect("/app/shifts");
  const today = todayISO();
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const monday = weekMonday(date);
  const [shifts, sessions] = await Promise.all([shiftsBetween(monday, addDays(monday, 4)), sessionsBetween(monday, addDays(monday, 4))]);
  const duties = [
    ...shifts.filter((s) => s.shift.staffId === me.id && s.shift.status !== "CANCELLED").map((s) => ({ iso: s.iso, start: s.shift.startTime, text: `${s.name}, ${staffTitle(s.kind)}`, time: formatTimeRange(s.shift.startTime, s.shift.endTime) })),
    ...sessions.filter((s) => s.session.trainerId === me.id).map((s) => ({ iso: s.iso, start: s.startTime, text: `${s.session.module.name} training, trainer`, time: formatTimeRange(s.startTime, s.endTime) })),
  ].sort((a, b) => a.iso.localeCompare(b.iso) || a.start.localeCompare(b.start));
  const mine = groupWeekDuties(duties);

  return (
    <AppPage>
      <AppPageHeader eyebrow="Roster" title="Who's on" description="Every shift and training session this week, with the volunteers on it. Your days are outlined." />
      <RosterNav view="week" anchor={monday} today={today} basePath="/app/roster" views={false} />
      {mine.length > 0 && (
        <section aria-labelledby="mine-h" className="rounded-2xl border border-teal/40 bg-teal-tint-soft p-4">
          <h2 id="mine-h" className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-teal-deep">
            <UserRound className="size-4" aria-hidden /> You this week
          </h2>
          <ul className="mt-2 flex flex-col gap-1">
            {mine.map((m) => (
              <li key={m.key} className="text-ink">
                <span className="font-semibold">{m.days}</span> <span className="text-ink-soft tabular">{m.time}</span> · {m.text}
              </li>
            ))}
          </ul>
        </section>
      )}
      <WeekView monday={monday} shifts={shifts} sessions={sessions} today={today} readOnly meId={me.id} />
    </AppPage>
  );
}
