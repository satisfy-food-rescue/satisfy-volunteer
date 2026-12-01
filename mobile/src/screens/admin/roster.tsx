import { useState } from "react";
import { View } from "react-native";

import type { AdminWeek } from "@satisfy/core/api";
import { formatDayShort, isWeekday, WEEKDAY_LONG, weekdayOf } from "@satisfy/core/dates";
import { AdminSessionRow, AdminShiftRow } from "@/components/admin/rows";
import { QueryScreen } from "@/components/screen";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { TodayPill, WeekSwitcher } from "@/components/week-switcher";
import { useAdminWeek } from "@/lib/queries";

type Day = AdminWeek["days"][number];

/** The coordinator's roster, a week at a time, drafts and cancellations
 *  included. A weekend shows only when something is on it. */
export function AdminRosterScreen() {
  const [day, setDay] = useState<string | null>(null);
  const query = useAdminWeek(day);
  return (
    <QueryScreen query={query}>
      {(week) => {
        const days = week.days.filter((d) => isWeekday(d.iso) || d.shifts.length > 0 || d.sessions.length > 0);
        return (
          <>
            <WeekSwitcher monday={week.monday} today={week.today} lastISO={week.days[days.some((d) => !isWeekday(d.iso)) ? 6 : 4].iso} loading={query.isPlaceholderData} onChange={setDay} />
            {days.map((d) => <DayList key={d.iso} day={d} today={week.today} />)}
          </>
        );
      }}
    </QueryScreen>
  );
}

function DayList({ day, today }: { day: Day; today: string }) {
  const isToday = day.iso === today;
  const entries = [
    ...day.shifts.map((s) => ({ start: s.startTime, node: <AdminShiftRow key={s.id} shift={s} /> })),
    ...day.sessions.map((s) => ({ start: s.startTime, node: <AdminSessionRow key={s.id} session={s} /> })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, rowGap: 4 }}>
        <Text variant="heading" tone={isToday ? "tealText" : day.iso < today ? "mutedText" : "ink"} accessibilityRole="header">
          {WEEKDAY_LONG[weekdayOf(day.iso)]}
        </Text>
        <Text variant="small" tone="mutedText" tabular>{formatDayShort(day.iso)}</Text>
        {isToday && <TodayPill />}
      </View>
      {entries.length === 0 ? <EmptyLine text="Nothing scheduled." /> : entries.map((e) => e.node)}
    </View>
  );
}
