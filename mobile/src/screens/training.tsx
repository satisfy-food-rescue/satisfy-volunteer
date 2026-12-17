import { router } from "expo-router";
import { Pressable, View } from "react-native";

import type { ModuleSummary, TrainingOverview } from "@satisfy/core/api";
import { formatDate, relativeDays } from "@satisfy/core/dates";
import { DELIVERY_LABEL } from "@satisfy/core/domain";
import { trainingSummaryLine } from "@satisfy/core/training";
import { QueryScreen } from "@/components/screen";
import { SessionCard } from "@/components/session-card";
import { Card } from "@/components/ui/card";
import { Chip, TrainingChip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { useSession, useTraining } from "@/lib/queries";
import { radius, useTheme, type Palette } from "@/theme";

export function TrainingScreen() {
  const query = useTraining();
  const staff = useSession().data?.staff ?? false;
  return (
    <QueryScreen query={query}>
      {(training) => (
        <>
          {!training.induction.complete && <InductionBanner toDo={training.induction.toDo} />}
          <Summary training={training} staff={staff} />
          <View style={{ gap: 10 }}>
            {training.required.map((m) => (
              <ModuleRow key={m.id} module={m} today={training.today} inductionSaid={!training.induction.complete} />
            ))}
          </View>
          {/* Only for someone with in-person training still to do, or a
              session booked: a harvester never needs the warehouse stages. */}
          {(training.sessions.length > 0 || training.required.some((m) => m.delivery === "IN_PERSON" && m.status !== "COMPLETE")) && (
            <Section title="Upcoming sessions">
              {training.sessions.length === 0 ? <EmptyLine text="No sessions for your training scheduled right now. New sessions show up here as soon as they are booked in." /> : training.sessions.map((s) => <SessionCard key={s.id} session={s} />)}
            </Section>
          )}
          {training.comingSoon.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text variant="bodyBold" tone="mutedText" accessibilityRole="header">
                Coming soon
              </Text>
              {training.comingSoon.map((m) => (
                <ComingSoonRow key={m.id} module={m} />
              ))}
            </View>
          )}
          {training.notRequired.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text variant="bodyBold" tone="mutedText" accessibilityRole="header">
                Not required for your roles
              </Text>
              {training.notRequired.map((m) => (
                <NotRequiredRow key={m.id} module={m} />
              ))}
            </View>
          )}
        </>
      )}
    </QueryScreen>
  );
}

/** Training opens once the induction is done, so it leads the screen until
 *  then. */
function InductionBanner({ toDo }: { toDo: string }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens your induction"
      onPress={() => router.push("/induction")}
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: 12,
        padding: 16,
        borderRadius: radius.card,
        borderCurve: "continuous",
        borderWidth: 1,
        borderColor: pressed ? t.skyText : t.skyTint,
        backgroundColor: t.skyTint,
      })}
    >
      <View style={{ paddingTop: 2 }}>
        <Icon name="induction" size={22} color={t.skyText} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyBold">Start with your induction</Text>
        <Text variant="small" tone="inkSoft">
          Before training, we need {toDo}. Your modules open once it is done.
        </Text>
      </View>
      <View style={{ paddingTop: 3 }}>
        <Icon name="chevronRight" size={16} color={t.skyText} />
      </View>
    </Pressable>
  );
}

const BAR: Record<string, keyof Palette | null> = { COMPLETE: "green", DUE_SOON: "orange", OVERDUE: "bad", NOT_STARTED: null };

function Summary({ training, staff }: { training: TrainingOverview; staff: boolean }) {
  const t = useTheme();
  const s = training.summary;
  const text = trainingSummaryLine(s, staff);
  return (
    <Card border={s.compliant ? "green50" : "border"} background={s.compliant ? "greenTintSoft" : "card"} style={{ padding: 20 }}>
      <Text variant="display" tabular>
        {s.current}{" "}
        <Text variant="title" tone="mutedText">
          of {s.required}
        </Text>
      </Text>
      <Text variant="bodySemibold">modules current</Text>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={`${s.current} of ${s.required} modules current`}
        style={{ flexDirection: "row", height: 10, marginTop: 12, borderRadius: radius.pill, overflow: "hidden", backgroundColor: t.muted, gap: 2 }}
      >
        {training.required.map((m) => {
          const fill = BAR[m.status];
          return <View key={m.id} style={{ flex: 1, backgroundColor: fill ? t[fill] : "transparent" }} />;
        })}
      </View>
      <Text variant="small" tone="inkSoft" style={{ marginTop: 12 }}>
        {text}
      </Text>
    </Card>
  );
}

/** A date that never breaks across lines, so "18 August 2027" stays whole. */
function date(iso: string): string {
  return formatDate(iso).replace(/ /g, "\u00a0");
}

function statusLine(m: ModuleSummary, today: string): string {
  if (m.notApplicable) return "The coordinator has marked this as not needed for you.";
  switch (m.status) {
    case "NOT_STARTED":
      // The chip already says Not started.
      return m.mandatoryBeforeFirstShift ? "Required before your first shift." : "";
    case "COMPLETE":
      return m.expiresISO ? `Completed ${date(m.completedISO!)} · expires ${date(m.expiresISO)}` : `Completed ${date(m.completedISO!)} · does not expire`;
    case "DUE_SOON":
      return `Expires ${date(m.expiresISO!)} (${relativeDays(m.expiresISO!, today)})`;
    case "OVERDUE":
      return `Expired ${date(m.expiresISO!)} (${relativeDays(m.expiresISO!, today)})`;
    default:
      return "";
  }
}

/** `inductionSaid`: the induction banner above already says the modules
 *  open once it is done, so a row locked by it does not repeat that. */
function ModuleRow({ module: m, today, inductionSaid }: { module: ModuleSummary; today: string; inductionSaid: boolean }) {
  const t = useTheme();
  const online = m.delivery === "ONLINE_CONFIRM";
  const locked = m.status !== "COMPLETE" && m.lockedReason !== null;
  const status = statusLine(m, today);
  const lockLine = !locked
    ? null
    : m.lockKind === "after" && m.after
      ? `Opens once ${m.after.name} is done.`
      : m.lockKind === "induction"
        ? inductionSaid
          ? null
          : "Opens once your induction is done."
        : m.lockedReason;
  const actionable = m.status !== "COMPLETE" && !locked;
  // Done before: open to read again.
  const readable = online && m.lockKind !== "development" && m.completedISO !== null;
  const body = (pressed: boolean) => (
    <Card border={pressed ? "tealText" : "border"} style={{ gap: 8 }}>
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 12, rowGap: 6 }}>
          <Text variant="bodyBold" style={{ flexShrink: 1 }}>
            {m.name}
          </Text>
          <TrainingChip status={m.status} notApplicable={m.notApplicable} small />
        </View>
        <Text variant="small" tone="mutedText">
          {m.validityMonths ? `Valid ${m.validityMonths} months` : "Once only"} · {DELIVERY_LABEL[m.delivery]}
        </Text>
      </View>
      {status !== "" && (
        <Text variant="small" tone="inkSoft" tabular>
          {status}
        </Text>
      )}
      {m.graceUntilISO && (
        <Text variant="smallSemibold" tone="orangeText">
          New training: complete it by {date(m.graceUntilISO)} to keep booking.
        </Text>
      )}
      {lockLine && (
        <View style={{ flexDirection: "row", gap: 6 }}>
          <View style={{ paddingTop: 3 }}>
            <Icon name="lock" size={14} color={t.mutedText} />
          </View>
          <Text variant="small" tone="mutedText" style={{ flex: 1 }}>
            {lockLine}
          </Text>
        </View>
      )}
      {(actionable || readable) && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name={online ? "book" : "calendar"} size={15} color={t.tealText} />
          <Text variant="smallBold" tone="tealText">
            {!online ? "Book a session" : actionable ? "Complete it online" : "Read it again"}
          </Text>
          <Icon name="chevronRight" size={13} color={t.tealText} />
        </View>
      )}
    </Card>
  );
  if (!actionable && !readable) return body(false);
  return (
    <Pressable onPress={() => router.push({ pathname: "/module/[code]", params: { code: m.code } })} accessibilityRole="button">{({ pressed }) => body(pressed)}</Pressable>
  );
}

/** A module still in development for the volunteer's roles: shown so they
 *  know it is on its way, never actionable. */
function ComingSoonRow({ module: m }: { module: ModuleSummary }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: t.border,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="smallSemibold">{m.name}</Text>
        <Text variant="small" tone="mutedText">
          {m.description}
        </Text>
      </View>
      <Chip tone="neutral" icon="inDevelopment" label="In development" small />
    </View>
  );
}

function NotRequiredRow({ module: m }: { module: ModuleSummary }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: t.border,
      }}
    >
      <Text variant="small" tone="mutedText" style={{ flex: 1 }}>
        {m.name}
      </Text>
      <TrainingChip status="NOT_REQUIRED" small />
    </View>
  );
}
