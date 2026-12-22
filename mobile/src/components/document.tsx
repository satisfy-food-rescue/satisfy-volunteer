import * as WebBrowser from "expo-web-browser";
import { View } from "react-native";

import type { DocumentItem } from "@satisfy/core/api";
import type { SiteInductionImage } from "@satisfy/core/site-form";
import type { LinkKind } from "@satisfy/core/documents";
import { useTheme } from "@/theme";

import { SiteImage } from "./site-image";
import { useToast } from "./toast";
import { Button } from "./ui/button";
import { Text } from "./ui/text";

const OPEN_LABEL: Record<LinkKind, string> = { DOCUMENT: "Open the document", VIDEO: "Watch the video", PAGE: "Open the page" };

/** An agreement or resource: the words written with it, then the document
 *  itself, which lives in Google Drive and opens in the in-app browser so it
 *  is always the board's latest, or the video or page it links to. */
export function DocumentBody({ doc }: { doc: { paragraphs: string[]; viewUrl: string | null; linkKind?: LinkKind | null; images?: SiteInductionImage[] } }) {
  const toast = useToast();
  const viewUrl = doc.viewUrl;
  const open = async () => {
    try {
      await WebBrowser.openBrowserAsync(viewUrl!);
    } catch {
      toast.show(`That ${doc.linkKind === "VIDEO" ? "video" : doc.linkKind === "PAGE" ? "page" : "document"} would not open. Check your connection and try again.`, "error");
    }
  };
  return (
    <View style={{ gap: 12 }}>
      {doc.paragraphs.map((p, i) => (
        <Text key={i} variant="body">
          {p}
        </Text>
      ))}
      {doc.images?.map((i) => (
        <View key={i.id} style={{ gap: 6 }}>
          <SiteImage image={i} label={i.caption ? `${i.label}: ${i.caption}` : i.label} />
          <Text variant="smallBold">{i.label}</Text>
          {i.caption !== "" && <Text variant="small" tone="inkSoft">{i.caption}</Text>}
        </View>
      ))}
      {viewUrl && <Button label={OPEN_LABEL[doc.linkKind ?? "DOCUMENT"]} icon={doc.linkKind === "VIDEO" ? "play" : "external"} variant="outline" block accessibilityHint="Opens in the browser" onPress={open} />}
    </View>
  );
}

/** What changed in a new version, shown to anyone who read an older one.
 *  `lead` is the bold start, e.g. "What changed:". */
export function ChangeNote({ lead, note }: { lead: string; note: string }) {
  const t = useTheme();
  return (
    <View style={{ padding: 14, borderRadius: 14, borderCurve: "continuous", backgroundColor: t.orangeTint }}>
      <Text variant="small">
        <Text variant="smallBold">{lead}</Text> {note}
      </Text>
    </View>
  );
}

/** An agreement to sign for the first time, or again after an update. */
export function agreementState(doc: DocumentItem): "UNSIGNED" | "UPDATED" | "SIGNED" {
  return !doc.needsAction ? "SIGNED" : doc.readVersion === null ? "UNSIGNED" : "UPDATED";
}
