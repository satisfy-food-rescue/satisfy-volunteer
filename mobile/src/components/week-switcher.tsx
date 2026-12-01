import { ActivityIndicator, Pressable, View } from "react-native";

import { addDays, formatDayShort, formatMonth, weekMonday } from "@satisfy/core/dates";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { radius, TAP, useTheme } from "@/theme";

/** Moves a week at a time. `lastISO` is the last day shown: Friday for a
 *  volunteer's week, Sunday on the coordinator's roster. */
export function WeekSwitcher({ monday, today, lastISO, loading, onChange }: { monday: string; today: string; lastISO: string; loading: boolean; onChange: (monday: string) => void }) {
  const t = useTheme();
  const thisWeek = weekMonday(today);
  const label = monday === thisWeek ? "This week" : monday === addDays(thisWeek, 7) ? "Next week" : monday === addDays(thisWeek, -7) ? "Last week" : formatMonth(monday);
  const arrow = (direction: -1 | 1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={direction < 0 ? "Previous week" : "Next week"}
      onPress={() => onChange(addDays(monday, direction * 7))}
      style={({ pressed }) => ({ width: TAP + 4, height: TAP + 4, borderRadius: radius.lg, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? t.muted : "transparent" })}
    >
      <Icon name={direction < 0 ? "chevronLeft" : "chevronRight"} size={20} color={t.ink} />
    </Pressable>
  );
  return (
    <Card padded={false} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 4 }}>
      {arrow(-1)}
      <View style={{ alignItems: "center" }} accessibilityLiveRegion="polite">
        <Text variant="bodyBold" tabular>
          {formatDayShort(monday)} - {formatDayShort(lastISO)}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text variant="eyebrow" tone="mutedText" style={{ letterSpacing: 0.8 }}>
            {label}
          </Text>
          {loading && <ActivityIndicator size="small" color={t.mutedText} style={{ transform: [{ scale: 0.7 }] }} />}
        </View>
      </View>
      {arrow(1)}
    </Card>
  );
}

export function TodayPill() {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: t.primary }}>
      <Text variant="labelBold" tone="white">
        Today
      </Text>
    </View>
  );
}
