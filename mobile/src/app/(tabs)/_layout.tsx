import { NativeTabs } from "expo-router/native-tabs";
import { View } from "react-native";

import { HARVEST_ROLE, harvestOnly, isRegularRole, volunteerRolesOf } from "@satisfy/core/domain";

import { ErrorState, LoadingState } from "@/components/ui/states";
import { useSession } from "@/lib/queries";
import { useTheme } from "@/theme";

function badge(n: number | undefined) {
  return n ? String(n) : undefined;
}

export default function TabsLayout() {
  const t = useTheme();
  const { data, error, refetch } = useSession();
  // Which tabs show depends on who is signed in, and NativeTabs resets
  // (back to its last tab) when that set changes after it mounts. So wait
  // for the session, which signing in has already cached, on a cold start.
  if (!data) {
    return (
      <View style={{ flex: 1, justifyContent: "center", backgroundColor: t.background }}>
        {error ? <ErrorState message={error.message} onRetry={() => refetch()} /> : <LoadingState />}
      </View>
    );
  }
  // Me leads to the induction, so it carries what is to do there.
  const toDo = data.badges.induction;
  // Harvest-only volunteers never book warehouse or driver shifts or cover,
  // so Harvest takes the place of Shifts and Cover (as on the website).
  const onlyHarvest = harvestOnly(data.me);
  // Coordinators get the admin screens. One who does not volunteer has no
  // use for the volunteer tabs: Home becomes their Today, beside the roster
  // and the volunteers. One who also volunteers keeps them, with Admin in
  // place of Cover (open gaps are still on Home).
  const coordinator = data.coordinator ?? null;
  const onlyCoordinates = !!coordinator && !coordinator.alsoVolunteers;
  // Employees read the roster (their Home) and do their training. One who
  // volunteers too also gets Shifts for regular roles and Harvest when in
  // the harvest pool, as on the website.
  const staff = data.staff;
  const staffRoles = staff ? volunteerRolesOf(data.me) : [];
  const staffHarvest = staffRoles.includes(HARVEST_ROLE);
  const staffShifts = staffRoles.some(isRegularRole);
  const applications = coordinator?.applications ?? 0;
  return (
    <NativeTabs
      tintColor={t.tealText}
      iconColor={{ default: t.mutedText, selected: t.tealText }}
      labelStyle={{ default: { color: t.mutedText }, selected: { color: t.tealText } }}
      badgeBackgroundColor={t.orange}
      badgeTextColor={t.onOrange}
      backgroundColor={process.env.EXPO_OS === "android" ? t.card : undefined}
      indicatorColor={t.tealTint}
      labelVisibilityMode="labeled"
    >
      <NativeTabs.Trigger name="(home)">
        {/* One element whose props change, so the tab is not remounted when
            the session arrives. */}
        <NativeTabs.Trigger.Icon
          sf={staff ? "calendar" : onlyCoordinates ? { default: "square.grid.2x2", selected: "square.grid.2x2.fill" } : { default: "house", selected: "house.fill" }}
          md={staff ? "calendar_month" : onlyCoordinates ? "dashboard" : "home"}
        />
        <NativeTabs.Trigger.Label>{staff ? "Roster" : onlyCoordinates ? "Today" : "Home"}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!onlyCoordinates || !applications}>{badge(applications)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(harvest)" hidden={staff ? !staffHarvest : !onlyHarvest || onlyCoordinates}>
        <NativeTabs.Trigger.Icon sf={{ default: "leaf", selected: "leaf.fill" }} md="eco" />
        <NativeTabs.Trigger.Label>Harvest</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(shifts)" hidden={staff ? !staffShifts : onlyHarvest || onlyCoordinates}>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
        <NativeTabs.Trigger.Label>Shifts</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(cover)" hidden={staff || onlyHarvest || !!coordinator}>
        <NativeTabs.Trigger.Icon sf={{ default: "hand.raised", selected: "hand.raised.fill" }} md="volunteer_activism" />
        <NativeTabs.Trigger.Label>Cover</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!data.badges.cover}>{badge(data.badges.cover)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(admin)" hidden={!coordinator || onlyCoordinates}>
        <NativeTabs.Trigger.Icon sf={{ default: "square.grid.2x2", selected: "square.grid.2x2.fill" }} md="dashboard" />
        <NativeTabs.Trigger.Label>Admin</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!applications}>{badge(applications)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(roster)" hidden={!onlyCoordinates}>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
        <NativeTabs.Trigger.Label>Roster</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(people)" hidden={!onlyCoordinates}>
        <NativeTabs.Trigger.Icon sf={{ default: "person.2", selected: "person.2.fill" }} md="group" />
        <NativeTabs.Trigger.Label>Volunteers</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(training)" hidden={onlyCoordinates}>
        <NativeTabs.Trigger.Icon sf={{ default: "graduationcap", selected: "graduationcap.fill" }} md="school" />
        <NativeTabs.Trigger.Label>Training</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!data.badges.training}>{badge(data.badges.training)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(me)">
        <NativeTabs.Trigger.Icon sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }} md="account_circle" />
        <NativeTabs.Trigger.Label>Me</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!toDo}>{badge(toDo)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
