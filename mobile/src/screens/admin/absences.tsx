import { router } from "expo-router";
import { View } from "react-native";

import type { AdminAbsence } from "@satisfy/core/api";
import { formatDay, formatDayRange } from "@satisfy/core/dates";
import { ABSENCE_REASON_LABEL, fullName } from "@satisfy/core/domain";
import { RowCard } from "@/components/admin/rows";
import { QueryScreen } from "@/components/screen";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { useAdminAbsences } from "@/lib/queries";

/** Who is away over the next four weeks, and whether the shifts they left
 *  are covered. */
export function AdminAbsencesScreen() {
  const query = useAdminAbsences();
  return (
    <QueryScreen query={query}>
      {({ today, absences }) => {
        const now = absences.filter((a) => a.startISO <= today);
        const later = absences.filter((a) => a.startISO > today);
        return (
          <>
            <Button label="Mark someone away" icon="calendarAway" block onPress={() => router.push("/manage/away")} />
            <Section title="Away now">
              {now.length === 0 ? <EmptyLine text="Nobody is away today." /> : now.map((a) => <AbsenceRow key={a.id} a={a} />)}
            </Section>
            <Section title="Coming up" aside={<Text variant="small" tone="mutedText">Next four weeks</Text>}>
              {later.length === 0 ? <EmptyLine text="Nobody has said they will be away." /> : later.map((a) => <AbsenceRow key={a.id} a={a} />)}
            </Section>
          </>
        );
      }}
    </QueryScreen>
  );
}

function AbsenceRow({ a }: { a: AdminAbsence }) {
  const open = a.released.filter((r) => !r.covered).length;
  return (
    <RowCard
      onPress={() => router.push({ pathname: "/admin/volunteers/[id]", params: { id: a.volunteerId } })}
      label={[fullName(a), formatDayRange(a.startISO, a.endISO), ABSENCE_REASON_LABEL[a.reason], a.released.length ? `${a.released.length} shifts released, ${open} need cover` : null].filter(Boolean).join(", ")}
      highlight={open > 0 ? "warn" : undefined}
    >
      <Avatar person={a} size="sm" />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="bodyBold">{fullName(a)}</Text>
        <Text variant="small" tone="inkSoft">{formatDayRange(a.startISO, a.endISO)} · {ABSENCE_REASON_LABEL[a.reason]}</Text>
        {a.note && <Text variant="small" tone="mutedText">{a.note}</Text>}
        {a.released.map((r) => (
          <View key={r.shiftId} style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Text variant="small" tone="inkSoft">{formatDay(r.iso)}, {r.name}</Text>
            <Chip tone={r.covered ? "good" : "warn"} icon={r.covered ? "checkCircle" : "cover"} small label={r.covered ? "Covered" : "Needs cover"} />
          </View>
        ))}
      </View>
    </RowCard>
  );
}
