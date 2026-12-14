import { router } from "expo-router";
import { useState } from "react";
import { Alert, Linking, Pressable, View } from "react-native";

import type { AdminCandidate, AdminCrewMember, AdminShiftDetail } from "@satisfy/core/api";
import { formatDayLong, formatTimeRange, relativeDay } from "@satisfy/core/dates";
import { SITE_FORM_STATUS_LABEL, fullName, isAdHocKind } from "@satisfy/core/domain";
import { callNumber, IconButton, shiftStatus } from "@/components/admin/rows";
import { DocumentBody } from "@/components/document";
import { FirstAidMark } from "@/components/first-aid-mark";
import { QueryScreen } from "@/components/screen";
import { KindTile } from "@/components/shift/kind-tile";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { plural } from "@/lib/format";
import { adminActions, useAction, useAdminShift, useSession } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

const SOURCE_LABEL: Record<AdminCrewMember["source"], string> = { REGULAR: "Regular", BOOKED: "Booked", COVER: "Covering", ADMIN: "Added by a coordinator" };

/** One shift for a coordinator: fill it, mark who came, pick the driver or
 *  supervisor or a harvest's lead, publish or cancel it. Harvests are edited
 *  here too, with their site form; other shifts are edited on the website. */
export function AdminShiftScreen({ id }: { id: string }) {
  const query = useAdminShift(id);
  return <QueryScreen query={query}>{(s) => <Detail s={s} />}</QueryScreen>;
}

function InfoRow({ icon, children }: { icon: IconName; children: React.ReactNode }) {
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

function Banner({ tone, children }: { tone: "orange" | "teal" | "muted"; children: React.ReactNode }) {
  const t = useTheme();
  const bg = tone === "orange" ? t.orangeTint : tone === "teal" ? t.tealTintSoft : t.neutralTint;
  return <View style={{ gap: 6, padding: 14, borderRadius: radius.lg, borderCurve: "continuous", backgroundColor: bg }}>{children}</View>;
}

function Detail({ s }: { s: AdminShiftDetail }) {
  const today = useSession().data?.today ?? s.iso;
  const status = shiftStatus(s);
  const harvest = s.kind === "HARVEST";
  return (
    <>
      <View style={{ flexDirection: "row", gap: 14, alignItems: "flex-start" }}>
        <KindTile kind={s.kind} size={56} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="eyebrow" tone="tealText">{relativeDay(s.iso, today)}</Text>
          <Text variant="display" accessibilityRole="header">{s.name}</Text>
          <View style={{ flexDirection: "row", marginTop: 2 }}>
            <Chip tone={status.tone} icon={status.icon} label={status.label} />
          </View>
        </View>
      </View>

      <Card style={{ gap: 14 }}>
        <InfoRow icon="clock">
          <Text variant="bodyBold">{formatDayLong(s.iso)}</Text>
          <Text variant="body" tone="inkSoft" tabular>{formatTimeRange(s.startTime, s.endTime)}</Text>
        </InfoRow>
        <InfoRow icon="pin">
          <Text variant="body">{s.location}</Text>
          {s.mapUrl && <DirectionsLink url={s.mapUrl} place={s.location} />}
        </InfoRow>
        {!harvest && !s.staffOptions && s.workingWith && (
          <InfoRow icon="person">
            <Text variant="body">With {s.workingWith}</Text>
          </InfoRow>
        )}
        {s.stops.length > 0 && (
          <InfoRow icon="store">
            <Text variant="body">{s.stops.join(", ")}</Text>
          </InfoRow>
        )}
        <InfoRow icon="people">
          <Text variant="body" tabular>{s.confirmedCount} of {s.capacity} · minimum {s.needed}</Text>
        </InfoRow>
      </Card>

      {s.status === "DRAFT" && <PublishCard s={s} />}
      {!harvest && s.staffOptions && <StaffCard s={s} />}
      {harvest && <HarvestCard s={s} />}
      {s.isShort && s.causes.length > 0 && (
        <Banner tone="orange">
          <Text variant="smallSemibold" tone="orangeText">{s.causes.join(". ")}.</Text>
        </Banner>
      )}
      {s.notes && (
        <Banner tone="teal">
          <Text variant="eyebrow" tone="tealDeep">Details for volunteers</Text>
          <Text variant="body">{s.notes}</Text>
        </Banner>
      )}
      {s.notices.length > 0 && (
        <Banner tone="muted">
          {s.notices.map((n) => <Text key={n} variant="small" tone="inkSoft">{n}</Text>)}
        </Banner>
      )}

      <Crew s={s} />

      {s.canChangeCrew && <AddVolunteer s={s} />}

      <View style={{ gap: 10 }}>
        {s.status === "SCHEDULED" && s.confirmedCount > 0 && (
          <Button label="Message the crew" icon="megaphone" variant="outline" block onPress={() => router.push({ pathname: "/admin/announce", params: { shiftId: s.id } })} />
        )}
        {harvest && s.edit ? (
          <Button label="Edit this harvest" icon="pencil" variant="outline" block onPress={() => router.push({ pathname: "/admin/harvest-form", params: { id: s.id } })} />
        ) : (
          <Button label="Edit on the website" icon="external" variant="outline" block onPress={() => Linking.openURL(s.webUrl)} accessibilityHint="Opens the shift in the admin on the website" />
        )}
        {s.canCancel && (
          <Button label={harvest ? "Cancel this harvest" : "Cancel this shift"} icon="cancelled" variant="destructive" block onPress={() => router.push({ pathname: "/manage/cancel-shift", params: { shiftId: s.id } })} />
        )}
      </View>
    </>
  );
}

function PublishCard({ s }: { s: AdminShiftDetail }) {
  const publish = useAction(adminActions.publish);
  const harvest = s.kind === "HARVEST";
  const confirm = () => {
    if (!s.publish) return;
    const who = s.publish.holders === 0 ? null : `${plural(s.publish.holders, "volunteer", "volunteers")} with the ${s.publish.roleLabel} role`;
    Alert.alert(`Publish ${s.name}?`, who ? `Volunteers can then see and book it. Send a callout to the ${who}?` : "Volunteers can then see and book it.", [
      { text: "Not yet", style: "cancel" },
      ...(who ? [{ text: "Publish without a callout", onPress: () => publish.mutate({ shiftId: s.id, callout: false }) }] : []),
      { text: who ? "Publish and send the callout" : "Publish", onPress: () => publish.mutate({ shiftId: s.id, callout: !!who }) },
    ]);
  };
  return (
    <Banner tone="teal">
      <Text variant="body">
        <Text variant="bodyBold">Draft.</Text> Only coordinators can see this {harvest ? "harvest" : "shift"}. Publish it to open it for bookings{harvest ? " and tell the harvest pool" : ""}.
      </Text>
      {s.publish ? (
        <View style={{ marginTop: 4 }}>
          <Button label="Publish" icon="send" loading={publish.isPending} onPress={confirm} />
        </View>
      ) : (
        <Text variant="small" tone="mutedText">The date has passed. Move it on the website to publish it.</Text>
      )}
    </Banner>
  );
}

function HarvestCard({ s }: { s: AdminShiftDetail }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const induction = s.siteInduction;
  return (
    <Card style={{ gap: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Icon name="person" size={18} color={t.lightBlue} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="smallSemibold" tone="mutedText">Harvest lead</Text>
          <Text variant="bodyBold">{s.lead?.name ?? "Nobody picked yet"}</Text>
        </View>
        {s.leadOptions && <Button label={s.lead ? "Change" : "Pick"} variant="outline" size="md" onPress={() => router.push({ pathname: "/manage/lead", params: { shiftId: s.id } })} />}
      </View>
      <View style={{ height: 1, backgroundColor: t.border }} />
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Icon name="siteSafety" size={18} color={t.lightBlue} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="smallSemibold" tone="mutedText">Site induction</Text>
            <Text variant="body">
              {!induction ? "None" : induction.signedUp === 0 ? "Nobody signed up yet" : `Accepted by ${induction.accepted} of the ${induction.signedUp} signed up`}
            </Text>
          </View>
        </View>
        {induction ? (
          <>
            <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 36, marginLeft: 30 }}>
              <Text variant="smallBold" tone="tealText">{open ? "Hide what volunteers see" : "Read what volunteers see"}</Text>
              <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
                <Icon name="chevronDown" size={14} color={t.tealText} />
              </View>
            </Pressable>
            {open && <DocumentBody doc={induction} />}
          </>
        ) : (
          <Text variant="small" tone="mutedText" style={{ marginLeft: 30 }}>{s.edit ? "Add one with Edit this harvest, or from the site form." : "None was added."}</Text>
        )}
      </View>
      {s.siteForm && (
        <>
          <View style={{ height: 1, backgroundColor: t.border }} />
          <Pressable
            onPress={() => router.push({ pathname: "/admin/site-form/[id]", params: { id: s.id } })}
            accessibilityRole="button"
            accessibilityLabel={`Site scope and induction form, ${siteFormLine(s.siteForm)}`}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, opacity: pressed ? 0.6 : 1 })}
          >
            <Icon name="induction" size={18} color={t.lightBlue} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="smallSemibold" tone="mutedText">Site scope and induction form</Text>
              <Text variant="body" tabular>{siteFormLine(s.siteForm)}</Text>
            </View>
            <Icon name="chevronRight" size={16} color={t.mutedText} />
          </Pressable>
        </>
      )}
    </Card>
  );
}

function siteFormLine(f: NonNullable<AdminShiftDetail["siteForm"]>): string {
  return f.status ? `${SITE_FORM_STATUS_LABEL[f.status]} · ${f.done} of ${f.total} answered` : "Not started. Fill it in on the site visit.";
}

/** Who drives or supervises on this day. Changing it tells the crew who
 *  they are with and the new person that they are on. Only flagged when the
 *  shift needs someone: a volunteer-driven route is fine without. */
function StaffCard({ s }: { s: AdminShiftDetail }) {
  const t = useTheme();
  const title = s.staffTitle.charAt(0).toUpperCase() + s.staffTitle.slice(1);
  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }} border={s.staffMissing ? "orange" : "border"}>
      <Icon name={s.kind === "WAREHOUSE" ? "warehouse" : "steering"} size={18} color={s.staffMissing ? t.orangeText : t.lightBlue} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="smallSemibold" tone="mutedText">{title}</Text>
        <Text variant="bodyBold" tone={s.staffMissing ? "orangeText" : s.staff ? "ink" : "mutedText"}>{s.staff?.name ?? `No ${s.staffTitle} yet`}</Text>
      </View>
      <Button label={s.staff ? "Change" : "Pick"} variant="outline" size="md" onPress={() => router.push({ pathname: "/manage/staff", params: { shiftId: s.id } })} />
    </Card>
  );
}

function DirectionsLink({ url, place }: { url: string; place: string }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => Linking.openURL(url)}
      accessibilityRole="link"
      accessibilityLabel={`Directions to ${place}`}
      hitSlop={8}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44, opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name="directions" size={18} color={t.tealText} />
      <Text variant="bodySemibold" tone="tealText">Directions</Text>
    </Pressable>
  );
}

function Crew({ s }: { s: AdminShiftDetail }) {
  return (
    <Section title={isAdHocKind(s.kind) ? "Signed up" : "Assigned"} aside={<Text variant="small" tone="mutedText" tabular>{s.confirmedCount} of {s.capacity}</Text>}>
      {s.crew.length === 0 ? (
        <EmptyLine text={s.status === "DRAFT" ? "Publish it first, then add volunteers or let them sign up." : "Nobody rostered yet."} />
      ) : (
        <Card padded={false}>
          {s.crew.map((m, i) => <CrewRow key={m.assignmentId} m={m} s={s} first={i === 0} />)}
        </Card>
      )}
      {s.released.length > 0 && (
        <Banner tone="orange">
          <Text variant="smallBold" tone="orangeText">Released from this shift</Text>
          {s.released.map((r) => (
            <Text key={r.volunteerId} variant="small" tone="orangeText">{fullName(r)} {r.away}</Text>
          ))}
        </Banner>
      )}
    </Section>
  );
}

function CrewRow({ m, s, first }: { m: AdminCrewMember; s: AdminShiftDetail; first: boolean }) {
  const t = useTheme();
  const mark = useAction(adminActions.markAttendance);
  const remove = useAction(adminActions.removeFromShift);
  const name = fullName(m);
  const set = (status: "ATTENDED" | "NO_SHOW") => mark.mutate({ assignmentId: m.assignmentId, status: m.status === status ? "CONFIRMED" : status });
  const confirmRemove = () =>
    Alert.alert(`Take ${m.firstName} off this shift?`, "They are not told by the app, so let them know.", [
      { text: `Keep ${m.firstName}`, style: "cancel" },
      { text: "Take off", style: "destructive", onPress: () => remove.mutate(m.assignmentId) },
    ]);
  return (
    <View style={{ gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: t.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable onPress={() => router.push({ pathname: "/admin/volunteers/[id]", params: { id: m.volunteerId } })} accessibilityRole="button" accessibilityLabel={`${name}, ${SOURCE_LABEL[m.source]}. Opens their profile.`} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Avatar person={m} size="sm" />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text variant="bodyBold" style={{ flexShrink: 1 }}>{name}</Text>
              {m.firstAider && <FirstAidMark />}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Chip tone="neutral" small label={SOURCE_LABEL[m.source]} />
              {!s.canMark && m.status === "ATTENDED" && <Chip tone="good" icon="checkCircle" small label="Attended" />}
              {!s.canMark && m.status === "NO_SHOW" && <Chip tone="bad" icon="xCircle" small label="No-show" />}
              {m.siteInduction && <Chip tone={m.siteInduction === "ACCEPTED" ? "good" : "warn"} icon="siteSafety" small label={m.siteInduction === "ACCEPTED" ? "Induction accepted" : m.siteInduction === "CHANGED" ? "Induction changed since" : "Induction not accepted"} />}
            </View>
          </View>
        </Pressable>
        {m.phone && <Button label="Call" icon="phone" variant="outline" size="md" accessibilityHint={`Calls ${name}`} onPress={() => callNumber(m.phone!)} />}
      </View>
      {s.canMark ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Button label="Attended" variant={m.status === "ATTENDED" ? "primary" : "outline"} block loading={mark.isPending && mark.variables?.status !== "NO_SHOW"} onPress={() => set("ATTENDED")} /></View>
          <View style={{ flex: 1 }}><Button label="No-show" variant={m.status === "NO_SHOW" ? "primary" : "outline"} block loading={mark.isPending && mark.variables?.status === "NO_SHOW"} onPress={() => set("NO_SHOW")} /></View>
        </View>
      ) : (
        s.canChangeCrew && m.status === "CONFIRMED" && (
          // Lined up under the name: the avatar and gap, less the text button's own padding.
          <View style={{ flexDirection: "row", marginLeft: 32, marginTop: -6 }}>
            <Button label="Take off this shift" icon="personRemove" variant="ghost" size="md" loading={remove.isPending} onPress={confirmRemove} />
          </View>
        )
      )}
    </View>
  );
}

function AddVolunteer({ s }: { s: AdminShiftDetail }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const shown = s.candidates.filter((c) => !query || fullName(c).toLowerCase().includes(query));
  return (
    <Section title={s.isGap ? "Find cover" : "Add a volunteer"}>
      <Text variant="small" tone="mutedText">
        Only volunteers who hold the role, have current training, are not away and are not on another shift that day are listed. They are emailed, and sent a push notification if they use the app.
      </Text>
      {s.candidates.length > 6 && <Field label="Search" value={q} onChangeText={setQ} placeholder="Name" autoCorrect={false} returnKeyType="search" />}
      {shown.length === 0 ? (
        <EmptyLine text={s.candidates.length === 0 ? "Nobody else can be added right now." : "Nobody by that name."} />
      ) : (
        <Card padded={false}>
          {shown.map((c, i) => <CandidateRow key={c.id} c={c} shiftId={s.id} shiftName={s.name} first={i === 0} />)}
        </Card>
      )}
    </Section>
  );
}

function CandidateRow({ c, shiftId, shiftName, first }: { c: AdminCandidate; shiftId: string; shiftName: string; first: boolean }) {
  const t = useTheme();
  const add = useAction(adminActions.addToShift);
  const name = fullName(c);
  const detail = [c.lastMinuteOk ? "Happy to help last minute" : null, c.coversBefore > 0 ? `Covered ${plural(c.coversBefore, "gap", "gaps")} before` : null].filter(Boolean).join(" · ");
  const confirm = () =>
    Alert.alert(`Add ${c.firstName} to ${shiftName}?`, `${c.firstName} is emailed, and sent a push notification if they use the app.`, [
      { text: "Not now", style: "cancel" },
      { text: `Add ${c.firstName}`, onPress: () => add.mutate({ shiftId, volunteerId: c.id }) },
    ]);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: t.border }}>
      <Avatar person={c} size="sm" />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyBold">{name}</Text>
        {detail !== "" && <Text variant="small" tone="mutedText">{detail}</Text>}
      </View>
      {/* Together, so they line up however tall the name makes the row. */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {c.phone && <IconButton icon="phone" label={`Call ${c.firstName}`} hint={c.phone} onPress={() => callNumber(c.phone!)} />}
        <Button label="Add" icon="personAdd" variant="outline" size="md" loading={add.isPending} accessibilityHint={`Adds ${name} to the shift`} onPress={confirm} />
      </View>
    </View>
  );
}
