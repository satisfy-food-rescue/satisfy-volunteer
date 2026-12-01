import { router, type Href } from "expo-router";
import { Linking, Pressable, View } from "react-native";

import type { AdminSessionSummary, AdminShiftSummary } from "@satisfy/core/api";
import { formatDay, formatTimeRange } from "@satisfy/core/dates";
import { KindTile } from "@/components/shift/kind-tile";
import { Chip } from "@/components/ui/chip";
import { Icon, type IconName } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { plural } from "@/lib/format";
import { radius, useTheme } from "@/theme";

/** A tappable card row: what the coordinator lists are made of. */
export function RowCard({ onPress, label, highlight, children }: { onPress: () => void; label: string; highlight?: "warn" | "draft"; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 14,
        borderRadius: radius.card,
        borderCurve: "continuous",
        borderWidth: 1,
        borderStyle: highlight === "draft" ? "dashed" : "solid",
        borderColor: highlight === "warn" ? t.orange : highlight === "draft" ? t.tealText : t.border,
        backgroundColor: pressed ? t.cardSunk : t.card,
      })}
    >
      {children}
      <Icon name="chevronRight" size={16} color={t.mutedText} />
    </Pressable>
  );
}

/** Where a shift stands, in words: drafts, cancellations and gaps first. */
export function shiftStatus(s: AdminShiftSummary): { tone: "good" | "warn" | "info" | "neutral" | "bad"; label: string; icon: IconName } {
  if (s.status === "CANCELLED") return { tone: "neutral", label: "Cancelled", icon: "cancelled" };
  if (s.status === "DRAFT") return { tone: "info", label: "Draft", icon: "draft" };
  if (s.toMark > 0) return { tone: "warn", label: `${s.toMark} to mark`, icon: "attendance" };
  // Harvests are filled by signing up, not covered, as on the website.
  if (s.isShort) return { tone: "warn", label: s.isGap ? `Needs ${s.shortBy} more` : `${s.shortBy} to fill`, icon: s.isGap ? "cover" : "people" };
  return { tone: "good", label: s.confirmedCount >= s.capacity ? "Full" : "Covered", icon: "checkCircle" };
}

/** A shift on the coordinator's roster. */
export function AdminShiftRow({ shift: s, showDate = false, note }: { shift: AdminShiftSummary; showDate?: boolean; note?: string }) {
  const status = shiftStatus(s);
  const when = `${showDate ? `${formatDay(s.iso)}, ` : ""}${formatTimeRange(s.startTime, s.endTime)}`;
  // Kept on one line: "0 of\n1" reads badly.
  const crew = `${s.confirmedCount}\u00a0of\u00a0${s.capacity}`;
  return (
    <RowCard
      onPress={() => router.push({ pathname: "/admin/shift/[id]", params: { id: s.id } })}
      label={[s.name, when, status.label, `${crew} on the crew`, s.leadName ? `led by ${s.leadName}` : null, note].filter(Boolean).join(", ")}
      highlight={s.status === "DRAFT" ? "draft" : s.isShort && s.status === "SCHEDULED" ? "warn" : undefined}
    >
      <KindTile kind={s.kind} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="bodyBold" numberOfLines={2}>{s.name}</Text>
        <Text variant="small" tone="inkSoft" tabular>{when} · {crew}</Text>
        {(note || s.leadName) && <Text variant="small" tone="mutedText" numberOfLines={2}>{note ?? `Led by ${s.leadName}`}</Text>}
        <View style={{ flexDirection: "row" }}>
          <Chip tone={status.tone} icon={status.icon} label={status.label} small />
        </View>
      </View>
    </RowCard>
  );
}

/** A training session on the coordinator's roster. */
export function AdminSessionRow({ session: s, showDate = false }: { session: AdminSessionSummary; showDate?: boolean }) {
  const t = useTheme();
  const when = showDate ? s.whenLabel : s.timeLabel;
  return (
    <RowCard
      onPress={() => router.push({ pathname: "/admin/sessions/[id]", params: { id: s.id } })}
      label={[`Training: ${s.moduleName}`, when, s.location, `${s.going} of ${s.capacity} booked`, s.toMark > 0 ? `${s.toMark} to mark` : null].filter(Boolean).join(", ")}
    >
      <View style={{ width: 44, height: 44, borderRadius: radius.md, borderCurve: "continuous", backgroundColor: t.tealTint, alignItems: "center", justifyContent: "center" }}>
        <Icon name="training" size={22} color={t.tealDeep} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="bodyBold" numberOfLines={2}>{s.moduleName}</Text>
        <Text variant="small" tone="inkSoft" tabular>{when} · {`${s.going}\u00a0of\u00a0${s.capacity}\u00a0booked`}</Text>
        <Text variant="small" tone="mutedText" numberOfLines={1}>{s.location}</Text>
        {s.toMark > 0 && (
          <View style={{ flexDirection: "row" }}>
            <Chip tone="warn" icon="attendance" label={`${s.toMark} to mark`} small />
          </View>
        )}
      </View>
    </RowCard>
  );
}

/** A plain row in a grouped list: an icon, a title and where it goes. */
export function NavRow({ icon, title, detail, href, url, count, first }: { icon: IconName; title: string; detail?: string; href?: Href; url?: string; count?: number; first?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => (url ? Linking.openURL(url) : href && router.push(href))}
      accessibilityRole={url ? "link" : "button"}
      accessibilityLabel={[title, detail, count ? plural(count, "waiting", "waiting") : null].filter(Boolean).join(", ")}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, minHeight: 56, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: t.border, backgroundColor: pressed ? t.cardSunk : "transparent" })}
    >
      <Icon name={icon} size={20} color={t.tealText} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodySemibold">{title}</Text>
        {detail && <Text variant="small" tone="mutedText">{detail}</Text>}
      </View>
      {!!count && (
        <View style={{ minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 12, backgroundColor: t.orange, alignItems: "center", justifyContent: "center" }}>
          <Text variant="labelBold" tone="onOrange" tabular>{count}</Text>
        </View>
      )}
      <Icon name={url ? "external" : "chevronRight"} size={16} color={t.mutedText} />
    </Pressable>
  );
}

/** A number with what it counts, in a row of three. */
export function Stat({ value, label, tone = "ink" }: { value: number | string; label: string; tone?: "ink" | "orangeText" }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, gap: 2, padding: 12, borderRadius: radius.lg, borderCurve: "continuous", backgroundColor: t.card, borderWidth: 1, borderColor: t.border }} accessible accessibilityLabel={`${value} ${label}`}>
      <Text variant="display" tone={tone} tabular>{value}</Text>
      <Text variant="small" tone="mutedText">{label}</Text>
    </View>
  );
}

/** A round button with only an icon, for a row that has no room for a
 *  label. `label` is what screen readers say. */
export function IconButton({ icon, label, hint, onPress }: { icon: IconName; label: string; hint?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: t.input, backgroundColor: pressed ? t.muted : t.card })}
    >
      <Icon name={icon} size={18} color={t.tealText} />
    </Pressable>
  );
}

/** Calls a phone number from the phone. */
export function callNumber(phone: string) {
  return Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`);
}

/** Opens a text message to a phone number. */
export function textNumber(phone: string) {
  return Linking.openURL(`sms:${phone.replace(/[^\d+]/g, "")}`);
}
