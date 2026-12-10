import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Pressable, View } from "react-native";

import type { ResourceItem } from "@satisfy/core/api";
import { RESOURCE_KINDS, RESOURCE_OWN_PAGE, RESOURCE_SECTION } from "@satisfy/core/domain";
import { QueryScreen } from "@/components/screen";
import { useToast } from "@/components/toast";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { EmptyState } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { useResources } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

/** Satisfy's health and safety information, policies, guides and videos on
 *  using the app, and more from Satisfy. Nothing here is signed or ticked.
 *  The policies are many, so they get one row that opens their own screen. */
export function ResourcesScreen() {
  const query = useResources();
  return (
    <QueryScreen query={query}>
      {({ resources }) => {
        const sections = RESOURCE_KINDS.map((kind) => ({ kind, items: resources.filter((r) => r.kind === kind) })).filter((s) => s.items.length > 0);
        return (
          <>
            <View style={{ gap: 8 }}>
              <Text variant="eyebrow" tone="tealText">
                Health and safety, policies and more
              </Text>
              <Text variant="body" tone="inkSoft">
                Satisfy&apos;s health and safety information, policies, guides and videos on using the volunteer app, and more from Satisfy. Have a look whenever you like: there is nothing to sign or tick.
              </Text>
            </View>
            {sections.length === 0 ? (
              <EmptyState icon="book" title="Nothing here yet" text="The coordinator adds health and safety information, policies, guides and videos here. We will let you know when something new arrives." />
            ) : (
              sections.map(({ kind, items }) => (
                <Section key={kind} title={RESOURCE_SECTION[kind].title}>
                  <Text variant="small" tone="mutedText" style={{ marginTop: -4 }}>
                    {RESOURCE_SECTION[kind].hint}
                  </Text>
                  {RESOURCE_OWN_PAGE[kind] ? (
                    <PageRow title={RESOURCE_SECTION[kind].title} items={items} />
                  ) : (
                    items.map((r) => <ResourceRow key={r.id} resource={r} />)
                  )}
                </Section>
              ))
            )}
          </>
        );
      }}
    </QueryScreen>
  );
}

/** Every policy, on a screen of its own. */
export function PoliciesScreen() {
  const query = useResources();
  return (
    <QueryScreen query={query}>
      {({ resources }) => {
        const policies = resources.filter((r) => r.kind === "POLICY");
        return (
          <>
            <Text variant="body" tone="inkSoft">
              {RESOURCE_SECTION.POLICY.hint} Have a look whenever you like: there is nothing to sign or tick.
            </Text>
            {policies.length === 0 ? (
              <EmptyState icon="document" title="No policies yet" text="The coordinator adds Satisfy's policies here." />
            ) : (
              <View style={{ gap: 8 }}>
                {policies.map((r) => (
                  <ResourceRow key={r.id} resource={r} />
                ))}
              </View>
            )}
          </>
        );
      }}
    </QueryScreen>
  );
}

/** One row standing for the policies' own screen. */
function PageRow({ title, items }: { title: string; items: ResourceItem[] }) {
  const t = useTheme();
  const fresh = items.filter((r) => r.isNew).length;
  return (
    <Pressable
      onPress={() => router.push("/resources/policies")}
      accessibilityRole="button"
      accessibilityLabel={`All ${title.toLowerCase()}, ${items.length}${fresh ? `, ${fresh} new` : ""}`}
      style={({ pressed }) => [rowStyle(t), { borderColor: pressed ? t.tealText : t.border }]}
    >
      <Icon name="document" size={20} color={t.tealText} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodySemibold">All {title.toLowerCase()}</Text>
        <Text variant="small" tone="mutedText" tabular>
          {items.length} to look through
        </Text>
      </View>
      {fresh > 0 && <Chip tone="good" label={`${fresh} new`} small />}
      <Icon name="chevronRight" size={16} color={t.mutedText} />
    </Pressable>
  );
}

const rowStyle = (t: ReturnType<typeof useTheme>) =>
  ({
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radius.card,
    borderCurve: "continuous",
    borderWidth: 1,
    backgroundColor: t.card,
  }) as const;

/** A page elsewhere with nothing written here opens straight away, as on
 *  the website; everything else opens its own screen. */
const opensDirectly = (r: ResourceItem) => r.linkKind === "PAGE" && r.paragraphs.length === 0 && r.viewUrl !== null;

function ResourceRow({ resource: r }: { resource: ResourceItem }) {
  const t = useTheme();
  const toast = useToast();
  const direct = opensDirectly(r);
  const open = async () => {
    if (!direct) {
      router.push({ pathname: "/resources/[id]", params: { id: r.id } });
      return;
    }
    try {
      await WebBrowser.openBrowserAsync(r.viewUrl!);
    } catch {
      toast.show("That page would not open. Check your connection and try again.", "error");
    }
  };
  return (
    <Pressable
      onPress={open}
      accessibilityRole={direct ? "link" : "button"}
      accessibilityLabel={`${r.title}${r.isNew ? ", new" : ""}, ${r.summary}`}
      accessibilityHint={direct ? "Opens in the browser" : undefined}
      style={({ pressed }) => [rowStyle(t), { borderColor: pressed ? t.tealText : t.border }]}
    >
      <Icon name={r.linkKind === "VIDEO" ? "play" : r.linkKind === "PAGE" ? "external" : "document"} size={20} color={t.tealText} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodySemibold">{r.title}</Text>
        <Text variant="small" tone="mutedText">
          {r.summary}
        </Text>
      </View>
      {r.isNew && <Chip tone="good" label="New" small />}
      {!direct && <Icon name="chevronRight" size={16} color={t.mutedText} />}
    </Pressable>
  );
}
