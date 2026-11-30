import { router } from "expo-router";
import { Pressable, View } from "react-native";

import type { DocumentItem } from "@satisfy/core/api";
import { formatDate } from "@satisfy/core/dates";
import { QueryScreen } from "@/components/screen";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { EmptyState } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { useAgreements } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

/** What the volunteer signed, or read and understood, during induction,
 *  always the latest version. */
export function AgreementsScreen() {
  const query = useAgreements();
  return (
    <QueryScreen query={query}>
      {({ agreements }) => (
        <>
          <View style={{ gap: 8 }}>
            <Text variant="eyebrow" tone="tealText">
              From your induction
            </Text>
            <Text variant="body" tone="inkSoft">
              What you signed, or read and understood, during your induction, always the latest version. When one changes, we ask you to read it again on your induction page.
            </Text>
          </View>
          {agreements.length === 0 ? (
            <EmptyState icon="signature" title="Nothing here yet" text="The coordinator adds the agreements for your roles here as they are published." />
          ) : (
            <View style={{ gap: 8 }}>
              {agreements.map((d) => (
                <AgreementRow key={d.id} doc={d} />
              ))}
            </View>
          )}
        </>
      )}
    </QueryScreen>
  );
}

function AgreementRow({ doc: d }: { doc: DocumentItem }) {
  const t = useTheme();
  const signs = d.acceptance !== "READ";
  const line = d.needsAction
    ? d.version > 1
      ? `Updated ${formatDate(d.versionISO)}`
      : d.summary
    : d.readISO
      ? `${signs ? "Signed" : "Read and understood"} ${formatDate(d.readISO)}`
      : d.summary;
  const chip = signs ? "To sign" : "To read";
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/agreements/[id]", params: { id: d.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${d.title}, ${d.needsAction ? chip : signs ? "Signed" : "Read"}, ${line}`}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 64,
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderRadius: radius.card,
        borderCurve: "continuous",
        borderWidth: 1,
        borderColor: pressed ? t.tealText : t.border,
        backgroundColor: t.card,
      })}
    >
      <Icon name="signature" size={20} color={t.tealText} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodySemibold">{d.title}</Text>
        <Text variant="small" tone="mutedText">
          {line}
        </Text>
      </View>
      {d.needsAction ? <Chip tone="info" label={chip} small /> : <Icon name="checkCircle" size={20} color={t.greenText} />}
      <Icon name="chevronRight" size={16} color={t.mutedText} />
    </Pressable>
  );
}
