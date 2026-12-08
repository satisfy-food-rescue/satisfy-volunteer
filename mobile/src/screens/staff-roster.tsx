import { useState } from "react";
import { Linking, Pressable, View } from "react-native";

import type { StaffSession, StaffShift, StaffWeek } from "@satisfy/core/api";
import { formatDayShort, formatTimeRange, groupWeekDuties, isWeekday, WEEKDAY_LONG, weekdayOf } from "@satisfy/core/dates";
import { staffTitle } from "@satisfy/core/domain";
import { FirstAidMark } from "@/components/first-aid-mark";
import { QueryScreen } from "@/components/screen";
import { KindTile } from "@/components/shift/kind-tile";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { TodayPill, WeekSwitcher } from "@/components/week-switcher";
import { plural } from "@/lib/format";
import { useStaffWeek } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

type Day = StaffWeek["days"][number];

/** The roster for employees, to read: who is on each shift and who they are
 *  with. Their own days as driver, supervisor or trainer come first and are
 *  outlined. A weekend shows only when something is on it. */
export function StaffRosterScreen() {
  const [day, setDay] = useState<string | null>(null);
  const query = useStaffWeek(day);
  return (
    <QueryScreen query={query}>
      {(week) => {
        const days = week.days.filter((d) => isWeekday(d.iso) || d.shifts.length > 0 || d.sessions.length > 0);
        const mine = week.days.flatMap((d) => [
          ...d.shifts.filter((s) => s.mine && !s.cancelled).map((s) => ({ iso: d.iso, start: s.startTime, text: `${s.name}, ${staffTitle(s.kind)}`, time: formatTimeRange(s.startTime, s.endTime) })),
          ...d.sessions.filter((s) => s.mine).map((s) => ({ iso: d.iso, start: s.startTime, text: `${s.moduleName} training, trainer`, time: s.timeLabel })),
        ].sort((a, b) => a.start.localeCompare(b.start)));
        return (
          <>
            <WeekSwitcher monday={week.monday} today={week.today} lastISO={week.days[days.some((d) => !isWeekday(d.iso)) ? 6 : 4].iso} loading={query.isPlaceholderData} onChange={setDay} />
            {mine.length > 0 && <MyWeek items={groupWeekDuties(mine)} />}
            {days.map((d) => <DayList key={d.iso} day={d} today={week.today} />)}
          </>
        );
      }}
    </QueryScreen>
  );
}

function MyWeek({ items }: { items: ReturnType<typeof groupWeekDuties> }) {
  const t = useTheme();
  return (
    <Card background="tealTintSoft" border="tealText" style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="person" size={16} color={t.tealDeep} />
        <Text variant="eyebrow" tone="tealDeep" accessibilityRole="header">You this week</Text>
      </View>
      {items.map((m) => (
        <Text key={m.key} variant="small">
          <Text variant="smallBold">{m.days}</Text>
          <Text variant="small" tone="inkSoft" tabular> {m.time}</Text> · {m.text}
        </Text>
      ))}
    </Card>
  );
}

function DayList({ day, today }: { day: Day; today: string }) {
  const isToday = day.iso === today;
  const entries = [
    ...day.shifts.map((s) => ({ start: s.startTime, node: <ShiftCard key={s.id} shift={s} /> })),
    ...day.sessions.map((s) => ({ start: s.startTime, node: <SessionCard key={s.id} session={s} /> })),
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

function ShiftCard({ shift: s }: { shift: StaffShift }) {
  const t = useTheme();
  const short = !s.cancelled && s.booked < s.needed;
  return (
    <Card border={s.mine ? "tealText" : "border"} style={{ gap: 10, borderWidth: s.mine ? 2 : 1, opacity: s.cancelled ? 0.7 : 1 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <KindTile kind={s.kind} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyBold" style={s.cancelled ? { textDecorationLine: "line-through" } : undefined}>{s.name}</Text>
          <Text variant="small" tone="inkSoft" tabular>{formatTimeRange(s.startTime, s.endTime)}</Text>
          <Text variant="small" tone="mutedText" numberOfLines={2}>{s.location}</Text>
        </View>
      </View>
      {s.cancelled ? (
        <View style={{ flexDirection: "row" }}>
          <Chip tone="neutral" icon="cancelled" label="Cancelled" small />
        </View>
      ) : (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name={s.kind === "WAREHOUSE" ? "warehouse" : "steering"} size={16} color={s.staffName ? t.tealText : t.orangeText} />
            <Text variant="smallSemibold" tone={s.staffName ? "ink" : "orangeText"} style={{ flex: 1 }}>
              {s.mine ? `You (${staffTitle(s.kind)})` : s.staffName ?? `No ${staffTitle(s.kind)} yet`}
            </Text>
          </View>
          <View style={{ gap: 6 }}>
            <Text variant="small" tone={short ? "orangeText" : "mutedText"} tabular>
              {plural(s.booked, "volunteer", "volunteers")} of {s.needed} needed
            </Text>
            {s.crew.length > 0 && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {s.crew.map((c, i) => (
                  <View key={`${c.firstName}-${i}`} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: t.muted }}>
                    <Text variant="label">{c.lastName ? `${c.firstName} ${c.lastName.charAt(0)}` : c.firstName}</Text>
                    {c.firstAider && <FirstAidMark size={14} />}
                  </View>
                ))}
              </View>
            )}
          </View>
          {s.stops.length > 0 && <Text variant="small" tone="inkSoft">Stops: {s.stops.join(", ")}</Text>}
          {s.notes && <Text variant="small" tone="inkSoft">{s.notes}</Text>}
          {s.mapUrl && (
            <Pressable
              onPress={() => Linking.openURL(s.mapUrl!)}
              accessibilityRole="link"
              accessibilityLabel={`Directions to ${s.location}`}
              hitSlop={8}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44, opacity: pressed ? 0.6 : 1 })}
            >
              <Icon name="directions" size={18} color={t.tealText} />
              <Text variant="smallBold" tone="tealText">Directions</Text>
            </Pressable>
          )}
        </>
      )}
    </Card>
  );
}

function SessionCard({ session: s }: { session: StaffSession }) {
  const t = useTheme();
  return (
    <Card border={s.mine ? "tealText" : "border"} style={{ flexDirection: "row", gap: 12, borderWidth: s.mine ? 2 : 1 }}>
      <View style={{ width: 44, height: 44, borderRadius: radius.md, borderCurve: "continuous", backgroundColor: t.tealTint, alignItems: "center", justifyContent: "center" }}>
        <Icon name="training" size={22} color={t.tealDeep} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyBold">{s.moduleName}</Text>
        <Text variant="small" tone="inkSoft" tabular>{s.timeLabel} · {s.going} booked</Text>
        <Text variant="small" tone="mutedText" numberOfLines={2}>{s.location}</Text>
        <Text variant="smallSemibold" tone={s.trainerName ? "ink" : "orangeText"}>{s.mine ? "You are running it" : s.trainerName ? `Run by ${s.trainerName}` : "No trainer yet"}</Text>
      </View>
    </Card>
  );
}
