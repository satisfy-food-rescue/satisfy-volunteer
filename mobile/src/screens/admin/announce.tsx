import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";

import type { AudienceInput } from "@satisfy/core/api";
import { ROLE_LABEL, VOLUNTEER_ROLE_CHOICES, type VolunteerRole } from "@satisfy/core/domain";
import { QueryScreen } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CheckRow } from "@/components/ui/check-row";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/text";
import { plural } from "@/lib/format";
import { adminActions, useAction, useAnnouncementOptions, useAudiencePreview } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

type Kind = AudienceInput["audience"];

/** A message to a group of volunteers, by email and, if asked, to their
 *  phones. Opened from a shift, it starts with that shift's crew. */
export function AnnounceScreen() {
  const { shiftId } = useLocalSearchParams<{ shiftId?: string }>();
  const query = useAnnouncementOptions();
  return <QueryScreen query={query}>{({ shiftTypes }) => <Compose shiftId={shiftId ?? null} shiftTypes={shiftTypes} />}</QueryScreen>;
}

function Choice({ label, selected, onPress, multi = false }: { label: string; selected: boolean; onPress: () => void; multi?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multi ? "checkbox" : "radio"}
      accessibilityState={multi ? { checked: selected } : { selected }}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: radius.lg, borderCurve: "continuous", borderWidth: selected ? 2 : 1, borderColor: selected ? t.primary : t.border, backgroundColor: selected ? t.tealTint : pressed ? t.muted : t.card })}
    >
      <Icon name={selected ? "checkCircle" : "circle"} size={18} color={selected ? t.tealDeep : t.mutedText} />
      <Text variant="bodySemibold" tone={selected ? "tealDeep" : "ink"} style={{ flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

function Compose({ shiftId, shiftTypes }: { shiftId: string | null; shiftTypes: { id: string; name: string }[] }) {
  const [kind, setKind] = useState<Kind>(shiftId ? "SHIFT" : "ALL");
  const [roles, setRoles] = useState<VolunteerRole[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [push, setPush] = useState(true);
  const target: AudienceInput | null =
    kind === "ALL" ? { audience: "ALL" }
    : kind === "SHIFT" ? (shiftId ? { audience: "SHIFT", shiftId } : null)
    : kind === "ROLES" ? (roles.length ? { audience: "ROLES", roles } : null)
    : templateId ? { audience: "SHIFT_TYPE", templateId } : null;
  const preview = useAudiencePreview(target);
  const send = useAction(adminActions.announce, { onSuccess: () => router.back() });
  const count = target ? preview.data?.count : undefined;
  const ready = target !== null && !!count && subject.trim().length >= 3 && body.trim().length >= 10;
  const toggleRole = (r: VolunteerRole) => setRoles((rs) => (rs.includes(r) ? rs.filter((x) => x !== r) : [...rs, r]));
  const confirm = () => {
    if (!target || !count) return;
    Alert.alert(`Send to ${plural(count, "volunteer", "volunteers")}?`, push ? "They are emailed, and sent a push notification if they use the app." : "They are emailed.", [
      { text: "Not yet", style: "cancel" },
      { text: "Send", onPress: () => send.mutate({ subject: subject.trim(), body: body.trim(), push, target }) },
    ]);
  };

  return (
    <>
      <Section title="Who it goes to">
        <View style={{ gap: 8 }} accessibilityRole="radiogroup">
          {shiftId && <Choice label="This shift's crew" selected={kind === "SHIFT"} onPress={() => setKind("SHIFT")} />}
          <Choice label="All active volunteers" selected={kind === "ALL"} onPress={() => setKind("ALL")} />
          <Choice label="Some roles" selected={kind === "ROLES"} onPress={() => setKind("ROLES")} />
          {shiftTypes.length > 0 && <Choice label="Everyone on a shift type" selected={kind === "SHIFT_TYPE"} onPress={() => setKind("SHIFT_TYPE")} />}
        </View>
        {kind === "ROLES" && (
          <Card style={{ gap: 8 }}>
            {VOLUNTEER_ROLE_CHOICES.map((r) => <Choice key={r} multi label={r === "HARVEST" ? "Harvest pool" : ROLE_LABEL[r]} selected={roles.includes(r)} onPress={() => toggleRole(r)} />)}
          </Card>
        )}
        {kind === "SHIFT_TYPE" && (
          <Card style={{ gap: 8 }}>
            <Text variant="small" tone="mutedText">Its regulars, and everyone booked on its upcoming shifts.</Text>
            {shiftTypes.map((s) => <Choice key={s.id} label={s.name} selected={templateId === s.id} onPress={() => setTemplateId(s.id)} />)}
          </Card>
        )}
        <Text variant="small" tone={count === 0 ? "bad" : "inkSoft"} accessibilityLiveRegion="polite">
          {!target ? "Pick who it goes to." : preview.error ? preview.error.message : count === undefined ? "Counting..." : count === 0 ? "Nobody matches that yet." : `${plural(count, "volunteer", "volunteers")}: ${preview.data!.names.join(", ")}${count > preview.data!.names.length ? ` and ${count - preview.data!.names.length} more` : ""}.`}
        </Text>
      </Section>

      <Section title="Message">
        <Field label="Subject" value={subject} onChangeText={setSubject} maxLength={120} placeholder="e.g. Lemon picking moved to Sunday" />
        <Field label="Message" value={body} onChangeText={setBody} maxLength={5000} multiline placeholder="Write it as you would an email." style={{ minHeight: 160 }} />
        <CheckRow checked={push} onToggle={() => setPush((p) => !p)}>
          <Text variant="body">Also send it to their phones, for anyone using the app</Text>
        </CheckRow>
      </Section>

      <Button label="Send" icon="send" block disabled={!ready} loading={send.isPending} onPress={confirm} />
    </>
  );
}
