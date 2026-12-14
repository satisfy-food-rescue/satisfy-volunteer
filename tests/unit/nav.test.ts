import { describe, expect, it } from "vitest";
import { navFor } from "@/components/app/nav";

const you = (...args: Parameters<typeof navFor>) => navFor(...args).you.map((i) => i.href);

describe("navFor an employee", () => {
  it("leaves the induction and agreements to volunteers", () => {
    expect(you("staff")).toEqual(["/app/harvest", "/app/resources", "/app/profile", "/app/security"]);
    expect(navFor("staff").me.also).not.toContain("/app/agreements");
  });

  it("adds them for one who volunteers too", () => {
    expect(you("staff", false, ["HARVEST"])).toEqual(["/app/induction", "/app/agreements", "/app/resources", "/app/profile", "/app/security"]);
    expect(you("staff", false, ["WAREHOUSE"])).toEqual(["/app/slot", "/app/harvest", "/app/induction", "/app/agreements", "/app/resources", "/app/profile", "/app/security"]);
  });
});

describe("navFor a volunteer", () => {
  it("has agreements either way", () => {
    expect(you("volunteer")).toContain("/app/agreements");
    expect(you("harvest")).toContain("/app/agreements");
  });
});
