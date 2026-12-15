import { router } from "expo-router";
import { Linking, View } from "react-native";

import type { AdminTrainingRow, AdminVolunteerDetail } from "@satisfy/core/api";
import { formatDate, formatDayRange, formatTenure, formatTimeRange, relativeDay, WEEKDAY_LONG } from "@satisfy/core/dates";
import { ABSENCE_REASON_LABEL, ROLE_LABEL, fullAddress, fullName, inHarvestPool, inTraining } from "@satisfy/core/domain";
import { callNumber, RowCard, Stat, textNumber } from "@/components/admin/rows";
import { QueryScreen } from "@/components/screen";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip, TrainingChip } from "@/components/ui/chip";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { useAdminVolunteer, useSession } from "@/lib/queries";
import { useTheme } from "@/theme";

/** A volunteer as the coordinator sees them, with what is often done while
 *  on the phone to them: roles, marking away, training, notes, a call log. */
export function AdminVolunteerScreen({ id }: { id: string }) {
  const query = useAdminVolunteer(id);
  return <QueryScreen query={query}>{(v) => <Profile v={v} />}</QueryScreen>;
}

function consent(value: boolean | null) {
  return value === null ? "not asked yet" : value ? "yes" : "no";
}

function Profile({ v }: { v: AdminVolunteerDetail }) {
  const today = useSession().data?.today ?? v.joinedISO;
  const name = fullName(v);
  return (
    <>
      <View style={{ alignItems: "center", gap: 8 }}>
        <Avatar person={v} size="lg" />
        <Text variant="display" center accessibilityRole="header">{name}</Text>
        <Text variant="body" tone="inkSoft" center>
          {[v.suburb, v.age ? `aged ${v.age}` : null].filter(Boolean).join(", ") || v.email}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
          {v.status !== "ACTIVE" && <Chip tone="muted" label="Inactive" small />}
          {v.coordinator && <Chip tone="info" icon="shield" label="Coordinator" small />}
          {v.firstAid.current && <Chip tone="good" icon="firstAid" label="First aider" small />}
          <TrainingChip status={v.trainingStatus} small />
          {inTraining(v) && <Chip tone="info" icon="training" label="In training" small />}
          {inHarvestPool(v) && <Chip tone="info" icon="leaf" label="Harvest pool" small />}
          {v.lastMinuteOk && <Chip tone="neutral" icon="bell" label="Last-minute OK" small />}
        </View>
        <Text variant="small" tone="mutedText">Joined {formatDate(v.joinedISO)}</Text>
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {v.phone && <View style={{ flex: 1 }}><Button label="Call" icon="phone" block onPress={() => callNumber(v.phone!)} accessibilityHint={`Calls ${v.firstName} on ${v.phone}`} /></View>}
        {v.phone && <View style={{ flex: 1 }}><Button label="Text" icon="message" variant="outline" block onPress={() => textNumber(v.phone!)} /></View>}
        <View style={{ flex: 1 }}><Button label="Email" icon="mail" variant="outline" block onPress={() => Linking.openURL(`mailto:${v.email}`)} accessibilityHint={v.email} /></View>
      </View>

      <Card style={{ gap: 12 }}>
        <Detail label="Phone" value={v.phone ?? "Not given"} />
        <Detail label="Email" value={v.email} />
        <Detail label="Address" value={fullAddress(v) ?? "Not given"} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Detail label="Emergency contact" value={[v.emergencyName, v.emergencyPhone].filter(Boolean).join(", ") || "Not given"} />
          </View>
          {v.emergencyPhone && <Button label="Call" icon="phone" variant="outline" size="md" onPress={() => callNumber(v.emergencyPhone!)} accessibilityHint={`Calls ${v.emergencyName ?? "their emergency contact"}`} />}
        </View>
        {v.availabilityNote && <Detail label="Availability" value={v.availabilityNote} />}
        <Detail label="Photos and videos" value={`Photos: ${consent(v.photoConsent)}. Videos: ${consent(v.videoConsent)}.`} />
      </Card>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <Stat value={v.stats.attended} label="shifts done" />
        <Stat value={v.stats.hours} label="hours" />
        <Stat value={v.stats.noShows} label={v.stats.noShows === 1 ? "no-show" : "no-shows"} tone={v.stats.noShows ? "orangeText" : "ink"} />
      </View>

      <Section title="Induction">
        <Card style={{ gap: 6 }}>
          <View style={{ flexDirection: "row" }}>
            <Chip tone={v.induction.complete ? "good" : "warn"} icon={v.induction.complete ? "checkCircle" : "induction"} label={v.induction.complete ? "Complete" : "Not finished"} small />
          </View>
          {!v.induction.complete && v.induction.toDo !== "" && <Text variant="body">Still needs {v.induction.toDo}.</Text>}
          <Text variant="small" tone="mutedText">Ministry of Justice check: {v.induction.moj}</Text>
        </Card>
      </Section>

      <Section title="First aid">
        <Card style={{ gap: 10 }}>
          <Text variant="body" tone={v.firstAid.onISO ? "ink" : "mutedText"}>{firstAidLine(v.firstAid, today)}</Text>
          <View style={{ flexDirection: "row" }}>
            <Button label={v.firstAid.onISO ? "Update certificate" : "Add certificate"} icon={v.firstAid.onISO ? "pencil" : "firstAid"} variant="outline" size="md" onPress={() => router.push({ pathname: "/manage/first-aid", params: { volunteerId: v.id } })} />
          </View>
        </Card>
      </Section>

      <Section title="Roles">
        <Card style={{ gap: 10 }}>
          {v.roles.map((r) => (
            <View key={r} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
              <Text variant="bodySemibold">{ROLE_LABEL[r]}</Text>
              {v.roleStarts[r] && <Text variant="small" tone="mutedText">{formatTenure(v.roleStarts[r]!, today)}</Text>}
            </View>
          ))}
          <View style={{ flexDirection: "row", marginTop: 2 }}>
            <Button label="Change roles" icon="pencil" variant="outline" size="md" onPress={() => router.push({ pathname: "/manage/roles", params: { volunteerId: v.id } })} />
          </View>
        </Card>
      </Section>

      <Section title="Training">
        {v.training.length === 0 ? (
          <EmptyLine text="No training needed for their roles." />
        ) : (
          <Card padded={false}>
            {v.training.map((row, i) => <TrainingRow key={row.moduleId} row={row} volunteerId={v.id} first={i === 0} />)}
          </Card>
        )}
      </Section>

      <Section title="Coming up">
        {v.upcoming.length === 0 ? (
          <EmptyLine text="No shifts booked." />
        ) : (
          v.upcoming.map((s) => (
            <RowCard key={s.shiftId} onPress={() => router.push({ pathname: "/admin/shift/[id]", params: { id: s.shiftId } })} label={`${s.name}, ${relativeDay(s.iso, today)}, ${formatTimeRange(s.startTime, s.endTime)}`}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyBold">{s.name}</Text>
                <Text variant="small" tone="inkSoft" tabular>{relativeDay(s.iso, today)}, {formatTimeRange(s.startTime, s.endTime)}</Text>
              </View>
            </RowCard>
          ))
        )}
        {v.slots.length > 0 && (
          <Text variant="small" tone="mutedText">
            {v.slots.length === 1 ? "Regular slot" : "Regular slots"}: {v.slots.map((s) => `${s.label ?? WEEKDAY_LONG[s.weekday]}, ${s.name}`).join("; ")}. Change it on the website.
          </Text>
        )}
      </Section>

      <Section title="Away">
        {v.absences.map((a) => (
          <Card key={a.id} style={{ gap: 2 }}>
            <Text variant="bodyBold">{formatDayRange(a.startISO, a.endISO)}</Text>
            <Text variant="small" tone="mutedText">{ABSENCE_REASON_LABEL[a.reason]}{a.note ? `. ${a.note}` : ""}</Text>
          </Card>
        ))}
        {v.status === "ACTIVE" && (
          <View style={{ flexDirection: "row" }}>
            <Button label={`Mark ${v.firstName} away`} icon="calendarAway" variant="outline" size="md" onPress={() => router.push({ pathname: "/manage/away", params: { volunteerId: v.id } })} />
          </View>
        )}
      </Section>

      <Section title="Coordinator notes">
        <Card style={{ gap: 10 }}>
          <Text variant="body" tone={v.notes ? "ink" : "mutedText"}>{v.notes ?? "No notes yet. Only coordinators see these."}</Text>
          <View style={{ flexDirection: "row" }}>
            <Button label={v.notes ? "Edit notes" : "Add notes"} icon="note" variant="outline" size="md" onPress={() => router.push({ pathname: "/manage/notes", params: { volunteerId: v.id } })} />
          </View>
        </Card>
      </Section>

      <Section title="Calls and notes">
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button label="Log a call" icon="phone" variant="outline" size="md" onPress={() => router.push({ pathname: "/manage/contact", params: { volunteerId: v.id, kind: "CALL" } })} />
          <Button label="Add a note" icon="note" variant="outline" size="md" onPress={() => router.push({ pathname: "/manage/contact", params: { volunteerId: v.id, kind: "NOTE" } })} />
        </View>
        {v.contact.length === 0 ? (
          <EmptyLine text="Nothing logged yet." />
        ) : (
          <Card padded={false}>
            {v.contact.map((c, i) => <ContactRow key={c.id} c={c} first={i === 0} />)}
          </Card>
        )}
      </Section>

      <Button label="Open on the website" icon="external" variant="ghost" onPress={() => Linking.openURL(v.webUrl)} accessibilityHint="Their full profile in the admin, with history and sign-in" />
    </>
  );
}

function firstAidLine(f: AdminVolunteerDetail["firstAid"], today: string): string {
  if (!f.onISO) return "No certificate recorded.";
  const gained = `Certificate gained ${formatDate(f.onISO)}`;
  if (!f.expiresISO) return `${gained}, no expiry date.`;
  return `${gained}, ${f.expiresISO < today ? "expired" : "expires"} ${formatDate(f.expiresISO)}.`;
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="smallSemibold" tone="mutedText">{label}</Text>
      <Text variant="body" selectable>{value}</Text>
    </View>
  );
}

function TrainingRow({ row, volunteerId, first }: { row: AdminTrainingRow; volunteerId: string; first: boolean }) {
  const t = useTheme();
  const expiry = row.expiresISO ? `, ${row.status === "OVERDUE" ? "expired" : "due again"} ${formatDate(row.expiresISO)}` : "";
  const when = row.notApplicable ? null : row.completedISO ? `Done ${formatDate(row.completedISO)}${expiry}` : null;
  return (
    <View style={{ gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: t.border }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="bodySemibold">{row.name}</Text>
          {when && <Text variant="small" tone="mutedText">{when}</Text>}
          {row.comment && <Text variant="small" tone="inkSoft">&ldquo;{row.comment}&rdquo;</Text>}
        </View>
        <TrainingChip status={row.status} notApplicable={row.notApplicable} small />
      </View>
      {row.canRecord && (
        <View style={{ flexDirection: "row" }}>
          <Button label="Record as done" icon="check" variant="outline" size="md" onPress={() => router.push({ pathname: "/manage/training", params: { volunteerId, moduleId: row.moduleId } })} />
        </View>
      )}
    </View>
  );
}

function ContactRow({ c, first }: { c: AdminVolunteerDetail["contact"][number]; first: boolean }) {
  const t = useTheme();
  return (
    <View style={{ gap: 2, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: t.border }}>
      <Text variant="smallBold">{c.kind}</Text>
      <Text variant="body">{c.summary}</Text>
      <Text variant="caption" tone="mutedText">{[c.whenLabel, c.author].filter(Boolean).join(" · ")}</Text>
    </View>
  );
}
