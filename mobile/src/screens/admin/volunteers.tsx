import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import type { AdminVolunteerRow } from "@satisfy/core/api";
import { ROLE_SHORT, fullName } from "@satisfy/core/domain";
import { FirstAidMark } from "@/components/first-aid-mark";
import { RowCard } from "@/components/admin/rows";
import { QueryScreen } from "@/components/screen";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TrainingChip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { plural } from "@/lib/format";
import { useAdminVolunteers } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

const FILTERS = [
  { key: "active", label: "Active", test: (v: AdminVolunteerRow) => v.status === "ACTIVE" },
  { key: "training", label: "Training to do", test: (v: AdminVolunteerRow) => v.status === "ACTIVE" && (v.training === "OVERDUE" || v.training === "NOT_STARTED") },
  { key: "regular", label: "Regulars", test: (v: AdminVolunteerRow) => v.status === "ACTIVE" && v.isRegular },
  { key: "harvest", label: "Harvest pool", test: (v: AdminVolunteerRow) => v.status === "ACTIVE" && v.inHarvestPool },
  { key: "new", label: "In training", test: (v: AdminVolunteerRow) => v.status === "ACTIVE" && v.inTraining },
  { key: "inactive", label: "Inactive", test: (v: AdminVolunteerRow) => v.status === "INACTIVE" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

/** Everyone in the volunteer pool, to find and call. */
export function AdminVolunteersScreen() {
  const query = useAdminVolunteers();
  return <QueryScreen query={query}>{({ volunteers }) => <VolunteerList volunteers={volunteers} onPick={(v) => router.push({ pathname: "/admin/volunteers/[id]", params: { id: v.id } })} />}</QueryScreen>;
}

/** The searchable list, also used to pick someone (marking them away). */
export function VolunteerList({ volunteers, onPick, compact = false }: { volunteers: AdminVolunteerRow[]; onPick: (v: AdminVolunteerRow) => void; compact?: boolean }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<FilterKey>("active");
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase();
    const test = FILTERS.find((f) => f.key === filter)!.test;
    return volunteers.filter((v) => test(v) && (!words || `${fullName(v)} ${v.suburb ?? ""} ${v.email} ${v.phone ?? ""}`.toLowerCase().includes(words)));
  }, [volunteers, q, filter]);
  return (
    <>
      <View style={{ gap: 12 }}>
        <Field label="Search" value={q} onChangeText={setQ} placeholder="Name, suburb, email or phone" autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" />
        {!compact && <FilterChips value={filter} onChange={setFilter} />}
        <Text variant="small" tone="mutedText" accessibilityLiveRegion="polite">{plural(shown.length, "volunteer", "volunteers")}</Text>
      </View>
      {shown.length === 0 ? (
        <EmptyLine text="Nobody matches." />
      ) : (
        <View style={{ gap: 10 }}>
          {shown.map((v) => <VolunteerRow key={v.id} v={v} onPress={() => onPick(v)} />)}
        </View>
      )}
    </>
  );
}

function FilterChips({ value, onChange }: { value: FilterKey; onChange: (k: FilterKey) => void }) {
  const t = useTheme();
  return (
    // Runs to the screen edges, inside the screen's padding at rest.
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
      {FILTERS.map((f) => {
        const on = f.key === value;
        return (
          <Pressable
            key={f.key}
            onPress={() => onChange(f.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 14, justifyContent: "center", borderRadius: radius.pill, borderWidth: 1, borderColor: on ? t.primary : t.border, backgroundColor: on ? t.tealTint : pressed ? t.muted : t.card })}
          >
            <Text variant="smallSemibold" tone={on ? "tealDeep" : "ink"}>{f.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function VolunteerRow({ v, onPress }: { v: AdminVolunteerRow; onPress: () => void }) {
  const roles = v.roles.map((r) => ROLE_SHORT[r]).join(", ");
  return (
    <RowCard onPress={onPress} label={[fullName(v), v.firstAider ? "first aider" : null, roles, v.suburb, v.status === "INACTIVE" ? "Inactive" : null].filter(Boolean).join(", ")}>
      <Avatar person={v} size="sm" />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text variant="bodyBold" style={{ flexShrink: 1 }}>{fullName(v)}</Text>
          {v.firstAider && <FirstAidMark />}
        </View>
        <Text variant="small" tone="mutedText" numberOfLines={1}>{[roles, v.suburb].filter(Boolean).join(" · ")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {v.status === "INACTIVE" ? <Chip tone="muted" small label="Inactive" /> : <TrainingChip status={v.training} small />}
        </View>
      </View>
    </RowCard>
  );
}
