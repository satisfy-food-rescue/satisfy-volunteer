// Makes a photo small enough to send from a phone in a paddock. The server
// resizes and checks it again (src/lib/site-images.ts).
const MAX_EDGE = 2000;
const SMALL_ENOUGH = 1_000_000;
const SENT_AS_IS = new Set(["image/jpeg", "image/png", "image/webp"]);

/** The image as the server takes it, or null when this browser cannot read
 *  the file (an iPhone's HEIC in Chrome, say, or not an image at all). */
export async function shrinkImage(file: File): Promise<Blob | null> {
  if (SENT_AS_IS.has(file.type) && file.size <= SMALL_ENOUGH) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // JPEG has no transparency: a see-through snip goes on white, not black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
}
