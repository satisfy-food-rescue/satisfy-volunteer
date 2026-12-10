import { Stack } from "expo-router";

import { AGREEMENTS_TITLE, RESOURCES_TITLE, RESOURCE_SECTION } from "@satisfy/core/domain";

import { useSession } from "@/lib/queries";
import { font, useTheme } from "@/theme";

// One stack per tab, sharing the detail screens so a shift opened from Cover
// stays in the Cover tab. Harvest is only a tab for harvest-only volunteers
// (see the tabs layout); for everyone else it is a screen under Me. Admin,
// Roster and Volunteers are tabs for coordinators (see the tabs layout); the
// coordinator screens are shared like the rest.
const ROOTS = {
  home: { name: "index", title: "Home" },
  shifts: { name: "shifts", title: "Shifts" },
  cover: { name: "cover", title: "Cover" },
  training: { name: "training", title: "Training" },
  me: { name: "me", title: "Me" },
  harvest: { name: "harvest", title: "Harvest" },
  admin: { name: "admin/index", title: "Admin" },
  roster: { name: "admin/roster", title: "Roster" },
  people: { name: "admin/volunteers/index", title: "Volunteers" },
} as const;

type Tab = keyof typeof ROOTS;

// A screen opened straight from a link (a notification, say) gets its tab's
// root underneath it, so there is always a way back. Keyed by group, as the
// stack is shared: the top-level anchor is Home's.
export const unstable_settings = {
  anchor: ROOTS.home.name,
  shifts: { anchor: ROOTS.shifts.name },
  cover: { anchor: ROOTS.cover.name },
  training: { anchor: ROOTS.training.name },
  me: { anchor: ROOTS.me.name },
  harvest: { anchor: ROOTS.harvest.name },
  admin: { anchor: ROOTS.admin.name },
  roster: { anchor: ROOTS.roster.name },
  people: { anchor: ROOTS.people.name },
};

export default function TabStackLayout({ segment }: { segment: string }) {
  const t = useTheme();
  const tab = segment.replace(/[()]/g, "") as Tab;
  const root = ROOTS[tab] ?? ROOTS.home;
  // A coordinator who does not volunteer has their Today as Home, with a
  // title bar like the other coordinator screens.
  const { data } = useSession();
  const today = tab === "home" && !!data?.coordinator && !data.coordinator.alsoVolunteers;
  // An employee's Home is the roster.
  const staffHome = tab === "home" && !!data?.staff;
  return (
    <Stack
      screenOptions={({ route }) => ({
        // Another tab's root opened by a link inside this stack keeps its own
        // title rather than its route name.
        title: Object.values(ROOTS).find((r) => r.name === route.name)?.title,
        headerTintColor: t.tealText,
        headerTitleStyle: { fontFamily: font.bold, color: t.ink },
        headerLargeTitleStyle: { fontFamily: font.bold, color: t.ink },
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        // Transparent, not the page colour: on iOS 26 an opaque large-title
        // bar hides the large title itself, leaving an empty band.
        headerLargeStyle: { backgroundColor: "transparent" },
        // On iOS the bar stays clear so content scrolling under it gets the
        // system's soft blur, as Home's status bar does. Every screen here
        // scrolls with automatic insets, so nothing starts hidden under it.
        headerTransparent: process.env.EXPO_OS === "ios",
        headerStyle: process.env.EXPO_OS === "ios" ? undefined : { backgroundColor: t.background },
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: t.background },
      })}
    >
      <Stack.Screen name={root.name} options={{ title: today ? "Today" : staffHome ? "Roster" : root.title, headerLargeTitleEnabled: true, headerShown: tab !== "home" || today || staffHome }} />
      <Stack.Screen name="shift/[id]" options={{ title: "" }} />
      <Stack.Screen name="module/[code]" options={{ title: "" }} />
      <Stack.Screen name="slot" options={{ title: "My regular slot" }} />
      {/* The Harvest tab's root is this same screen, declared above. */}
      {tab !== "harvest" && <Stack.Screen name="harvest" options={{ title: "Harvest" }} />}
      <Stack.Screen name="induction" options={{ title: "Your induction" }} />
      <Stack.Screen name="agreements/index" options={{ title: AGREEMENTS_TITLE }} />
      <Stack.Screen name="agreements/[id]" options={{ title: "" }} />
      <Stack.Screen name="resources/index" options={{ title: RESOURCES_TITLE }} />
      <Stack.Screen name="resources/policies" options={{ title: RESOURCE_SECTION.POLICY.title }} />
      <Stack.Screen name="resources/[id]" options={{ title: "" }} />
      <Stack.Screen name="attendance/index" options={{ title: "Harvest attendance" }} />
      <Stack.Screen name="attendance/[id]" options={{ title: "" }} />
      {/* Coordinators. The three tab roots are declared above for their tab. */}
      {tab !== "admin" && <Stack.Screen name="admin/index" options={{ title: "Admin" }} />}
      {tab !== "roster" && <Stack.Screen name="admin/roster" options={{ title: "Roster" }} />}
      {tab !== "people" && <Stack.Screen name="admin/volunteers/index" options={{ title: "Volunteers" }} />}
      <Stack.Screen name="admin/harvests" options={{ title: "Harvests" }} />
      <Stack.Screen name="admin/harvest-form" options={{ title: "" }} />
      <Stack.Screen name="admin/site-form/[id]" options={{ title: "Site form" }} />
      <Stack.Screen name="admin/shift/[id]" options={{ title: "" }} />
      <Stack.Screen name="admin/volunteers/[id]" options={{ title: "" }} />
      <Stack.Screen name="admin/applications" options={{ title: "Applications" }} />
      <Stack.Screen name="admin/absences" options={{ title: "Absences" }} />
      <Stack.Screen name="admin/sessions/index" options={{ title: "Training sessions" }} />
      <Stack.Screen name="admin/sessions/[id]" options={{ title: "" }} />
      <Stack.Screen name="admin/announce" options={{ title: "New announcement" }} />
    </Stack>
  );
}
