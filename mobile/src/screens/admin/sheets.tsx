// The coordinator's forms, each opened as a sheet over the screen it
// belongs to (registered as manage/* in the root layout). They read what
// they need from the screen's query, which is already loaded.
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import type { AbsenceReason, VolunteerRole } from "@satisfy/core/domain";
import { ROLE_LABEL, VOLUNTEER_ROLES, fullName } from "@satisfy/core/domain";
import { DateField } from "@/components/date-field";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { LoadingState } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { adminActions, useAction, useAdminShift, useAdminVolunteer, useAdminVolunteers, useSession } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

import { VolunteerList } from "./volunteers";

function Sheet({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 24, paddingBottom: 40, gap: 16 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
        <Button label="Cancel" variant="ghost" size="md" onPress={() => router.back()} />
      </View>
      {intro && <Text variant="small" tone="mutedText" style={{ marginTop: -8 }}>{intro}</Text>}
      {children}
    </ScrollView>
  );
}

/** A choice in a sheet: one of several, or (with `multi`) any of them. */
function Option({ label, detail, selected, onPress, multi = false, icon }: { label: string; detail?: string; selected: boolean; onPress: () => void; multi?: boolean; icon?: IconName }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multi ? "checkbox" : "radio"}
      accessibilityState={multi ? { checked: selected } : { selected }}
      accessibilityLabel={[label, detail].filter(Boolean).join(", ")}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.lg, borderCurve: "continuous", borderWidth: selected ? 2 : 1, borderColor: selected ? t.primary : t.border, backgroundColor: selected ? t.tealTint : pressed ? t.muted : t.card })}
    >
      <Icon name={icon ?? (selected ? "checkCircle" : "circle")} size={20} color={selected ? t.tealDeep : t.mutedText} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodySemibold" tone={selected ? "tealDeep" : "ink"}>{label}</Text>
        {detail && <Text variant="small" tone="mutedText">{detail}</Text>}
      </View>
    </Pressable>
  );
}

// Marking someone away -----------------------------------------------------------

const REASONS: { value: AbsenceReason; label: string; icon: IconName }[] = [
  { value: "HOLIDAY", label: "Holiday", icon: "holiday" },
  { value: "SICK", label: "Sick", icon: "sick" },
  { value: "OTHER", label: "Other", icon: "other" },
];

/** From a profile it is for that volunteer; from Absences, pick them first. */
export function AwaySheet() {
  const params = useLocalSearchParams<{ volunteerId?: string }>();
  const [picked, setPicked] = useState<{ id: string; firstName: string } | null>(null);
  const today = useSession().data?.today;
  const volunteerId = params.volunteerId ?? picked?.id ?? null;
  if (!today) return null;
  if (!volunteerId) return <PickVolunteer onPick={setPicked} />;
  return <AwayForm volunteerId={volunteerId} today={today} fallbackName={picked?.firstName} />;
}

function PickVolunteer({ onPick }: { onPick: (v: { id: string; firstName: string }) => void }) {
  const { data } = useAdminVolunteers();
  return (
    <Sheet title="Mark someone away" intro="Who is going to be away?">
      {data ? <VolunteerList compact volunteers={data.volunteers.filter((v) => v.status === "ACTIVE")} onPick={onPick} /> : <LoadingState />}
    </Sheet>
  );
}

function AwayForm({ volunteerId, today, fallbackName }: { volunteerId: string; today: string; fallbackName?: string }) {
  const t = useTheme();
  const { data: v } = useAdminVolunteer(volunteerId);
  const firstName = v?.firstName ?? fallbackName ?? "them";
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [reason, setReason] = useState<AbsenceReason>("HOLIDAY");
  const [note, setNote] = useState("");
  const markAway = useAction(adminActions.markAway, { onSuccess: () => router.back() });
  return (
    <Sheet title={`Mark ${firstName} away`} intro={`Their shifts in these dates are released for cover, and ${firstName} is emailed to confirm.`}>
      <View style={{ gap: 16 }}>
        <DateField label="From" value={start} min={today} onChange={(d) => { setStart(d); if (d > end) setEnd(d); }} />
        <DateField label="To" value={end} min={start} onChange={setEnd} />
      </View>
      <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Reason">
        <Text variant="bodySemibold">Reason</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {REASONS.map((r) => {
            const selected = reason === r.value;
            return (
              <Pressable
                key={r.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={r.label}
                onPress={() => setReason(r.value)}
                style={{ flex: 1, minHeight: 64, alignItems: "center", justifyContent: "center", gap: 4, borderRadius: radius.lg, borderCurve: "continuous", borderWidth: selected ? 2 : 1, borderColor: selected ? t.primary : t.border, backgroundColor: selected ? t.tealTint : t.card }}
              >
                <Icon name={r.icon} size={20} color={selected ? t.tealDeep : t.ink} />
                <Text variant="smallBold" tone={selected ? "tealDeep" : "ink"}>{r.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Field label="Note" optional value={note} onChangeText={setNote} placeholder="e.g. Back on the Monday" multiline maxLength={200} />
      <Button label={`Mark ${firstName} away`} icon="calendarAway" block disabled={end < start} loading={markAway.isPending} onPress={() => markAway.mutate({ volunteerId, startDate: start, endDate: end, reason, note: note.trim() || undefined })} />
    </Sheet>
  );
}

// Roles --------------------------------------------------------------------------------

export function RolesSheet() {
  const { volunteerId } = useLocalSearchParams<{ volunteerId: string }>();
  const { data: v } = useAdminVolunteer(volunteerId);
  return v ? <RolesForm volunteerId={volunteerId} firstName={v.firstName} current={v.roles} /> : <LoadingState />;
}

function RolesForm({ volunteerId, firstName, current }: { volunteerId: string; firstName: string; current: VolunteerRole[] }) {
  const [roles, setRoles] = useState<VolunteerRole[]>(current);
  const save = useAction(adminActions.setRoles, { onSuccess: () => router.back() });
  const toggle = (r: VolunteerRole) => setRoles((rs) => (rs.includes(r) ? rs.filter((x) => x !== r) : [...rs, r]));
  const changed = roles.length !== current.length || roles.some((r) => !current.includes(r));
  return (
    <Sheet title={`${firstName}'s roles`} intro="Roles decide which shifts and training apply. The coordinators are emailed about the change.">
      <View style={{ gap: 8 }}>
        {VOLUNTEER_ROLES.map((r) => <Option key={r} multi label={ROLE_LABEL[r]} selected={roles.includes(r)} onPress={() => toggle(r)} />)}
      </View>
      <Button label="Save roles" block disabled={!changed || roles.length === 0} loading={save.isPending} onPress={() => save.mutate({ volunteerId, roles })} />
    </Sheet>
  );
}

// Recording training --------------------------------------------------------------------

export function RecordTrainingSheet() {
  const { volunteerId, moduleId } = useLocalSearchParams<{ volunteerId: string; moduleId: string }>();
  const { data: v } = useAdminVolunteer(volunteerId);
  const today = useSession().data?.today;
  const row = v?.training.find((r) => r.moduleId === moduleId);
  if (!v || !row || !today) return <LoadingState />;
  return <RecordTrainingForm volunteerId={volunteerId} firstName={v.firstName} moduleId={moduleId} moduleName={row.name} today={today} />;
}

function RecordTrainingForm({ volunteerId, firstName, moduleId, moduleName, today }: { volunteerId: string; firstName: string; moduleId: string; moduleName: string; today: string }) {
  const [date, setDate] = useState(today);
  const [comment, setComment] = useState("");
  const record = useAction(adminActions.recordTraining, { onSuccess: () => router.back() });
  return (
    <Sheet title={moduleName} intro={`Record it as done by ${firstName} on the day it happened. When it is due again runs from that day, and ${firstName} is emailed.`}>
      <DateField label="Done on" value={date} max={today} onChange={setDate} />
      <Field label="Comment" optional value={comment} onChangeText={setComment} multiline maxLength={500} placeholder="Only coordinators see this" />
      <Button label="Record as done" icon="check" block loading={record.isPending} onPress={() => record.mutate({ volunteerId, moduleId, completedISO: date, comment: comment.trim() || undefined })} />
    </Sheet>
  );
}

// Calls and notes -------------------------------------------------------------------------

export function ContactSheet() {
  const { volunteerId, kind } = useLocalSearchParams<{ volunteerId: string; kind?: string }>();
  const { data: v } = useAdminVolunteer(volunteerId);
  const call = kind !== "NOTE";
  const [summary, setSummary] = useState("");
  const log = useAction(adminActions.logContact, { onSuccess: () => router.back() });
  const name = v ? v.firstName : "them";
  return (
    <Sheet title={call ? `Call with ${name}` : `Note about ${name}`} intro="It goes on their timeline, which only coordinators see.">
      <Field label={call ? "What you talked about" : "Note"} value={summary} onChangeText={setSummary} multiline maxLength={1000} autoFocus placeholder={call ? "e.g. Away until March, keen for harvests after" : undefined} />
      <Button label={call ? "Log the call" : "Add the note"} block disabled={summary.trim().length < 2} loading={log.isPending} onPress={() => log.mutate({ volunteerId, kind: call ? "CALL" : "NOTE", summary: summary.trim() })} />
    </Sheet>
  );
}

export function NotesSheet() {
  const { volunteerId } = useLocalSearchParams<{ volunteerId: string }>();
  const { data: v } = useAdminVolunteer(volunteerId);
  return v ? <NotesForm volunteerId={volunteerId} name={fullName(v)} initial={v.notes ?? ""} /> : <LoadingState />;
}

function NotesForm({ volunteerId, name, initial }: { volunteerId: string; name: string; initial: string }) {
  const [notes, setNotes] = useState(initial);
  const save = useAction(adminActions.saveNotes, { onSuccess: () => router.back() });
  return (
    <Sheet title="Coordinator notes" intro={`About ${name}. Only coordinators see these.`}>
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline maxLength={5000} autoFocus style={{ minHeight: 160 }} />
      <Button label="Save notes" block disabled={notes.trim() === initial.trim()} loading={save.isPending} onPress={() => save.mutate({ volunteerId, notes })} />
    </Sheet>
  );
}

// Shifts ----------------------------------------------------------------------------------

export function CancelShiftSheet() {
  const { shiftId } = useLocalSearchParams<{ shiftId: string }>();
  const { data: s } = useAdminShift(shiftId);
  const [reason, setReason] = useState("");
  const cancel = useAction(adminActions.cancelShift, { onSuccess: () => router.back() });
  if (!s) return <LoadingState />;
  const booked = s.crew.filter((m) => m.status === "CONFIRMED").length;
  return (
    <Sheet
      title={`Cancel ${s.name}?`}
      intro={booked === 0 ? "Nobody is booked on it. This cannot be undone." : `The ${booked === 1 ? "volunteer" : `${booked} volunteers`} booked on it ${booked === 1 ? "is" : "are"} emailed and sent a push notification, with your reason. This cannot be undone.`}
    >
      <Field label="Reason" optional value={reason} onChangeText={setReason} maxLength={200} placeholder="e.g. Rain forecast, the orchard is too wet" hint="Included in the message to volunteers." />
      <Button label="Cancel it" icon="cancelled" variant="destructive" block loading={cancel.isPending} onPress={() => cancel.mutate({ shiftId, reason: reason.trim() })} />
    </Sheet>
  );
}

export function LeadSheet() {
  const { shiftId } = useLocalSearchParams<{ shiftId: string }>();
  const { data: s } = useAdminShift(shiftId);
  const [q, setQ] = useState("");
  const setLead = useAction(adminActions.setLead, { onSuccess: () => router.back() });
  if (!s?.leadOptions) return <LoadingState />;
  const words = q.trim().toLowerCase();
  const options = s.leadOptions.filter((o) => !words || o.name.toLowerCase().includes(words));
  return (
    <Sheet title="Harvest lead" intro="Anyone in the harvest pool, or a coordinator. They are told, and mark who turned up from their phone on the day.">
      {s.leadOptions.length > 8 && <Field label="Search" value={q} onChangeText={setQ} placeholder="Name" autoCorrect={false} returnKeyType="search" />}
      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        {options.map((o) => (
          <Option key={o.id} label={o.name} detail={o.coordinator ? "Coordinator" : undefined} selected={s.lead?.id === o.id} onPress={() => setLead.mutate({ shiftId, volunteerId: o.id })} />
        ))}
      </View>
      {s.lead && <Button label="Take the lead off" variant="ghost" loading={setLead.isPending && setLead.variables?.volunteerId === null} onPress={() => setLead.mutate({ shiftId, volunteerId: null })} />}
    </Sheet>
  );
}

// Applications ------------------------------------------------------------------------------

export function DeclineSheet() {
  const { applicationId, name } = useLocalSearchParams<{ applicationId: string; name?: string }>();
  const [note, setNote] = useState("");
  const decline = useAction(adminActions.decline, { onSuccess: () => router.back() });
  return (
    <Sheet title={`Decline ${name ?? "this application"}?`} intro="They are not emailed by the app, so let them know yourself.">
      <Field label="Note for the coordinators" optional value={note} onChangeText={setNote} multiline maxLength={500} placeholder="Why, for the record" />
      <Button label="Decline" variant="destructive" block loading={decline.isPending} onPress={() => decline.mutate({ applicationId, note: note.trim() })} />
    </Sheet>
  );
}
