import type { Href } from "expo-router";

/** Each tab's root. Tabs share their detail screens, so a bare "/shifts"
 *  would open Shifts inside the current tab; switching tabs needs the group. */
export const TAB = {
  home: "/(tabs)/(home)",
  shifts: "/(tabs)/(shifts)/shifts",
  cover: "/(tabs)/(cover)/cover",
  training: "/(tabs)/(training)/training",
  me: "/(tabs)/(me)/me",
  /** Only a tab for harvest-only volunteers; otherwise open "/harvest". */
  harvest: "/(tabs)/(harvest)/harvest",
} as const satisfies Record<string, Href>;

/** Maps a web app path (what emails and push notifications link to, e.g.
 *  "/app/shifts/abc") to the matching screen in the native app. Unknown
 *  paths land on Home rather than a dead end. */
export function routeForWebPath(url: string | undefined | null): Href {
  if (!url) return TAB.home;
  const path = url.replace(/^[a-z]+:\/\/[^/]+/i, "").split(/[?#]/)[0].replace(/\/+$/, "");
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "admin") return adminRoute(parts);
  if (parts[0] !== "app") return TAB.home;
  const [, section, id] = parts;
  switch (section) {
    case undefined:
      return TAB.home;
    case "shifts":
      return id ? { pathname: "/shift/[id]", params: { id } } : TAB.shifts;
    case "gaps":
      return TAB.cover;
    case "training":
      return id ? { pathname: "/module/[code]", params: { code: id } } : TAB.training;
    case "slot":
      return "/slot";
    case "harvest":
      return "/harvest";
    case "induction":
      return "/induction";
    case "agreements":
      return id ? { pathname: "/agreements/[id]", params: { id } } : "/agreements";
    case "resources":
    // Policies became resources; older emails still link there.
    case "policies":
      return id ? { pathname: "/resources/[id]", params: { id } } : "/resources";
    case "attendance":
      return id ? { pathname: "/attendance/[id]", params: { id } } : "/attendance";
    case "profile":
      return TAB.me;
    default:
      return TAB.home;
  }
}

/** A coordinator's link into the admin: the matching coordinator screen,
 *  else their Today. Set-up pages that are only on the website land there
 *  too. */
function adminRoute([, section, id, detail]: string[]): Href {
  switch (section) {
    case "roster":
      return id && id !== "bulk" && id !== "new" ? { pathname: "/admin/shift/[id]", params: { id } } : "/admin/roster";
    case "harvests":
      return "/admin/harvests";
    case "volunteers":
      return id ? { pathname: "/admin/volunteers/[id]", params: { id } } : "/admin/volunteers";
    case "applications":
      return "/admin/applications";
    case "absences":
      return "/admin/absences";
    case "training":
      return id === "sessions" && detail ? { pathname: "/admin/sessions/[id]", params: { id: detail } } : "/admin/sessions";
    case "announcements":
      return "/admin/announce";
    default:
      return "/admin";
  }
}
