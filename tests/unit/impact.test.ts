import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseImpact } from "@/lib/impact";
import { yearsRunning } from "@/lib/brand";

const page = readFileSync(new URL("../fixtures/satisfy-home.html", import.meta.url), "utf8");

describe("parseImpact", () => {
  it("reads the figures from the website's home page", () => {
    expect(parseImpact(page)).toEqual({ kgRescued: 2_640_890, meals: 6_793_794, co2Tonnes: 1_128, co2Period: "2025/26" });
  });

  it("follows the figures when Satisfy updates them", () => {
    const updated = page.replace("2,640,890", "2,701,355").replace("6,793,794", "6,950,120").replace("1,128 Tonnes", "1,240 Tonnes").replaceAll("2025/26", "2026/27");
    expect(parseImpact(updated)).toEqual({ kgRescued: 2_701_355, meals: 6_950_120, co2Tonnes: 1_240, co2Period: "2026/27" });
  });

  it("does not take the water figure or a year for a figure", () => {
    // The litres saved sit beside the CO₂e, with their own "in 2025/26".
    expect(parseImpact(page).co2Tonnes).toBe(1_128);
  });

  it("ignores figures in scripts, styles and icons", () => {
    const decoy = "<p>Meals Distributed</p><h4>1,111,111</h4>";
    const hidden = `<script type="application/json">${decoy}</script><STYLE>${decoy}</STYLE><svg viewBox="0 0 1 1"><text>${decoy}</text></svg><svg/>`;
    expect(parseImpact(hidden + page).meals).toBe(6_793_794);
  });

  it("names what it could not find when the page changes", () => {
    expect(() => parseImpact(page.replace("Meals Distributed", "Meals"))).toThrow("no longer shows the meals distributed where expected");
    expect(() => parseImpact("<html><body>Kia ora</body></html>")).toThrow("kilograms rescued, meals distributed, CO₂e reduction");
  });

  it("refuses a figure that is not a number", () => {
    expect(() => parseImpact(page.replace("2,640,890", ",,,,"))).toThrow("did not read as numbers");
  });
});

describe("yearsRunning", () => {
  it("counts whole years from April 2016", () => {
    expect(yearsRunning("2026-03-31")).toBe(9);
    expect(yearsRunning("2026-04-01")).toBe(10);
    expect(yearsRunning("2026-12-15")).toBe(10);
    expect(yearsRunning("2027-04-01")).toBe(11);
  });
});
