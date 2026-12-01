import { router } from "expo-router";
import { Pressable, View } from "react-native";

import type { AttendanceShift } from "@satisfy/core/api";
import { formatTimeRange, relativeDay } from "@satisfy/core/dates";
import { ATTENDANCE_DAYS_AFTER } from "@satisfy/core/domain";
import { QueryScreen } from "@/components/screen";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { EmptyState } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { useAttendance } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

/** The harvests a lead (or a coordinator) takes attendance for. */
export function AttendanceScreen() {
  const query = useAttendance();
  return (
    <QueryScreen query={query}>
      {({ today, shifts }) => {
        const groups = [
          { title: "Today", items: shifts.filter((s) => s.iso === today) },
          { title: "To finish marking", items: shifts.filter((s) => s.iso < today).reverse() },
          { title: "Coming up", items: shifts.filter((s) => s.iso > today) },
        ].filter((g) => g.items.length > 0);
        return (
          <>
            <Text variant="body" tone="inkSoft">
              The crew and their phone numbers. Mark who turned up from the day of the harvest until {ATTENDANCE_DAYS_AFTER} days after.
            </Text>
            {groups.length === 0 ? (
              <EmptyState icon="attendance" title="No harvests right now" text="When you are asked to lead a harvest, it shows here." />
            ) : (
              groups.map((g) => (
                <Section key={g.title} title={g.title}>
                  {g.items.map((s) => <Row key={s.id} shift={s} today={today} />)}
                </Section>
              ))
            )}
          </>
        );
      }}
    </QueryScreen>
  );
}

function Row({ shift: s, today }: { shift: AttendanceShift; today: string }) {
  const t = useTheme();
  const when = `${relativeDay(s.iso, today)}, ${formatTimeRange(s.startTime, s.endTime)}`;
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/attendance/[id]", params: { id: s.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${s.name}, ${when}, ${s.location}, ${s.crewCount} on the crew${s.stage === "open" && s.crewCount > 0 ? `, ${s.toMark} to mark` : ""}`}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.card, borderCurve: "continuous", borderWidth: 1, borderColor: pressed ? t.tealText : t.border, backgroundColor: t.card })}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <Text variant="bodyBold">{s.name}</Text>
          {s.leading && <Chip tone="info" small label="You lead" />}
          {s.stage === "open" && s.crewCount > 0 && (s.toMark > 0 ? <Chip tone="warn" small label={`${s.toMark} to mark`} /> : <Chip tone="good" small label="All marked" />)}
        </View>
        <Text variant="small" tone="inkSoft">{when}</Text>
        <Text variant="small" tone="mutedText">{s.location}</Text>
      </View>
      <Icon name="chevronRight" size={16} color={t.mutedText} />
    </Pressable>
  );
}
