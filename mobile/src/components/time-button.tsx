import { Pressable, View } from "react-native";

import { formatTime } from "@satisfy/core/dates";
import { radius, useTheme } from "@/theme";

import { Icon } from "./ui/icon";
import { Text } from "./ui/text";

/** A time of day in a bordered field, like DateButton, that opens a picker. */
export function TimeButton({ label, value, expanded, onPress }: { label: string; value: string; expanded?: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${formatTime(value)}`}
      accessibilityHint="Opens a time picker"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 50,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 14,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        borderWidth: expanded ? 2 : 1,
        borderColor: expanded ? t.primary : t.input,
        backgroundColor: pressed ? t.cardSunk : t.card,
      })}
    >
      <Icon name="clock" size={18} color={t.tealText} />
      <Text variant="body" tabular style={{ flex: 1 }}>
        {formatTime(value)}
      </Text>
      {expanded !== undefined && (
        <View style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }}>
          <Icon name="chevronDown" size={14} color={t.mutedText} />
        </View>
      )}
    </Pressable>
  );
}

/** "HH:MM" to a Date today at that time, for the pickers. */
export function clockToDate(value: string): Date {
  const [h, m] = value.split(":").map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

/** A picked Date back to "HH:MM". */
export function dateToClock(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
