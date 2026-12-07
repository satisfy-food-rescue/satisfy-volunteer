import { router } from "expo-router";
import { Linking, Pressable, View } from "react-native";

import type { AdminSessionDetail } from "@satisfy/core/api";
import { formatDate } from "@satisfy/core/dates";
import { fullName } from "@satisfy/core/domain";
import { callNumber } from "@/components/admin/rows";
import { QueryScreen } from "@/components/screen";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { adminActions, useAction, useAdminSession } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

/** One training session: who is booked in, and who came. Marking someone
 *  attended records the module for them. */
export function AdminSessionScreen({ id }: { id: string }) {
  const query = useAdminSession(id);
  return <QueryScreen query={query}>{(s) => <Detail s={s} />}</QueryScreen>;
}

function Detail({ s }: { s: AdminSessionDetail }) {
  const t = useTheme();
  return (
    <>
      <View style={{ gap: 4 }}>
        <Text variant="eyebrow" tone="tealText">Training session</Text>
        <Text variant="display" accessibilityRole="header">{s.moduleName}</Text>
      </View>
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Icon name="clock" size={18} color={t.lightBlue} />
          <Text variant="body" style={{ flex: 1 }}>{s.whenLabel}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Icon name="pin" size={18} color={t.lightBlue} />
          <Text variant="body" style={{ flex: 1 }}>{s.location}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Icon name="people" size={18} color={t.lightBlue} />
          <Text variant="body" style={{ flex: 1 }} tabular>{s.going} of {s.capacity} booked{s.declined ? `, ${s.declined} can't come` : ""}</Text>
        </View>
      </Card>
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Icon name="person" size={18} color={t.lightBlue} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="smallSemibold" tone="mutedText">Trainer</Text>
          <Text variant="body" tone={s.trainer ? "ink" : "mutedText"}>{s.trainer?.name ?? "Nobody yet"}</Text>
        </View>
        {!s.started && (
          <Button label={s.trainer ? "Change" : "Choose"} variant="outline" size="md" accessibilityHint="Picks who runs this session" onPress={() => router.push({ pathname: "/manage/trainer", params: { sessionId: s.id } })} />
        )}
      </Card>
      {s.notes && (
        <View style={{ padding: 14, borderRadius: radius.lg, borderCurve: "continuous", backgroundColor: t.tealTintSoft }}>
          <Text variant="body">{s.notes}</Text>
        </View>
      )}
      <Section title="Booked in">
        {!s.started && s.people.length > 0 && <Text variant="small" tone="mutedText">You can mark who came once it has started.</Text>}
        {s.started && s.nextDueISO && <Text variant="small" tone="mutedText">Attending makes it due again on {formatDate(s.nextDueISO)}.</Text>}
        {s.people.length === 0 ? (
          <EmptyLine text="Nobody booked in yet." />
        ) : (
          <Card padded={false}>
            {s.people.map((p, i) => <Person key={p.rsvpId} p={p} started={s.started} first={i === 0} />)}
          </Card>
        )}
      </Section>
      <Button label="Open on the website" icon="external" variant="ghost" onPress={() => Linking.openURL(s.webUrl)} accessibilityHint="Edit or cancel it in the admin" />
    </>
  );
}

function Person({ p, started, first }: { p: AdminSessionDetail["people"][number]; started: boolean; first: boolean }) {
  const t = useTheme();
  const mark = useAction(adminActions.markSession);
  const name = fullName(p);
  return (
    <View style={{ gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: t.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable onPress={() => router.push({ pathname: "/admin/volunteers/[id]", params: { id: p.volunteerId } })} accessibilityRole="button" accessibilityLabel={`${name}${p.attended ? ", attended" : ""}. Opens their profile.`} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Avatar person={p} size="sm" />
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="bodyBold">{name}</Text>
          </View>
        </Pressable>
        {p.phone && <Button label="Call" icon="phone" variant="outline" size="md" accessibilityHint={`Calls ${name}`} onPress={() => callNumber(p.phone!)} />}
      </View>
      {started && (
        <Button
          label={p.attended ? "Attended" : "Mark attended"}
          icon={p.attended ? "checkCircle" : "check"}
          variant={p.attended ? "primary" : "outline"}
          block
          loading={mark.isPending}
          accessibilityHint={p.attended ? "Clears it and removes the training record" : "Records the module for them"}
          onPress={() => mark.mutate({ rsvpId: p.rsvpId, attended: !p.attended })}
        />
      )}
    </View>
  );
}
