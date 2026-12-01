import { describe, expect, it } from "vitest";

import { routeForWebPath, TAB } from "./links";

describe("routeForWebPath", () => {
  it("maps shift links from push notifications to the shift screen", () => {
    expect(routeForWebPath("/app/shifts/cm123")).toEqual({ pathname: "/shift/[id]", params: { id: "cm123" } });
  });

  it("accepts absolute URLs, query strings and trailing slashes", () => {
    expect(routeForWebPath("https://volunteers.example.org/app/shifts/cm123/?from=email#top")).toEqual({ pathname: "/shift/[id]", params: { id: "cm123" } });
  });

  it("maps each volunteer section to its tab or screen", () => {
    expect(routeForWebPath("/app")).toBe(TAB.home);
    expect(routeForWebPath("/app/shifts")).toBe(TAB.shifts);
    expect(routeForWebPath("/app/gaps")).toBe(TAB.cover);
    expect(routeForWebPath("/app/training")).toBe(TAB.training);
    expect(routeForWebPath("/app/training/MANUAL_HANDLING")).toEqual({ pathname: "/module/[code]", params: { code: "MANUAL_HANDLING" } });
    expect(routeForWebPath("/app/slot")).toBe("/slot");
    expect(routeForWebPath("/app/harvest")).toBe("/harvest");
    expect(routeForWebPath("/app/induction")).toBe("/induction");
    expect(routeForWebPath("/app/agreements")).toBe("/agreements");
    expect(routeForWebPath("/app/resources")).toBe("/resources");
    expect(routeForWebPath("/app/profile")).toBe(TAB.me);
  });

  it("maps a new resource's notification to that resource", () => {
    expect(routeForWebPath("/app/resources/cm456")).toEqual({ pathname: "/resources/[id]", params: { id: "cm456" } });
    // A harvest lead's email links to the harvest's attendance.
    expect(routeForWebPath("/app/attendance")).toBe("/attendance");
    expect(routeForWebPath("/app/attendance/cm789")).toEqual({ pathname: "/attendance/[id]", params: { id: "cm789" } });
    expect(routeForWebPath("/app/agreements/cm789")).toEqual({ pathname: "/agreements/[id]", params: { id: "cm789" } });
  });

  it("maps a coordinator's admin links to the coordinator screens", () => {
    expect(routeForWebPath("/admin")).toBe("/admin");
    expect(routeForWebPath("https://volunteers.example.org/admin/roster/cm1")).toEqual({ pathname: "/admin/shift/[id]", params: { id: "cm1" } });
    expect(routeForWebPath("/admin/roster/bulk")).toBe("/admin/roster");
    expect(routeForWebPath("/admin/volunteers/cm2")).toEqual({ pathname: "/admin/volunteers/[id]", params: { id: "cm2" } });
    expect(routeForWebPath("/admin/applications#cm3")).toBe("/admin/applications");
    expect(routeForWebPath("/admin/training/sessions/cm4")).toEqual({ pathname: "/admin/sessions/[id]", params: { id: "cm4" } });
    // Set-up is only on the website.
    expect(routeForWebPath("/admin/shift-types")).toBe("/admin");
  });

  it("sends an older email's policy link to Resources", () => {
    expect(routeForWebPath("/app/policies")).toBe("/resources");
    expect(routeForWebPath("/app/policies/cm456")).toEqual({ pathname: "/resources/[id]", params: { id: "cm456" } });
  });

  it("sends anything else home", () => {
    expect(routeForWebPath(undefined)).toBe(TAB.home);
    expect(routeForWebPath("")).toBe(TAB.home);
    expect(routeForWebPath("/about")).toBe(TAB.home);
    expect(routeForWebPath("/app/unknown")).toBe(TAB.home);
  });
});
