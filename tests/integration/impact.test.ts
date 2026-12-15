import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { IMPACT_FALLBACK } from "@/lib/brand";
import { IMPACT_META_KEY, IMPACT_SOURCE, getImpact, refreshImpact } from "@/lib/impact";
import { seedDemo } from "@/lib/demo/seed";
import { resetDb } from "./helpers";

const page = readFileSync(new URL("../fixtures/satisfy-home.html", import.meta.url), "utf8");

function websiteAnswers(body: string, status = 200) {
  const fetch = vi.fn(async () => new Response(body, { status, headers: { "content-type": "text/html" } }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("the impact figures", () => {
  beforeEach(resetDb);
  afterEach(() => vi.unstubAllGlobals());

  it("are the built-in ones until the website has been read", async () => {
    expect(await getImpact("2026-12-15")).toEqual({ ...IMPACT_FALLBACK, yearsRunning: 10 });
  });

  it("are the website's once read, for the web and the app alike", async () => {
    const fetch = websiteAnswers(page.replace("2,640,890", "2,701,355"));
    await refreshImpact();
    expect(fetch).toHaveBeenCalledWith(IMPACT_SOURCE, expect.anything());
    expect(await getImpact("2026-12-15")).toEqual({ kgRescued: 2_701_355, meals: 6_793_794, co2Tonnes: 1_128, co2Period: "2025/26", yearsRunning: 10 });
  });

  it("keep the last good figures when the website is down or has changed", async () => {
    websiteAnswers(page.replace("2,640,890", "2,701,355"));
    await refreshImpact();

    websiteAnswers("Service unavailable", 503);
    await expect(refreshImpact()).rejects.toThrow("answered 503");
    websiteAnswers("<html><body>A new design</body></html>");
    await expect(refreshImpact()).rejects.toThrow("no longer shows");

    expect((await getImpact()).kgRescued).toBe(2_701_355);
  });

  it("survive the demo's daily regeneration", async () => {
    websiteAnswers(page.replace("2,640,890", "2,701,355"));
    await refreshImpact();
    vi.unstubAllGlobals();
    await seedDemo();
    expect((await getImpact()).kgRescued).toBe(2_701_355);
  });

  it("fall back to the built-in ones if what is kept cannot be read", async () => {
    await db.meta.create({ data: { key: IMPACT_META_KEY, value: "{not json" } });
    expect((await getImpact()).kgRescued).toBe(IMPACT_FALLBACK.kgRescued);
  });
});
