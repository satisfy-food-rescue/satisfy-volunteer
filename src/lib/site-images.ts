// Photos and maps for a harvest's site form: resized, stored in the database
// (so they are in its backups and need no storage service) and served to the
// people who may see them. Which form or induction shows an image is in
// site-image-lists.ts.
import "server-only";
import sharp, { type OutputInfo } from "sharp";
import type { UploadedSiteImage } from "@satisfy/core/api";
import type { Volunteer } from "@/generated/prisma/client";
import { db } from "./db";

/** Big enough to read a map snip printed across a page. */
const MAX_EDGE = 2000;
/** A phone photo straight from the camera fits. */
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_PIXELS = 60_000_000;
const FORMATS = new Set(["jpeg", "png", "webp"]);

export type StoredSiteImage = { ok: true; image: UploadedSiteImage } | { ok: false; error: string };

/** Stores an upload as a JPEG no larger than it needs to be. Re-encoding
 *  turns phone photos the right way up and drops what they carry, such as
 *  where they were taken. */
export async function storeSiteImage(admin: Pick<Volunteer, "id">, file: unknown): Promise<StoredSiteImage> {
  if (!(file instanceof Blob) || file.size === 0) return { ok: false, error: "Choose an image to add." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "That image is too large. Choose one under 15 MB." };
  let out: { data: Buffer; info: OutputInfo };
  try {
    const image = sharp(await file.arrayBuffer(), { limitInputPixels: MAX_PIXELS });
    const { format } = await image.metadata();
    if (!format || !FORMATS.has(format)) return { ok: false, error: "That file can't be used. Choose a JPEG, PNG or WebP image." };
    out = await image
      .rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      // Full colour detail, so thin coloured lines on a map stay sharp.
      .jpeg({ quality: 82, chromaSubsampling: "4:4:4", mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
  } catch {
    return { ok: false, error: "That file can't be read as an image. Choose a JPEG, PNG or WebP image." };
  }
  const image = await db.siteImage.create({
    data: { data: new Uint8Array(out.data), width: out.info.width, height: out.info.height, uploadedById: admin.id },
    select: { id: true, width: true, height: true },
  });
  return { ok: true, image };
}

/** Coordinators see every image; anyone else the ones in a published
 *  harvest's site induction. */
async function canSee(me: Pick<Volunteer, "role">, id: string): Promise<boolean> {
  if (me.role === "ADMIN") return true;
  return (await db.shift.count({ where: { status: { not: "DRAFT" }, siteInductionImages: { array_contains: [{ id }] } } })) > 0;
}

/** The image as a response, or null when it is not there for them. It never
 *  changes, so the browser or app keeps it. */
export async function siteImageResponse(me: Pick<Volunteer, "role">, id: string): Promise<Response | null> {
  if (!(await canSee(me, id))) return null;
  const image = await db.siteImage.findUnique({ where: { id }, select: { data: true } });
  if (!image) return null;
  return new Response(image.data, {
    headers: { "Content-Type": "image/jpeg", "Content-Length": String(image.data.byteLength), "Cache-Control": "private, max-age=31536000, immutable" },
  });
}

const KEEP_UNUSED_MS = 7 * 86_400_000;

/** Drops images no form or induction refers to: removed from one, or added
 *  to a form that was never saved. A week's grace covers a form left open. */
export async function pruneSiteImages(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - KEEP_UNUSED_MS);
  return db.$executeRaw`
    DELETE FROM "SiteImage" i
    WHERE i."createdAt" < ${before}
      AND NOT EXISTS (SELECT 1 FROM "SiteForm" f WHERE f."images" @> jsonb_build_array(jsonb_build_object('id', i."id")))
      AND NOT EXISTS (SELECT 1 FROM "Shift" s WHERE s."siteInductionImages" @> jsonb_build_array(jsonb_build_object('id', i."id")))`;
}
