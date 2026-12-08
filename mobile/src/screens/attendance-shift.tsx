import { Linking, View } from "react-native";

import type { AttendanceDetail, AttendancePerson } from "@satisfy/core/api";
import { formatDayLong, formatTimeRange } from "@satisfy/core/dates";
import { ATTENDANCE_DAYS_AFTER, fullName } from "@satisfy/core/domain";
import { QueryScreen } from "@/components/screen";
import { FirstAidMark } from "@/components/first-aid-mark";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { actions, useAction, useAttendanceShift } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

/** One harvest's crew: call them, and mark who turned up. */
export function AttendanceShiftScreen({ id }: { id: string }) {
  const query = useAttendanceShift(id);
  return <QueryScreen query={query}>{(d) => <Detail d={d} />}</QueryScreen>;
}

function Detail({ d }: { d: AttendanceDetail }) {
  const t = useTheme();
  return (
    <>
      <View style={{ gap: 4 }}>
        <Text variant="eyebrow" tone="tealText">{d.leading ? "You're leading" : "Harvest attendance"}</Text>
        <Text variant="display" accessibilityRole="header">{d.name}</Text>
        <Text variant="body" tone="inkSoft">{formatDayLong(d.iso)}, {formatTimeRange(d.startTime, d.endTime)}</Text>
        <Text variant="body" tone="inkSoft">{d.location}</Text>
        {!d.leading && <Text variant="small" tone="mutedText">{d.leadName ? `Led by ${d.leadName}` : "No lead picked"}</Text>}
      </View>
      {d.stage !== "open" && (
        <View style={{ padding: 14, borderRadius: radius.lg, borderCurve: "continuous", backgroundColor: t.neutralTint }}>
          <Text variant="small">
            {d.stage === "before" ? "You can mark who turned up from the day of the harvest. Until then, here is who is coming." : `Attendance closed ${ATTENDANCE_DAYS_AFTER} days after the harvest. Ask a coordinator if something needs changing.`}
          </Text>
        </View>
      )}
      {d.onTheDay && d.stage === "open" && d.crewCount > 0 && <HeadCount crew={d.crew} />}
      <Section title={`Crew, ${d.crewCount} of ${d.capacity}`}>
        {d.crew.length === 0 ? (
          <EmptyLine text="Nobody signed up yet." />
        ) : (
          <Card padded={false}>
            {d.crew.map((p, i) => <Person key={p.assignmentId} p={p} shiftId={d.id} open={d.stage === "open"} onTheDay={d.onTheDay} first={i === 0} />)}
          </Card>
        )}
      </Section>
    </>
  );
}

/** Who is still on site, for an emergency. */
function HeadCount({ crew }: { crew: AttendancePerson[] }) {
  const onSite = crew.filter((p) => p.status === "ATTENDED" && !p.signedOutTime).length;
  const signedOut = crew.filter((p) => p.signedOutTime).length;
  const toMark = crew.filter((p) => p.status === "CONFIRMED").length;
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {([["On site", onSite], ["Signed out", signedOut], ["Not marked", toMark]] as const).map(([label, n]) => (
        <Card key={label} style={{ flex: 1, alignItems: "center", gap: 2 }}>
          <Text variant="display" tabular>{n}</Text>
          <Text variant="caption" tone="mutedText">{label}</Text>
        </Card>
      ))}
    </View>
  );
}

function Person({ p, shiftId, open, onTheDay, first }: { p: AttendancePerson; shiftId: string; open: boolean; onTheDay: boolean; first: boolean }) {
  const t = useTheme();
  const mark = useAction(actions.markAttendance);
  const name = fullName(p);
  const set = (status: AttendancePerson["status"]) => mark.mutate({ shiftId, assignmentId: p.assignmentId, status: p.status === status ? "CONFIRMED" : status });
  return (
    <View style={{ gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: t.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar person={p} size="sm" />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text variant="bodyBold" style={{ flexShrink: 1 }}>{p.isMe ? `${name} (you)` : name}</Text>
            {p.firstAider && <FirstAidMark />}
          </View>
          {p.signedInTime && (
            <Text variant="small" tone="inkSoft" tabular>
              In {p.signedInTime}{p.signedOutTime ? `, out ${p.signedOutTime}` : ""}
            </Text>
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {/* While it can be marked, the pressed button says it. */}
            {!open && p.status === "ATTENDED" && <Chip tone="good" small label="Attended" />}
            {!open && p.status === "NO_SHOW" && <Chip tone="bad" small label="No-show" />}
            {p.siteInductionAccepted !== null && <Chip tone={p.siteInductionAccepted ? "good" : "warn"} small label={p.siteInductionAccepted ? "Induction accepted" : "Induction not accepted"} />}
          </View>
        </View>
        {p.phone && <Button label="Call" icon="phone" variant="outline" size="md" accessibilityHint={`Calls ${name}`} onPress={() => Linking.openURL(`tel:${p.phone!.replace(/[^\d+]/g, "")}`)} />}
      </View>
      {open && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Button label={onTheDay ? (p.status === "ATTENDED" ? "Signed in" : "Sign in") : "Attended"} variant={p.status === "ATTENDED" ? "primary" : "outline"} block loading={mark.isPending && mark.variables?.status !== "NO_SHOW"} onPress={() => set("ATTENDED")} /></View>
          <View style={{ flex: 1 }}><Button label="No-show" variant={p.status === "NO_SHOW" ? "primary" : "outline"} block loading={mark.isPending && mark.variables?.status === "NO_SHOW"} onPress={() => set("NO_SHOW")} /></View>
        </View>
      )}
      {open && onTheDay && p.status === "ATTENDED" && (
        <Button
          label={p.signedOutTime ? "Signed out" : "Sign out"}
          variant={p.signedOutTime ? "primary" : "outline"}
          block
          loading={mark.isPending && mark.variables?.status === "SIGNED_OUT"}
          onPress={() => mark.mutate({ shiftId, assignmentId: p.assignmentId, status: p.signedOutTime ? "ATTENDED" : "SIGNED_OUT" })}
        />
      )}
    </View>
  );
}
