import { describe, expect, it } from "vitest";
import { fortnightStarts, nextOccurrences, slotLabel, slotOccurs, slotShortLabel, type SlotPattern } from "@satisfy/core/slots";

const weekly: SlotPattern = { weekday: 2, frequency: "WEEKLY", startsOn: null, weekOfMonth: null };
// 2026-12-08 is a Tuesday.
const fortnightly: SlotPattern = { weekday: 2, frequency: "FORTNIGHTLY", startsOn: "2026-12-08", weekOfMonth: null };
const firstTuesday: SlotPattern = { weekday: 2, frequency: "MONTHLY", startsOn: null, weekOfMonth: 1 };
const lastFriday: SlotPattern = { weekday: 5, frequency: "MONTHLY", startsOn: null, weekOfMonth: 5 };

describe("slotOccurs", () => {
  it("falls on every matching weekday when weekly", () => {
    expect(slotOccurs(weekly, "2026-12-08")).toBe(true);
    expect(slotOccurs(weekly, "2026-12-15")).toBe(true);
    expect(slotOccurs(weekly, "2026-12-09")).toBe(false);
  });

  it("falls every 14 days from its start, before it as well as after", () => {
    expect(slotOccurs(fortnightly, "2026-12-08")).toBe(true);
    expect(slotOccurs(fortnightly, "2026-12-15")).toBe(false);
    expect(slotOccurs(fortnightly, "2026-12-22")).toBe(true);
    expect(slotOccurs(fortnightly, "2026-11-24")).toBe(true);
    expect(slotOccurs(fortnightly, "2026-12-01")).toBe(false);
    // Across the end of the year and daylight saving makes no difference.
    expect(slotOccurs(fortnightly, "2027-01-05")).toBe(true);
    expect(slotOccurs(fortnightly, "2027-04-13")).toBe(true);
  });

  it("falls on one week of the month when monthly", () => {
    expect(slotOccurs(firstTuesday, "2026-12-01")).toBe(true);
    expect(slotOccurs(firstTuesday, "2026-12-08")).toBe(false);
    expect(slotOccurs(firstTuesday, "2027-01-05")).toBe(true);
    // The last Friday, whether the month has four Fridays or five.
    expect(slotOccurs(lastFriday, "2026-12-25")).toBe(true);
    expect(slotOccurs(lastFriday, "2026-12-18")).toBe(false);
    expect(slotOccurs(lastFriday, "2027-01-29")).toBe(true);
    expect(slotOccurs(lastFriday, "2027-02-26")).toBe(true);
  });
});

describe("slot labels", () => {
  it("say how often", () => {
    expect(slotLabel(weekly)).toBe("Tuesdays");
    expect(slotLabel(fortnightly)).toBe("Every second Tuesday");
    expect(slotLabel(firstTuesday)).toBe("First Tuesday of the month");
    expect(slotLabel(lastFriday)).toBe("Last Friday of the month");
    expect(slotShortLabel(weekly)).toBe("Tue");
    expect(slotShortLabel(fortnightly)).toBe("Every 2nd Tue");
    expect(slotShortLabel(firstTuesday)).toBe("1st Tue");
    expect(slotShortLabel(lastFriday)).toBe("Last Fri");
  });
});

describe("nextOccurrences", () => {
  it("lists the next days the slot falls on, today included", () => {
    expect(nextOccurrences(fortnightly, "2026-12-08", 3)).toEqual(["2026-12-08", "2026-12-22", "2027-01-05"]);
    expect(nextOccurrences(firstTuesday, "2026-12-02", 2)).toEqual(["2027-01-05", "2027-02-02"]);
  });
});

describe("fortnightStarts", () => {
  it("offers this week's day, or next week's once it has passed, and the week after", () => {
    expect(fortnightStarts(2, "2026-12-08")).toEqual(["2026-12-08", "2026-12-15"]);
    expect(fortnightStarts(1, "2026-12-08")).toEqual(["2026-12-14", "2026-12-21"]);
    expect(fortnightStarts(5, "2026-12-08")).toEqual(["2026-12-11", "2026-12-18"]);
  });
});
