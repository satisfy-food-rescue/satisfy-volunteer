import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { saveShift } from "@/lib/admin-actions";
import { addDays, isoToDate, todayISO } from "@/lib/dates";
import { inductionSources } from "@/lib/harvest-admin";
import { shiftById } from "@/lib/roster";
import { copiedSiteForm, saveSiteForm, siteFormFor } from "@/lib/site-forms";
import { readInductionImages } from "@/lib/site-image-lists";
import { pruneSiteImages, siteImageResponse, storeSiteImage } from "@/lib/site-images";
import { SITE_INDUCTION_REQUIRED, siteInductionStatus } from "@/lib/site-induction";
import { bookShift } from "@/lib/volunteer-actions";
import { makeVolunteer, resetDb } from "./helpers";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let admin: Volunteer;

async function harvest(over: { status?: "DRAFT" | "SCHEDULED" } = {}) {
  const t = await db.shiftTemplate.create({ data: { kind: "HARVEST", name: "Harvest", startTime: "09:00", endTime: "12:00", capacity: 8, needed: 2, weekdays: [] } });
  return db.shift.create({ data: { templateId: t.id, date: isoToDate(addDays(todayISO(), 5)), startTime: "09:00", endTime: "12:00", capacity: 8, needed: 2, title: "Apple picking", location: "Loburn orchard", publishedAt: new Date(), status: over.status ?? "SCHEDULED" } });
}

const picture = (width = 40, height = 30) => sharp({ create: { width, height, channels: 3, background: "#106379" } });
async function upload(): Promise<string> {
  const r = await storeSiteImage(admin, new Blob([new Uint8Array(await picture().png().toBuffer())]));
  if (!r.ok) throw new Error(r.error);
  return r.image.id;
}

const values = (images: unknown, over: Record<string, unknown> = {}) => ({ status: "DRAFT", siteName: "Loburn orchard", visitedOn: todayISO(), completedBy: "Phillipa", reviewedBy: "", answers: {}, contacts: [], glossary: [], images, ...over });
const shiftRow = (id: string) => db.shift.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  await resetDb();
  vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
  admin = await makeVolunteer({ firstName: "Phillipa", role: "ADMIN" });
});
afterEach(() => vi.restoreAllMocks());

describe("uploading an image", () => {
  it("stores a JPEG the right way up, no larger than needed, without its metadata", async () => {
    // Orientation 6: a phone held upright, stored on its side.
    const photo = await picture(3000, 2400).jpeg().withExif({ IFD0: { Copyright: "secret place" } }).withMetadata({ orientation: 6 }).toBuffer();
    const r = await storeSiteImage(admin, new Blob([new Uint8Array(photo)]));
    expect(r).toMatchObject({ ok: true, image: { width: 1600, height: 2000 } });
    const stored = await db.siteImage.findFirstOrThrow();
    const meta = await sharp(stored.data).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: 1600, height: 2000 });
    expect(meta.exif).toBeUndefined();
  });

  it("refuses anything that is not a photo or snip", async () => {
    expect(await storeSiteImage(admin, null)).toMatchObject({ ok: false });
    expect(await storeSiteImage(admin, new Blob(["not an image"]))).toMatchObject({ ok: false });
    expect(await storeSiteImage(admin, new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"></svg>']))).toMatchObject({ ok: false });
    expect(await db.siteImage.count()).toBe(0);
  });
});

describe("a site form's images", () => {
  it("are kept with the form, by apps that do not know about them too, and copied to the next one", async () => {
    const shift = await harvest();
    const id = await upload();
    expect(await saveSiteForm(admin, shift.id, values([{ id, field: "layout", caption: "Paddocks" }]))).toMatchObject({ ok: true });
    const kept = [{ id, field: "layout", caption: "Paddocks", width: 40, height: 30 }];
    expect((await siteFormFor(shift.id, admin))?.images).toEqual(kept);
    expect(await saveSiteForm(admin, shift.id, values(undefined))).toMatchObject({ ok: true });
    expect((await siteFormFor(shift.id, admin))?.images).toEqual(kept);
    expect((await copiedSiteForm(shift.id, admin))?.images).toEqual(kept);
    expect(await saveSiteForm(admin, shift.id, values([]))).toMatchObject({ ok: true });
    expect((await siteFormFor(shift.id, admin))?.images).toEqual([]);
  });

  it("must be stored, under a question that takes them", async () => {
    const shift = await harvest();
    const id = await upload();
    expect(await saveSiteForm(admin, shift.id, values([{ id: "gone", field: "layout", caption: "" }]))).toMatchObject({ ok: false, error: expect.stringContaining("no longer stored") });
    expect(await saveSiteForm(admin, shift.id, values([{ id, field: "contacts", caption: "" }]))).toMatchObject({ ok: false });
  });

  it("become part of the site induction, which is read again when they change", async () => {
    const shift = await harvest();
    const emma = await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] });
    const [map, gate] = [await upload(), await upload()];
    const one = [{ id: map, field: "layout", caption: "Map" }];
    expect(await saveSiteForm(admin, shift.id, values(one, { useForInduction: true }))).toMatchObject({ ok: true, message: "Site form saved and used for the site induction." });

    // Images alone are an induction to accept.
    expect(await bookShift(emma, shift.id)).toEqual({ ok: false, error: SITE_INDUCTION_REQUIRED });
    expect(await bookShift(emma, shift.id, { acceptSiteInduction: true })).toMatchObject({ ok: true });
    expect(await saveSiteForm(admin, shift.id, values(one, { useForInduction: true }))).toMatchObject({ message: expect.stringContaining("already matches") });

    expect(await saveSiteForm(admin, shift.id, values([...one, { id: gate, field: "entryExit", caption: "" }], { useForInduction: true }))).toMatchObject({ message: expect.stringContaining("1 person signed up has been asked to read it again") });
    const view = (await shiftById(shift.id))!;
    expect(readInductionImages(view.shift.siteInductionImages).map((i) => i.id)).toEqual([gate, map]);
    expect(siteInductionStatus(view.shift, emma.id)).toMatchObject({ current: false });
  });

  it("stay when the harvest is edited in the app, and carry over to another harvest", async () => {
    const shift = await harvest();
    const id = await upload();
    await saveSiteForm(admin, shift.id, values([{ id, field: "layout", caption: "" }], { useForInduction: true }));
    const edit = { templateId: shift.templateId, date: addDays(todayISO(), 5), startTime: "09:00", endTime: "12:00", title: "Apple picking", location: "Loburn orchard", notes: "Bring a hat", siteInduction: "", siteInductionUrl: "", capacity: 8, needed: 2, publish: true, callout: false };
    const stamp = (await shiftRow(shift.id)).siteInductionUpdatedAt;
    expect(await saveShift(admin, { ...edit, id: shift.id })).toMatchObject({ ok: true });
    const after = await shiftRow(shift.id);
    expect(readInductionImages(after.siteInductionImages)).toHaveLength(1);
    expect(after.siteInductionUpdatedAt).toEqual(stamp);

    const [source] = await inductionSources();
    const copy = await saveShift(admin, { ...edit, siteInductionImages: source.siteInductionImages });
    expect(readInductionImages((await shiftRow(copy.id!)).siteInductionImages).map((i) => i.id)).toEqual([id]);
    expect(await saveShift(admin, { ...edit, id: shift.id, siteInductionImages: [] })).toMatchObject({ ok: true });
    expect((await shiftRow(shift.id)).siteInductionUpdatedAt).toBeNull();
  });

  it("are for coordinators until a published harvest's induction shows them", async () => {
    const shift = await harvest({ status: "DRAFT" });
    const emma = await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] });
    const [map, bins] = [await upload(), await upload()];
    await saveSiteForm(admin, shift.id, values([{ id: map, field: "layout", caption: "" }, { id: bins, field: "binLocations", caption: "" }], { useForInduction: true }));
    expect((await siteImageResponse(admin, bins))?.headers.get("content-type")).toBe("image/jpeg");
    expect(await siteImageResponse(emma, map)).toBeNull();
    await db.shift.update({ where: { id: shift.id }, data: { status: "SCHEDULED" } });
    expect(await siteImageResponse(emma, map)).not.toBeNull();
    expect(await siteImageResponse(emma, bins)).toBeNull();
    expect(await siteImageResponse(admin, "gone")).toBeNull();
  });

  it("are dropped a week after nothing shows them", async () => {
    const shift = await harvest();
    const [onForm, onInduction, unused] = [await upload(), await upload(), await upload()];
    await saveSiteForm(admin, shift.id, values([{ id: onInduction, field: "layout", caption: "" }], { useForInduction: true }));
    await saveSiteForm(admin, shift.id, values([{ id: onForm, field: "layout", caption: "" }]));
    expect(await pruneSiteImages()).toBe(0);
    expect(await pruneSiteImages(new Date(Date.now() + 8 * 86_400_000))).toBe(1);
    expect((await db.siteImage.findMany({ select: { id: true } })).map((i) => i.id).sort()).toEqual([onForm, onInduction].sort());
    expect(await db.siteImage.findUnique({ where: { id: unused } })).toBeNull();
  });
});
