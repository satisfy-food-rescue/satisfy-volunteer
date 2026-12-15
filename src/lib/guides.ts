import "server-only";
import { stat } from "node:fs/promises";
import path from "node:path";

// The how-to guides that docs/guides/build.ts makes. Coordinators download
// them from Resources, to print or to upload to Google Drive and add as a
// resource. The PDFs sit in docs/guides/pdf on their own, so the server bundle
// carries them without the scripts and screenshots they are made from.

export type HowToGuide = { file: string; title: string; description: string };

export const HOW_TO_GUIDES: readonly HowToGuide[] = [
  { file: "satisfy-volunteer-guide.pdf", title: "Volunteer guide", description: "Step by step with pictures, one task to a page, from signing up to harvests. For volunteers to read or print." },
  { file: "satisfy-volunteer-training-slides.pdf", title: "Training slides", description: "The volunteer guide as slides, to show at in-person training." },
  { file: "satisfy-coordinator-guide.pdf", title: "Coordinator guide", description: "The admin and the phone app, for coordinators and warehouse supervisors." },
];

export const GUIDES_DIR = path.join(process.cwd(), "docs/guides/pdf");

export function guideByFile(file: string): HowToGuide | null {
  return HOW_TO_GUIDES.find((g) => g.file === file) ?? null;
}

export function guideHref(guide: HowToGuide): string {
  return `/admin/guides/${guide.file}`;
}

/** The guides whose PDF is there, with its size in bytes. */
export async function availableGuides(): Promise<(HowToGuide & { bytes: number })[]> {
  const found = await Promise.all(
    HOW_TO_GUIDES.map(async (g) => {
      const info = await stat(path.join(GUIDES_DIR, g.file)).catch(() => null);
      return info?.isFile() ? { ...g, bytes: info.size } : null;
    }),
  );
  return found.filter((g) => g !== null);
}

/** "13 MB", "850 KB". */
export function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
