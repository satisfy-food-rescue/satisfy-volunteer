import type { UploadedSiteImage } from "@satisfy/core/api";
import { adminHandler, failure, json } from "@/lib/mobile-auth";
import { MAX_UPLOAD_BYTES, storeSiteImage } from "@/lib/site-images";

export const dynamic = "force-dynamic";

/** Room for the multipart wrapping around the image itself. */
const MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;

export const POST = adminHandler(async (admin, request) => {
  // Turned away before it is read into memory.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return failure(413, "That image is too large. Choose one under 15 MB.");
  const form = await request.formData().catch(() => null);
  const r = await storeSiteImage(admin, form?.get("image"));
  return r.ok ? json<UploadedSiteImage>(r.image, 201) : failure(422, r.error);
});
