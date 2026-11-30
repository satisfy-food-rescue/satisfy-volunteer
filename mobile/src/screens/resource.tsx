import { View } from "react-native";

import type { ResourceItem } from "@satisfy/core/api";
import { RESOURCE_SECTION } from "@satisfy/core/domain";
import { DocumentBody } from "@/components/document";
import { QueryScreen } from "@/components/screen";
import { Text } from "@/components/ui/text";
import { useResource } from "@/lib/queries";

/** A resource: its words, then the document, video or page it links to. */
export function ResourceScreen({ id }: { id: string }) {
  const query = useResource(id);
  return <QueryScreen query={query}>{(resource) => <Resource resource={resource} />}</QueryScreen>;
}

function Resource({ resource: r }: { resource: ResourceItem }) {
  return (
    <>
      <View style={{ gap: 8 }}>
        <Text variant="eyebrow" tone="tealText">
          {RESOURCE_SECTION[r.kind].title}
        </Text>
        <Text variant="display" accessibilityRole="header">
          {r.title}
        </Text>
        <Text variant="body" tone="inkSoft">
          {r.summary}
        </Text>
      </View>
      <DocumentBody doc={r} />
    </>
  );
}
