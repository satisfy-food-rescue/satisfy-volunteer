import { describe, expect, it } from "vitest";
import { availableGuides, fileSize, guideByFile, guideHref, HOW_TO_GUIDES } from "@/lib/guides";

describe("how-to guides", () => {
  it("serves only the guides in the list", () => {
    expect(guideByFile("satisfy-volunteer-guide.pdf")?.title).toBe("Volunteer guide");
    expect(guideByFile("README.md")).toBeNull();
    expect(guideByFile("../../.env")).toBeNull();
    expect(guideHref(HOW_TO_GUIDES[0])).toBe("/admin/guides/satisfy-volunteer-guide.pdf");
  });

  it("finds every guide's PDF in docs/guides", async () => {
    const found = await availableGuides();
    expect(found.map((g) => g.file)).toEqual(HOW_TO_GUIDES.map((g) => g.file));
    for (const g of found) expect(g.bytes).toBeGreaterThan(100_000);
  });

  it("gives file sizes in plain units", () => {
    expect(fileSize(13 * 1024 * 1024 + 300_000)).toBe("13 MB");
    expect(fileSize(850 * 1024)).toBe("850 KB");
    expect(fileSize(10)).toBe("1 KB");
  });
});
