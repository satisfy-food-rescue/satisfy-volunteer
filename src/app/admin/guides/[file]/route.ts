import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireAdmin } from "@/lib/session";
import { GUIDES_DIR, guideByFile } from "@/lib/guides";

// A how-to guide as a PDF download, from the How-to guides card on Resources.
// Only the guides in the list are served, never any other file.
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  await requireAdmin();
  const guide = guideByFile((await params).file);
  if (!guide) return new Response("Not found", { status: 404 });
  const pdf = await readFile(path.join(GUIDES_DIR, guide.file)).catch(() => null);
  if (!pdf) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${guide.file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
