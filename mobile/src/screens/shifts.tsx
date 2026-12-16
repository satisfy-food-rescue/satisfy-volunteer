import { useState } from "react";
import { Pressable, View } from "react-native";

import type { ShiftsWeek } from "@satisfy/core/api";
import { formatDayShort, WEEKDAY_LONG, weekdayOf, weekMonday } from "@satisfy/core/dates";
import { QueryScreen } from "@/components/screen";
import { TodayPill, WeekSwitcher } from "@/components/week-switcher";
import { LockBanner } from "@/components/shift/lock-banner";
import { BookedSessionCard } from "@/components/booked-session";
import { ShiftCard } from "@/components/shift/shift-card";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { EmptyLine } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { locksOf } from "@/lib/locks";
import { useShiftsWeek } from "@/lib/queries";
import { useTheme } from "@/theme";

type WeekDay = ShiftsWeek["days"][number];

export function ShiftsScreen() {
  const [monday, setMonday] = useState<string | null>(null);
  const query = useShiftsWeek(monday);
  return (
    <QueryScreen query={query}>
      {(week) => {
        // Why some shifts are locked is said once, above the days, for days
        // still to come.
        // Harvests are left out, as on the web: their lock is the harvest pool,
        // joined from the Harvest tab.
        const ahead = week.days.filter((d) => d.iso >= week.today).flatMap((d) => d.shifts.filter((s) => s.kind !== "HARVEST"));
        const locks = locksOf(ahead);
        // Nothing in the week is open to them (a trainee, or an induction to
        // finish): the banner says why and what to do, and the week folds
        // away as a preview rather than a column of locked days, as on the web.
        const bookable = ahead.filter((s) => s.action.kind !== "CANCELLED" && s.action.kind !== "PAST");
        const mine = week.days.some((d) => d.shifts.some((s) => s.action.kind === "MINE"));
        // A training session they are going to keeps the week open: it is
        // how a trainee unlocks shifts. An older server sends no sessions.
        const session = week.days.some((d) => d.iso >= week.today && (d.sessions ?? []).length > 0);
        const nothingOpen = bookable.length > 0 && bookable.every((s) => s.action.kind === "BLOCKED") && !mine && !session;
        // In the current week the days gone by fold away so the week opens on
        // today, as on the web on a phone. An old week shows every day.
        const earlier = week.monday === weekMonday(week.today) ? week.days.filter((d) => d.iso < week.today) : [];
        return (
          <>
            <WeekSwitcher monday={week.monday} today={week.today} lastISO={week.days[4].iso} loading={query.isPlaceholderData} onChange={setMonday} />
            {locks.length > 0 && <LockBanner locks={locks} title={nothingOpen ? "None of these shifts are open to you yet" : undefined} />}
            {nothingOpen ? (
              <Folded key={week.monday} label="Preview this week's shifts" days={week.days} today={week.today} />
            ) : (
              <>
                {earlier.length > 0 && <Folded key={week.monday} label={`Earlier this week (${earlier.length} ${earlier.length === 1 ? "day" : "days"})`} days={earlier} today={week.today} />}
                {week.days.slice(earlier.length).map((day) => (
                  <Day key={day.iso} day={day} today={week.today} />
                ))}
              </>
            )}
          </>
        );
      }}
    </QueryScreen>
  );
}

/** Days folded away under a heading: the days gone by this week, or a week
 *  previewed by someone who cannot book any of it yet. */
function Folded({ label, days, today }: { label: string; days: WeekDay[]; today: string }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Card padded={false} background="cardSunk">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => ({ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, backgroundColor: pressed ? t.muted : "transparent" })}
      >
        <Text variant="bodySemibold" tone="inkSoft" style={{ flex: 1 }}>
          {label}
        </Text>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <Icon name="chevronDown" size={16} color={t.inkSoft} />
        </View>
      </Pressable>
      {open && (
        <View style={{ gap: 20, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 16 }}>
          {days.map((day) => (
            <Day key={day.iso} day={day} today={today} />
          ))}
        </View>
      )}
    </Card>
  );
}

function Day({ day, today }: { day: WeekDay; today: string }) {
  const isToday = day.iso === today;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, rowGap: 4 }}>
        <Text variant="heading" tone={isToday ? "tealText" : day.iso < today ? "mutedText" : "ink"} accessibilityRole="header">
          {WEEKDAY_LONG[weekdayOf(day.iso)]}
        </Text>
        <Text variant="small" tone="mutedText" tabular>
          {formatDayShort(day.iso)}
        </Text>
        {isToday && <TodayPill />}
        {day.away && <Chip tone="neutral" icon="calendarAway" small label="You're away" />}
      </View>
      {/* An app built before sessions joined the week gets none from an
          older server. */}
      {(day.sessions ?? []).map((s) => (
        <BookedSessionCard key={s.id} session={s} past={day.iso < today} />
      ))}
      {day.shifts.length === 0 && !day.sessions?.length ? <EmptyLine text="No shifts scheduled." /> : day.shifts.map((s) => <ShiftCard key={s.id} shift={s} hideReason />)}
    </View>
  );
}
