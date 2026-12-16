import { router } from "expo-router";
import { Pressable, View } from "react-native";

import type { LockItem } from "@satisfy/core/locks";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { TAB } from "@/lib/links";
import { summariseLocks, type LockFix } from "@/lib/locks";
import { radius, TAP, useTheme } from "@/theme";

const ACTIONS: Record<LockFix, { label: string; onPress: (moduleCode: string | null) => void }> = {
  induction: { label: "Finish my induction", onPress: () => router.push("/induction") },
  training: {
    label: "Go to my training",
    onPress: (code) => (code ? router.push({ pathname: "/module/[code]", params: { code } }) : router.navigate(TAB.training)),
  },
  harvestPool: { label: "Join the harvest pool", onPress: () => router.push("/harvest") },
  role: { label: "Ask to change my roles", onPress: () => router.push("/role-request") },
};

/** Why some shifts are locked, said once above the list rather than on every
 *  card, with the first step the volunteer can take themselves (the wording
 *  and order are shared with the web). Grey, as orange is kept for shifts
 *  that need cover. When the only locks are roles a coordinator adds there
 *  is nothing to do now, so it drops the heading and stays small. */
export function LockBanner({ locks, title = "Some shifts are locked for you" }: { locks: LockItem[]; title?: string }) {
  const t = useTheme();
  const summary = summariseLocks(locks);
  if (!summary) return null;
  const action = ACTIONS[summary.fix];
  return (
    <View style={{ flexDirection: "row", gap: 12, paddingTop: summary.rolesOnly ? 12 : 16, paddingBottom: 4, paddingHorizontal: 16, borderRadius: radius.card, borderCurve: "continuous", backgroundColor: t.neutralTint }}>
      <View style={{ paddingTop: 2 }}>
        <Icon name="lock" size={summary.rolesOnly ? 16 : 18} color={t.neutral} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        {!summary.rolesOnly && (
          <Text variant="bodyBold" accessibilityRole="header">
            {title}
          </Text>
        )}
        {summary.reasons.map((r) => (
          <Text key={r} variant="small" tone="inkSoft">
            {r}
          </Text>
        ))}
        <Pressable
          accessibilityRole="button"
          onPress={() => action.onPress(summary.moduleCode)}
          hitSlop={{ left: 8, right: 8 }}
          style={({ pressed }) => ({ minHeight: TAP, flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, opacity: pressed ? 0.6 : 1 })}
        >
          <Text variant="smallBold" tone="tealText">
            {action.label}
          </Text>
          <Icon name="chevronRight" size={13} color={t.tealText} />
        </Pressable>
      </View>
    </View>
  );
}
