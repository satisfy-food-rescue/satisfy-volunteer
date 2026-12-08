import { Host } from "@expo/ui";
import { DatePicker } from "@expo/ui/swift-ui";
import { datePickerStyle, tint } from "@expo/ui/swift-ui/modifiers";
import { useState } from "react";
import { View } from "react-native";

import { useTheme } from "@/theme";

import { clockToDate, dateToClock, TimeButton } from "./time-button";
import type { TimeFieldProps } from "./time-field";
import { Text } from "./ui/text";

/** A bordered time field that opens the system wheels under it, as
 *  Calendar does for an event's times. */
export function TimeField({ label, value, onChange }: TimeFieldProps) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6, flex: 1 }}>
      <Text variant="bodySemibold">{label}</Text>
      <TimeButton label={label} value={value} expanded={open} onPress={() => setOpen((o) => !o)} />
      {open && (
        <Host matchContents={{ vertical: true }} style={{ alignSelf: "stretch" }}>
          <DatePicker
            title={label}
            selection={clockToDate(value)}
            displayedComponents={["hourAndMinute"]}
            onDateChange={(date) => onChange(dateToClock(date))}
            modifiers={[datePickerStyle("wheel"), tint(t.primary)]}
          />
        </Host>
      )}
    </View>
  );
}
