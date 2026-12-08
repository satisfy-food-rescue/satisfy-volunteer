import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState } from "react";
import { View } from "react-native";

import { useTheme } from "@/theme";

import { clockToDate, dateToClock, TimeButton } from "./time-button";
import { Text } from "./ui/text";

export type TimeFieldProps = { label: string; value: string; onChange: (clock: string) => void };

/** A time of day that opens the Material time dialog. iOS shows the wheels
 *  under the field instead (time-field.ios.tsx). Values are "HH:MM". */
export function TimeField({ label, value, onChange }: TimeFieldProps) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6, flex: 1 }}>
      <Text variant="bodySemibold">{label}</Text>
      <TimeButton label={label} value={value} onPress={() => setOpen(true)} />
      {open && (
        <DateTimePicker
          value={clockToDate(value)}
          mode="time"
          accentColor={t.primary}
          onChange={(event, date) => {
            setOpen(false);
            if (event.type === "set" && date) onChange(dateToClock(date));
          }}
        />
      )}
    </View>
  );
}
