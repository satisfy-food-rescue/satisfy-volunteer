import { router } from "expo-router";
import { Alert, Linking, View } from "react-native";

import type { AdminApplication } from "@satisfy/core/api";
import { relativeDay } from "@satisfy/core/dates";
import { ROLE_LABEL, fullAddress } from "@satisfy/core/domain";
import { callNumber } from "@/components/admin/rows";
import { QueryScreen } from "@/components/screen";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Section } from "@/components/ui/section";
import { EmptyState } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { adminActions, useAction, useAdminApplications, useSession } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

const EXISTING: Record<NonNullable<AdminApplication["existing"]>, string> = {
  ACTIVE: "Already has an active account with this email. Decline this and update their profile instead",
  INACTIVE: "Volunteered with Satisfy before. Approving brings their account back, with their history and training",
  COORDINATOR: "Was a coordinator. Approving brings their account back as a volunteer; coordinator access is given back on the website",
  VOLUNTEERING: "Already volunteers with Satisfy. Approving adds what they asked for to their account",
};

/** Sign-ups waiting for review, then the waiting list. Approving creates
 *  the account and emails them an invite to sign in. Harvest only sign-ups
 *  are approved straight away and never wait here. */
export function AdminApplicationsScreen() {
  const query = useAdminApplications();
  const today = useSession().data?.today ?? "";
  return (
    <QueryScreen query={query}>
      {({ pending, waitlisted = [] }) => (
        <>
          {pending.length === 0 ? (
            <EmptyState icon="inbox" title="Queue is clear" text="New volunteers who sign up on the website or in the app wait here for you. Harvest-only sign-ups are approved straight away." />
          ) : (
            <>
              <Text variant="body" tone="inkSoft">
                Approving creates their account and emails them a sign-in invite. They do their online induction in the app, then book their own initial visit.
              </Text>
              {pending.map((a) => <ApplicationCard key={a.id} a={a} today={today} />)}
            </>
          )}
          {waitlisted.length > 0 && (
            <Section title={`Waiting list (${waitlisted.length})`}>
              <Text variant="small" tone="mutedText">Oldest first. They know they are waiting; approve them when there is room.</Text>
              {waitlisted.map((a) => <ApplicationCard key={a.id} a={a} today={today} waitlisted />)}
            </Section>
          )}
        </>
      )}
    </QueryScreen>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="smallSemibold" tone="mutedText">{label}</Text>
      <Text variant="body" selectable>{value}</Text>
    </View>
  );
}

function ApplicationCard({ a, today, waitlisted = false }: { a: AdminApplication; today: string; waitlisted?: boolean }) {
  const t = useTheme();
  const approve = useAction(adminActions.approve);
  const confirmApprove = () =>
    Alert.alert(
      `Approve ${a.firstName}?`,
      a.existing === "VOLUNTEERING" ? `This adds what they asked for to ${a.firstName}'s account and emails them.` : `This creates their account as ${a.startingRoles.map((r) => ROLE_LABEL[r]).join(", ")} and emails ${a.email} an invite to sign in.`,
      [
        { text: "Not yet", style: "cancel" },
        { text: "Approve", onPress: () => approve.mutate(a.id) },
      ],
    );
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar person={a} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading">{a.firstName} {a.lastName}</Text>
          <Text variant="small" tone="mutedText">{[a.suburb, a.sourceLabel, today ? relativeDay(a.submittedISO, today) : null].filter(Boolean).join(" · ")}</Text>
        </View>
      </View>
      {a.existing && (
        <View style={{ padding: 12, borderRadius: radius.lg, borderCurve: "continuous", backgroundColor: t.orangeTint }}>
          <Text variant="smallSemibold" tone="orangeText">{EXISTING[a.existing]}.</Text>
        </View>
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {a.interests.map((r) => <Chip key={r} tone="info" small label={ROLE_LABEL[r]} />)}
      </View>
      {a.streetAddress && <Line label="Address" value={fullAddress(a) ?? a.streetAddress} />}
      <Line label="Availability" value={a.availability} />
      {a.message && <Line label="Message" value={a.message} />}
      <Line label="Emergency contact" value={[a.emergencyName, a.emergencyPhone].filter(Boolean).join(", ") || "Not given"} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {a.phone && <Button label="Call" icon="phone" variant="outline" size="md" onPress={() => callNumber(a.phone!)} accessibilityHint={a.phone} />}
        <Button label="Email" icon="mail" variant="outline" size="md" onPress={() => Linking.openURL(`mailto:${a.email}`)} accessibilityHint={a.email} />
      </View>
      <Button label={`Approve ${a.firstName}`} icon="check" block loading={approve.isPending} disabled={a.existing === "ACTIVE"} onPress={confirmApprove} />
      <View style={{ flexDirection: "row", gap: 8 }}>
        {!waitlisted && (
          <View style={{ flex: 1 }}><Button label="Waiting list" icon="waitlist" variant="outline" block onPress={() => router.push({ pathname: "/manage/waitlist", params: { applicationId: a.id, name: a.firstName } })} /></View>
        )}
        <View style={{ flex: 1 }}><Button label="Decline" variant="outline" block onPress={() => router.push({ pathname: "/manage/decline", params: { applicationId: a.id, name: a.firstName } })} /></View>
      </View>
    </Card>
  );
}
