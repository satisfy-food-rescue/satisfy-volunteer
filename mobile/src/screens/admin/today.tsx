import { router } from "expo-router";
import { View } from "react-native";

import type { AdminToday } from "@satisfy/core/api";
import { formatDayLong, relativeDay } from "@satisfy/core/dates";
import { AdminSessionRow, AdminShiftRow, NavRow, RowCard, Stat } from "@/components/admin/rows";
import { QueryScreen } from "@/components/screen";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { greeting, plural } from "@/lib/format";
import { useAdminToday, useAuthConfig, useSession } from "@/lib/queries";

/** The coordinator's day: who is on, what is short, and what is waiting. */
export function AdminTodayScreen() {
  const query = useAdminToday();
  return <QueryScreen query={query}>{(d) => <Today d={d} />}</QueryScreen>;
}

function Today({ d }: { d: AdminToday }) {
  const { data: session } = useSession();
  const webUrl = useAuthConfig().data?.webUrl;
  // Roster and Volunteers are their own tabs for a coordinator who does not
  // volunteer, so they are only listed here for one who does.
  const alsoVolunteers = session?.coordinator?.alsoVolunteers ?? true;
  const onToday = d.shifts.reduce((n, s) => n + s.confirmedCount, 0);
  const entries = [
    ...d.shifts.map((s) => ({ start: s.startTime, node: <AdminShiftRow key={s.id} shift={s} /> })),
    ...d.sessions.map((s) => ({ start: s.startTime, node: <AdminSessionRow key={s.id} session={s} /> })),
  ].sort((a, b) => a.start.localeCompare(b.start));

  return (
    <>
      <View style={{ gap: 4 }}>
        <Text variant="eyebrow" tone="tealText">{formatDayLong(d.today)}</Text>
        <Text variant="display" accessibilityRole="header">
          {greeting()}
          {session ? `, ${session.me.firstName}.` : "."}
        </Text>
        <Text variant="body" tone="inkSoft">
          {d.shifts.length === 0
            ? d.sessions.length > 0 ? `No shifts today, and ${plural(d.sessions.length, "training session", "training sessions")}.` : "No shifts today."
            : `${plural(onToday, "volunteer", "volunteers")} across ${plural(d.shifts.length, "shift", "shifts")} today.`}
        </Text>
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <Stat value={d.gaps.length} label={d.gaps.length === 1 ? "gap to fill" : "gaps to fill"} tone={d.gaps.length ? "orangeText" : "ink"} />
        <Stat value={d.applications.length} label={d.applications.length === 1 ? "application" : "applications"} tone={d.applications.length ? "orangeText" : "ink"} />
        <Stat value={`${d.training.percentCurrent}%`} label="training current" />
      </View>

      <Section title="Today's roster">
        {entries.length === 0 ? <EmptyLine text="Nothing scheduled today." /> : entries.map((e) => e.node)}
      </Section>

      <Section title="Gaps to fill" aside={<Text variant="small" tone="mutedText">Next 14 days</Text>}>
        {d.gaps.length === 0 ? (
          <EmptyLine text="Every shift has its minimum crew. Ka pai." />
        ) : (
          d.gaps.map((s) => <AdminShiftRow key={s.id} shift={s} showDate note={s.causes.join(". ") || undefined} />)
        )}
      </Section>

      {d.applications.length > 0 && (
        <Section title={`Applications (${d.applications.length})`}>
          {d.applications.slice(0, 3).map((a) => (
            <RowCard key={a.id} onPress={() => router.push("/admin/applications")} label={`${a.firstName} ${a.lastName}, ${a.suburb ?? ""}, ${a.sourceLabel}, ${relativeDay(a.submittedISO, d.today)}`}>
              <Avatar person={a} size="sm" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyBold">{a.firstName} {a.lastName}</Text>
                <Text variant="small" tone="mutedText">{[a.suburb, a.sourceLabel, relativeDay(a.submittedISO, d.today)].filter(Boolean).join(" · ")}</Text>
              </View>
            </RowCard>
          ))}
        </Section>
      )}

      {d.harvests.length > 0 && (
        <Section title="Harvests">
          {d.harvests.map((s) => <AdminShiftRow key={s.id} shift={s} showDate />)}
        </Section>
      )}

      {d.upcomingSessions.length > 0 && (
        <Section title="Upcoming training">
          {d.upcomingSessions.map((s) => <AdminSessionRow key={s.id} session={s} showDate />)}
        </Section>
      )}

      <Section title="Everything else">
        <Card padded={false}>
          {alsoVolunteers && <NavRow first icon="calendar" title="Roster" detail="Week by week, drafts included" href="/admin/roster" />}
          <NavRow first={!alsoVolunteers} icon="leaf" title="Harvests" href="/admin/harvests" />
          {alsoVolunteers && <NavRow icon="people" title="Volunteers" href="/admin/volunteers" />}
          <NavRow icon="inbox" title="Applications" href="/admin/applications" count={d.applications.length} />
          <NavRow icon="calendarAway" title="Absences" detail={d.awayToday ? `${plural(d.awayToday, "volunteer", "volunteers")} away today` : "Nobody away today"} href="/admin/absences" />
          <NavRow icon="training" title="Training sessions" detail={d.training.attention ? `${plural(d.training.attention, "volunteer needs", "volunteers need")} training attention` : undefined} href="/admin/sessions" />
          <NavRow icon="megaphone" title="Send an announcement" href="/admin/announce" />
          {webUrl && <NavRow icon="web" title="Admin on the website" detail="Set-up, email wording, reports and the Outbox" url={`${webUrl.replace(/\/$/, "")}/admin`} />}
        </Card>
      </Section>
    </>
  );
}
