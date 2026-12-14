import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { reorderResources, saveDocument } from "@/lib/document-admin";
import { resourcesFor } from "@/lib/documents";
import { resetDb } from "./helpers";

beforeEach(resetDb);

const add = async (title: string, kind: "POLICY" | "GUIDE" = "POLICY") => {
  await saveDocument({ id: null, kind, title, summary: "One line.", url: "", body: "Words.", roles: [], notify: false });
  return db.document.findFirstOrThrow({ where: { title } });
};
const policies = async () => (await resourcesFor({ roles: ["WAREHOUSE"] })).filter((r) => r.document.kind === "POLICY").map((r) => r.document.title);

describe("the order of resources", () => {
  it("is the coordinator's, for volunteers too, and new ones go last", async () => {
    const [ten, two, one] = [await add("10. Vehicles"), await add("2. Privacy"), await add("1. Conduct")];
    expect(await reorderResources({ kind: "POLICY", ids: [one.id, two.id, ten.id] })).toMatchObject({ ok: true });
    expect(await policies()).toEqual(["1. Conduct", "2. Privacy", "10. Vehicles"]);
    // Editing one leaves it where it is.
    await saveDocument({ id: one.id, kind: "POLICY", title: "1. Code of conduct", summary: "One line.", url: "", body: "Words.", roles: [], notify: false });
    await add("11. Keys");
    expect(await policies()).toEqual(["1. Code of conduct", "2. Privacy", "10. Vehicles", "11. Keys"]);
  });

  it("refuses a list that is out of date", async () => {
    const [a, b] = [await add("A policy"), await add("B policy")];
    const guide = await add("A guide", "GUIDE");
    for (const ids of [[a.id], [a.id, a.id], [a.id, guide.id], [a.id, b.id, guide.id]]) {
      expect(await reorderResources({ kind: "POLICY", ids })).toMatchObject({ ok: false, error: expect.stringContaining("This list has changed") });
    }
    await db.document.update({ where: { id: b.id }, data: { archived: true } });
    expect(await reorderResources({ kind: "POLICY", ids: [b.id, a.id] })).toMatchObject({ ok: false });
  });

  it("puts one moved to another heading at the end there", async () => {
    const guide = await add("A guide", "GUIDE");
    await add("A policy");
    await add("B policy");
    await saveDocument({ id: guide.id, kind: "POLICY", title: "A guide", summary: "One line.", url: "", body: "Words.", roles: [], notify: false });
    expect(await policies()).toEqual(["A policy", "B policy", "A guide"]);
  });
});
