import { View } from "react-native";

import type { ShiftDetail } from "@satisfy/core/api";
import { formatDayLong, formatTimeRange, relativeDays } from "@satisfy/core/dates";
import { fullName } from "@satisfy/core/domain";
import { Photo, shiftPhoto } from "@/components/photo";
import { QueryScreen } from "@/components/screen";
import { ShiftActions } from "@/components/shift/shift-actions";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Icon, type IconName } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { useSession, useShift } from "@/lib/queries";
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
        </Row>
        {shift.workingWith && (
          <Row icon="person">
            <Text variant="body">Working with {shift.workingWith}</Text>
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

      <ShiftActions shift={shift} />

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
                <Text variant="bodySemibold" style={{ flex: 1 }}>
                  {c.isMe ? "You" : fullName(c)}
                </Text>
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

/** Harvest crews are private: how many are going, and whether you are. */
function privateCrewText(shift: ShiftDetail): string {
  const going = shift.confirmedCount;
  const mine = shift.crew.some((c) => c.isMe);
  if (going === 0) return "Nobody yet. Be the first.";
  const others = going - (mine ? 1 : 0);
  const count = mine ? (others === 0 ? "Just you so far." : `You and ${others} ${others === 1 ? "other picker" : "other pickers"}.`) : `${going} ${going === 1 ? "picker" : "pickers"} going.`;
  return `${count} Names are kept private on harvests.`;
}
