import { describe, expect, it } from "vitest";
import { CONTACTS_CHECK_KEY, emptyContact, isSiteFormKey, SITE_FORM_FIELDS, siteFormProgress, siteInductionFromForm } from "@satisfy/core/site-form";

describe("site form", () => {
  it("knows its own field keys", () => {
    expect(isSiteFormKey("parking")).toBe(true);
    expect(isSiteFormKey(CONTACTS_CHECK_KEY)).toBe(true);
    expect(isSiteFormKey("__proto__")).toBe(false);
    expect(new Set(SITE_FORM_FIELDS.map((f) => f.key)).size).toBe(SITE_FORM_FIELDS.length);
  });

  it("counts Completed and N/A as done, and Pending as not", () => {
    const total = SITE_FORM_FIELDS.length + 1;
    expect(siteFormProgress({})).toEqual({ done: 0, total });
    expect(siteFormProgress({ parking: { value: "By the gate", check: "COMPLETED" }, siteTraining: { value: "", check: "NA" }, water: { value: "Tap", check: "PENDING" }, [CONTACTS_CHECK_KEY]: { value: "", check: "COMPLETED" } })).toEqual({ done: 3, total });
  });

  it("turns the form into a site induction volunteers can read", () => {
    const text = siteInductionFromForm({
      answers: {
        parking: { value: "On the grass by the gate.", check: "COMPLETED" },
        knownHazards: { value: "A drainage ditch at the far end.", check: "COMPLETED" },
        ppe: { value: "Gloves and a hat.", check: "PENDING" },
        siteTraining: { value: "Not needed", check: "NA" },
        binLocations: { value: "End of row one", check: "COMPLETED" },
        water: { value: "   ", check: "COMPLETED" },
      },
      contacts: [{ ...emptyContact(), name: "Rob", role: "Owner", location: "the shed", description: "Red cap" }, emptyContact()],
    });
    const paragraphs = text.split("\n\n");
    expect(paragraphs[0]).toBe("Who to look for on site\nRob (Owner) at the shed - Red cap");
    expect(text).toContain("Getting there\n");
    expect(text).toContain("On the grass by the gate.");
    expect(text).toContain("A drainage ditch at the far end.");
    // Written but not yet checked still helps volunteers.
    expect(text).toContain("Gloves and a hat.");
    // N/A, blank and coordinator-only answers are left out.
    expect(text).not.toContain("Not needed");
    expect(text).not.toContain("End of row one");
    expect(text).not.toContain("Facilities");
  });

  it("is empty when nothing is written", () => {
    expect(siteInductionFromForm({ answers: {}, contacts: [emptyContact()] })).toBe("");
  });
});
