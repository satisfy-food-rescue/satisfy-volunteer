import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";

import type { MyPlace, ShiftSummary } from "@satisfy/core/api";
import { Button } from "@/components/ui/button";
import { CheckRow } from "@/components/ui/check-row";
import { Icon, type IconName } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { TAB } from "@/lib/links";
import { actions, useAction } from "@/lib/queries";
import { radius, TAP, useTheme } from "@/theme";

/** Once the day is under way: signed in or out by the lead, or marked as
 *  not there. Nothing to cancel by then. */
const ON_THE_DAY: Record<Exclude<MyPlace, "BOOKED">, { icon: IconName; text: string; tone: "greenText" | "neutral" }> = {
  SIGNED_IN: { icon: "checkCircle", text: "You're signed in", tone: "greenText" },
  SIGNED_OUT: { icon: "signOut", text: "You've signed out. Thanks for coming.", tone: "greenText" },
  ATTENDED: { icon: "checkCircle", text: "You've been marked as attended. Thanks for coming.", tone: "greenText" },
  NO_SHOW: { icon: "xCircle", text: "You've been marked as not there. If that's wrong, let your lead know.", tone: "neutral" },
};

/** What I can do with a shift. The server decides which case applies, using
 *  the same booking rules as the web app. */
export function ShiftActions({ shift, compact = false }: { shift: ShiftSummary; compact?: boolean }) {
  const t = useTheme();
  const book = useAction(actions.book);
  const cancel = useAction(actions.cancel);
  const a = shift.action;

  switch (a.kind) {
    case "PAST":
      return null;
    case "CANCELLED":
      return (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name="cancelled" size={20} color={t.neutral} />
          <Text variant="bodySemibold" tone="neutral">
            This shift has been cancelled.
          </Text>
        </View>
      );
    case "MINE": {
      const place = a.place ?? "BOOKED";
      if (place !== "BOOKED") {
        const day = ON_THE_DAY[place];
        return (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ paddingTop: 2 }}>
              <Icon name={day.icon} size={20} color={t[day.tone]} />
            </View>
            <Text variant="bodySemibold" tone={day.tone} style={{ flex: 1 }}>
              {day.text}
            </Text>
          </View>
        );
      }
      return (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="checkCircle" size={20} color={t.greenText} />
            <Text variant="bodySemibold" tone="greenText">
              {a.leading ? "You're leading this harvest" : a.source === "REGULAR" ? "This is your regular slot" : a.source === "COVER" ? "You're covering this shift" : "You're booked on"}
            </Text>
          </View>
          {!compact &&
            (a.leading ? (
              <Text variant="small" tone="mutedText">
                Can&apos;t make it? Let a coordinator know, so they can find another lead.
              </Text>
            ) : a.source === "REGULAR" ? (
              <Button
                label="Going to be away? Mark me away"
                variant="outline"
                block
                onPress={() => router.push({ pathname: "/mark-away", params: { start: shift.iso } })}
              />
            ) : (
              <Button
                label="Cancel my booking"
                variant="outline"
                block
                loading={cancel.isPending}
                onPress={() =>
                  Alert.alert("Cancel this booking?", "The shift goes back on the roster for someone else.", [
                    { text: "Keep it", style: "cancel" },
                    { text: "Cancel booking", style: "destructive", onPress: () => cancel.mutate(a.assignmentId) },
                  ])
                }
              />
            ))}
        </View>
      );
    }
    case "BLOCKED":
      return (
        // Grey: orange is kept for shifts that need cover.
        <View style={{ gap: 12, padding: 16, borderRadius: radius.xl, borderCurve: "continuous", backgroundColor: t.neutralTint }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ paddingTop: 2 }}>
              <Icon name="lock" size={18} color={t.neutral} />
            </View>
            <Text variant="bodySemibold" style={{ flex: 1 }}>
              {a.reason}
            </Text>
          </View>
          {a.fix === "harvestPool" ? (
            <Button label="Join the harvest pool" variant="outline" block onPress={() => router.push("/harvest")} />
          ) : a.fix === "role" ? (
            <Button label="Ask to change my roles" variant="outline" block onPress={() => router.push("/role-request")} />
          ) : a.fix === "induction" ? (
            <Button label="Finish my induction" variant="outline" block onPress={() => router.push("/induction")} />
          ) : (
            <Button
              label="Go to my training"
              variant="outline"
              block
              onPress={() => router.push(a.moduleCode ? { pathname: "/module/[code]", params: { code: a.moduleCode } } : TAB.training)}
            />
          )}
        </View>
      );
    case "FULL":
      return (
        <Text variant="bodySemibold" tone="mutedText">
          This shift is full.
        </Text>
      );
    case "BOOK":
      // One shift a day: say which one before they try, not after.
      if (a.sameDay) {
        const other = a.sameDay;
        return (
          <Pressable
            accessibilityRole="link"
            accessibilityHint="Opens that shift"
            onPress={() => router.push({ pathname: "/shift/[id]", params: { id: other.id } })}
            style={({ pressed }) => ({ flexDirection: "row", gap: 8, minHeight: TAP, alignItems: "center", opacity: pressed ? 0.6 : 1 })}
          >
            <Icon name="calendarAway" size={18} color={t.neutral} />
            <Text variant="small" tone="inkSoft" style={{ flex: 1 }}>
              You&apos;re already on{" "}
              <Text variant="smallBold" tone="tealText">
                {other.name}
              </Text>{" "}
              that day, and it&apos;s one shift a day.
            </Text>
          </Pressable>
        );
      }
      // From a list, open the harvest so its site induction can be read.
      if (a.siteInduction) return compact ? <Button label="Read the site induction to sign up" variant="outline" block onPress={() => router.push({ pathname: "/shift/[id]", params: { id: shift.id } })} /> : <SignUpWithInduction shiftId={shift.id} />;
      return (
        <Button
          label={a.cover ? "I can cover this" : shift.kind === "HARVEST" ? "Sign me up" : "Book this shift"}
          icon={a.cover ? "cover" : undefined}
          variant={a.cover ? "cover" : "primary"}
          block
          loading={book.isPending}
          onPress={() => book.mutate(shift.id)}
        />
      );
  }
}

/** Signing up for a harvest with a site induction: they tick that they have
 *  read it (it is on the screen above) before the button works. */
function SignUpWithInduction({ shiftId }: { shiftId: string }) {
  const [accepted, setAccepted] = useState(false);
  const book = useAction(actions.bookAccepting);
  return (
    <View style={{ gap: 12 }}>
      <CheckRow checked={accepted} onToggle={() => setAccepted(!accepted)}>
        I have read the site induction above and accept it.
      </CheckRow>
      <Button label="Sign me up" block disabled={!accepted} loading={book.isPending} onPress={() => book.mutate(shiftId)} />
    </View>
  );
}
