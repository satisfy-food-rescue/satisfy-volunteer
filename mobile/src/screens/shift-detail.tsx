import { router } from "expo-router";
import { Linking, Pressable, View } from "react-native";

import type { ShiftDetail, SiteInduction } from "@satisfy/core/api";
import { formatDate, formatDayLong, formatTimeRange, relativeDays } from "@satisfy/core/dates";
import { fullName } from "@satisfy/core/domain";
import { Photo, shiftPhoto } from "@/components/photo";
import { QueryScreen } from "@/components/screen";
import { ShiftActions } from "@/components/shift/shift-actions";
import { DocumentBody } from "@/components/document";
import { FirstAidMark } from "@/components/first-aid-mark";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Icon, type IconName } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { actions, useAction, useSession, useShift } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

export function ShiftDetailScreen({ id }: { id: string }) {
  const query = useShift(id);
  const today = useSession().data?.today ?? "";
  return <QueryScreen query={query}>{(shift) => <Detail shift={shift} today={today} />}</QueryScreen>;
}

function Row({ icon, children }: { icon: IconName; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View style={{ paddingTop: 2 }}>
        <Icon name={icon} size={18} color={t.lightBlue} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>{children}</View>
    </View>
  );
}

function Detail({ shift, today }: { shift: ShiftDetail; today: string }) {
  const t = useTheme();
  return (
    <>
      <View style={{ gap: 16 }}>
        <Photo photo={shiftPhoto(shift.kind)} style={{ aspectRatio: 16 / 9, borderRadius: radius.card, borderCurve: "continuous" }} />
        <View style={{ gap: 4 }}>
          {/* How far off, since the card below gives the date. */}
          {today !== "" && (
            <Text variant="eyebrow" tone="tealText">
              {relativeDays(shift.iso, today)}
            </Text>
          )}
          <Text variant="display" accessibilityRole="header">
            {shift.name}
          </Text>
        </View>
      </View>

      <Card style={{ gap: 14 }}>
        <Row icon="clock">
          <Text variant="bodyBold">{formatDayLong(shift.iso)}</Text>
          <Text variant="body" tone="inkSoft" tabular>
            {formatTimeRange(shift.startTime, shift.endTime)}
          </Text>
        </Row>
        <Row icon="pin">
          <Text variant="body">{shift.location}</Text>
          {shift.volunteerDriven && (
            <Text variant="small" tone="mutedText">
              Fully volunteer-driven route
            </Text>
          )}
          {shift.mapUrl && (
            <Pressable
              onPress={() => Linking.openURL(shift.mapUrl!)}
              accessibilityRole="link"
              accessibilityLabel={`Directions to ${shift.location}`}
              hitSlop={8}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44, opacity: pressed ? 0.6 : 1 })}
            >
              <Icon name="directions" size={18} color={t.tealText} />
              <Text variant="bodySemibold" tone="tealText">Directions</Text>
            </Pressable>
          )}
        </Row>
        {shift.workingWith && (
          <Row icon="person">
            <Text variant="body">Working with {shift.workingWith}</Text>
          </Row>
        )}
        {shift.leadName && (
          <Row icon="person">
            <Text variant="body">Your harvest lead is {shift.leadName}</Text>
          </Row>
        )}
        {shift.stops.length > 0 && (
          <Row icon="store">
            <Text variant="body">{shift.stops.join(", ")}</Text>
          </Row>
        )}
        <Row icon="people">
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <Text variant="body" tabular>
              {shift.confirmedCount} of {shift.capacity} places filled
            </Text>
            {shift.isGap && <Chip tone="warn" icon="cover" small label={`Needs ${shift.shortBy} more`} />}
          </View>
        </Row>
      </Card>

      {shift.notes && (
        <View style={{ gap: 8, padding: 16, borderRadius: radius.card, borderCurve: "continuous", backgroundColor: t.tealTintSoft }}>
          <Text variant="eyebrow" tone="tealDeep">
            From the coordinator
          </Text>
          <Text variant="body">{shift.notes}</Text>
        </View>
      )}

      {shift.isGap && shift.causes.length > 0 && (
        <View style={{ padding: 14, borderRadius: radius.lg, borderCurve: "continuous", backgroundColor: t.orangeTint }}>
          <Text variant="smallSemibold" tone="orangeText">
            {shift.causes.join(". ")}.
          </Text>
        </View>
      )}

      {shift.siteInduction && <SiteInductionCard shift={shift} induction={shift.siteInduction} />}

      <ShiftActions shift={shift} />

      {shift.attendance && (
        <Pressable
          onPress={() => router.push({ pathname: "/attendance/[id]", params: { id: shift.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${shift.attendance.leading ? "You're leading this harvest" : "Harvest attendance"}. See the crew and mark who turned up.`}
          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: radius.card, borderCurve: "continuous", borderWidth: 1, borderColor: t.tealTint, backgroundColor: pressed ? t.tealTint : t.tealTintSoft })}
        >
          <Icon name="attendance" size={22} color={t.tealText} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyBold">{shift.attendance.leading ? "You're leading this harvest" : "Harvest attendance"}</Text>
            <Text variant="small" tone="inkSoft">
              See the crew and mark who turned up.
            </Text>
          </View>
          <Icon name="chevronRight" size={18} color={t.mutedText} />
        </Pressable>
      )}

      <Section title="Who's on">
        {shift.crewPrivate ? (
          <EmptyLine text={privateCrewText(shift)} />
        ) : shift.crew.length === 0 ? (
          <EmptyLine text="Nobody yet. Be the first." />
        ) : (
          <Card padded={false}>
            {shift.crew.map((c, i) => (
              <View
                key={c.assignmentId}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.border }}
              >
                <Avatar person={c} size="sm" />
                <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text variant="bodySemibold" style={{ flexShrink: 1 }}>
                    {c.isMe ? "You" : fullName(c)}
                  </Text>
                  {c.firstAider && <FirstAidMark />}
                </View>
                {c.source === "COVER" && <Chip tone="info" small label="Covering" />}
                {c.source === "REGULAR" && (
                  <Text variant="caption" tone="mutedText">
                    Regular
                  </Text>
                )}
              </View>
            ))}
          </Card>
        )}
      </Section>
    </>
  );
}

/** A harvest's site induction: always there to look back over, with where
 *  the volunteer stands and, once signed up, a button to accept it when they
 *  have not (a coordinator put them on, or it changed since). */
function SiteInductionCard({ shift, induction }: { shift: ShiftDetail; induction: SiteInduction }) {
  const t = useTheme();
  const accept = useAction(actions.acceptSiteInduction);
  const signedUp = shift.action.kind === "MINE";
  const upcoming = shift.action.kind !== "PAST" && shift.action.kind !== "CANCELLED";
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name="siteSafety" size={20} color={t.tealText} />
        <Text variant="heading" accessibilityRole="header">
          Site induction
        </Text>
      </View>
      {induction.current ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Icon name="checkCircle" size={18} color={t.greenText} />
          <Text variant="bodySemibold" tone="greenText" style={{ flex: 1 }}>
            You accepted this on {formatDate(induction.acceptedISO!)}. It is here to look back over any time.
          </Text>
        </View>
      ) : induction.acceptedISO ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Icon name="alert" size={18} color={t.orangeText} />
          <Text variant="bodySemibold" tone="orangeText" style={{ flex: 1 }}>
            This has changed since you accepted it on {formatDate(induction.acceptedISO)}. Please read it again.
          </Text>
        </View>
      ) : (
        <Text variant="body" tone="inkSoft">
          Health and safety for this site. {signedUp ? "Please read it before the day and accept it." : "Read it, then tick that you accept it to sign up."}
        </Text>
      )}
      <DocumentBody doc={induction} />
      {signedUp && upcoming && !induction.current && <Button label="I have read it and accept it" block loading={accept.isPending} onPress={() => accept.mutate(shift.id)} />}
    </Card>
  );
}

/** Harvest crews are private: how many are going, and whether you are. */
function privateCrewText(shift: ShiftDetail): string {
  const going = shift.confirmedCount;
  const mine = shift.crew.some((c) => c.isMe);
  if (going === 0) return "Nobody yet. Be the first.";
  const others = going - (mine ? 1 : 0);
  const count = mine ? (others === 0 ? "Just you so far." : `You and ${others} ${others === 1 ? "other picker" : "other pickers"}.`) : `${going} ${going === 1 ? "picker" : "pickers"} going.`;
  return `${count} Names are kept private on harvests.`;
}
