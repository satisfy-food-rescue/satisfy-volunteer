// The lists of images kept as JSON on a site form and on a harvest's site
// induction. Reading and checking them needs no database, so the rules in
// site-induction.ts can use them anywhere; the pictures are in site-images.ts.
import { z } from "zod";
import { MAX_IMAGE_CAPTION, MAX_SITE_FORM_IMAGES, takesSiteImages, type SiteFormImage, type SiteInductionImage } from "@satisfy/core/site-form";

const id = z.string().min(1).max(40);
const caption = z.string().trim().max(MAX_IMAGE_CAPTION);
const size = { width: z.number().int().positive(), height: z.number().int().positive() };
const uniqueIds = (images: { id: string }[]) => new Set(images.map((i) => i.id)).size === images.length;

/** Images as a form sends them: which picture, under which question. */
export const formImagesSchema = z
  .array(z.object({ id, field: z.string().refine(takesSiteImages, "Unknown question."), caption }))
  .max(MAX_SITE_FORM_IMAGES)
  .refine(uniqueIds, "The same image twice.");

const formImage = z.object({ id, field: z.string().refine(takesSiteImages), caption, ...size });
const inductionImage = z.object({ id, label: z.string().max(120), caption, ...size });
export const inductionImagesSchema = z.array(inductionImage).max(MAX_SITE_FORM_IMAGES).refine(uniqueIds, "The same image twice.");

/** Stored JSON back into a list, dropping anything malformed. */
function readList<T>(schema: z.ZodType<T>, json: unknown): T[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((row) => {
    const parsed = schema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

export const readFormImages = (json: unknown): SiteFormImage[] => readList(formImage, json);
export const readInductionImages = (json: unknown): SiteInductionImage[] => readList(inductionImage, json);
