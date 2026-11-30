import { router } from "expo-router";
import { View } from "react-native";

import type { DocumentItem } from "@satisfy/core/api";
import { formatDate } from "@satisfy/core/dates";
import { ChangeNote, DocumentBody } from "@/components/document";
import { QueryScreen } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useAgreement } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

/** An agreement, to read again at any time. Agreements are signed together
 *  on the induction. */
export function AgreementScreen({ id }: { id: string }) {
  const query = useAgreement(id);
  return <QueryScreen query={query}>{(doc) => <Agreement doc={doc} />}</QueryScreen>;
}

function Agreement({ doc: d }: { doc: DocumentItem }) {
  const t = useTheme();
  const reads = d.acceptance === "READ";
  const updated = d.needsAction && d.readVersion !== null;
  return (
    <>
      <View style={{ gap: 8 }}>
        <Text variant="eyebrow" tone="tealText">
          {reads ? "Read and understood" : "Agreement"}
        </Text>
        <Text variant="display" accessibilityRole="header">
          {d.title}
        </Text>
        <Text variant="body" tone="inkSoft">
          {d.summary}
        </Text>
      </View>
      {updated && d.versionNote && <ChangeNote lead={`Updated ${formatDate(d.versionISO)}.`} note={d.versionNote} />}
      <DocumentBody doc={d} />
      {!d.needsAction ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ paddingTop: 1 }}>
            <Icon name="checkCircle" size={20} color={t.greenText} />
          </View>
          <Text variant="bodySemibold" tone="greenText" style={{ flex: 1 }}>
            {reads ? "You confirmed you read and understood this" : "You signed this"}
            {d.readISO ? ` on ${formatDate(d.readISO)}` : ""}.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 12, padding: 16, borderRadius: radius.card, borderCurve: "continuous", borderWidth: 1, borderColor: t.tealTint, backgroundColor: t.tealTintSoft }}>
          <Text variant="body">
            {reads
              ? `${updated ? "This has been updated. Please read the new version." : "You have not confirmed reading this yet."} You tick to say you have read and understood it on your induction page.`
              : `${updated ? "This agreement has been updated. Please sign the new version." : "You have not signed this yet."} Agreements are signed together on your induction page.`}
          </Text>
          <Button label={reads ? "Go to my induction" : "Read and sign"} icon={reads ? "induction" : "signature"} block onPress={() => router.push("/induction")} />
        </View>
      )}
    </>
  );
}
