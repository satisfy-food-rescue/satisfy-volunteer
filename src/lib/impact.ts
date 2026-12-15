import "server-only";
import { z } from "zod";
import { db } from "./db";
import { IMPACT_FALLBACK, ORG, yearsRunning, type ImpactFigures } from "./brand";
import { todayISO } from "./dates";

// Satisfy's impact figures ("Together, over 10 years") come from the home
// page of its website, which Satisfy keeps up to date. The hourly tick reads
// the page and keeps the last figures it could read in Meta, so pages never
// wait on the website and a website outage or redesign leaves the last good
// figures showing (and a [tick] error in the logs) rather than wrong ones.

/** The Meta row holding the last figures read. Kept when the demo data is
 *  regenerated. */
export const IMPACT_META_KEY = "impact";
export const IMPACT_SOURCE = ORG.website;

export type Impact = ImpactFigures & { yearsRunning: number };

const stored = z.object({
  kgRescued: z.number().positive(),
  meals: z.number().positive(),
  co2Tonnes: z.number().positive(),
  co2Period: z.string().min(1),
});

/** The figures to show: the last ones read from the website, else the ones
 *  built in. */
export async function getImpact(today = todayISO()): Promise<Impact> {
  const row = await db.meta.findUnique({ where: { key: IMPACT_META_KEY } });
  const figures = (row && readStored(row.value)) || IMPACT_FALLBACK;
  return { ...figures, yearsRunning: yearsRunning(today) };
}

function readStored(value: string): ImpactFigures | null {
  try {
    const parsed = stored.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Elements whose content is not text on the page. */
const NOT_TEXT = new Set(["script", "style", "svg"]);

/** The visible text of a page: the text between its tags, one line per run,
 *  skipping scripts, styles and icons. The text is only searched for
 *  figures, never shown as HTML. */
function visibleText(html: string): string {
  const lower = html.toLowerCase();
  const runs: string[] = [];
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf("<", at);
    if (open === -1) {
      runs.push(html.slice(at));
      break;
    }
    runs.push(html.slice(at, open));
    const close = html.indexOf(">", open);
    if (close === -1) break;
    at = close + 1;
    const name = /^<([a-z][a-z0-9]*)/.exec(lower.slice(open, close))?.[1];
    if (name && NOT_TEXT.has(name) && html[close - 1] !== "/") {
      const end = lower.indexOf(`</${name}`, at);
      const endClose = end === -1 ? -1 : html.indexOf(">", end);
      at = endClose === -1 ? html.length : endClose + 1;
    }
  }
  return runs
    .map((run) => run.replace(/&nbsp;|&#160;|\u00a0/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

const number = (s: string) => Number(s.replace(/,/g, ""));

// Each figure is found by the words beside it on the page:
//   Kilograms of food rescued to date / 2,640,890
//   Meals Distributed / 6,793,794
//   in 2025/26 Financial year / 1,128 Tonnes / Reduction of CO₂ ...
const PATTERNS = {
  kgRescued: /kilograms of food rescued[^\n]*\n([\d,]{4,})(?:\s*kg)?\n/i,
  meals: /meals distributed\n([\d,]{4,})\n/i,
  co2: /in (\d{4}\/\d{2,4}) financial year\n([\d,]+(?:\.\d+)?) tonnes\nreduction of co/i,
};

/** Reads the impact figures from the website's home page. Throws, naming
 *  what it could not find, when the page no longer has them where expected. */
export function parseImpact(html: string): ImpactFigures {
  const text = visibleText(html);
  const kg = PATTERNS.kgRescued.exec(text);
  const meals = PATTERNS.meals.exec(text);
  const co2 = PATTERNS.co2.exec(text);
  const missing = [!kg && "kilograms rescued", !meals && "meals distributed", !co2 && "CO₂e reduction"].filter(Boolean);
  if (!kg || !meals || !co2) throw new Error(`The website's home page no longer shows the ${missing.join(", ")} where expected`);
  const figures = { kgRescued: number(kg[1]), meals: number(meals[1]), co2Tonnes: number(co2[2]), co2Period: co2[1] };
  if (!stored.safeParse(figures).success) throw new Error(`The website's impact figures did not read as numbers: ${JSON.stringify(figures)}`);
  return figures;
}

/** Reads the figures from the website and keeps them. Run by the hourly tick
 *  and on start. Throws when the website cannot be read, leaving the last
 *  figures in place. */
export async function refreshImpact(): Promise<ImpactFigures> {
  const res = await fetch(IMPACT_SOURCE, {
    headers: { accept: "text/html", "user-agent": "SatisfyVolunteers/1.0 (impact figures)" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${IMPACT_SOURCE} answered ${res.status}`);
  const figures = parseImpact(await res.text());
  const value = JSON.stringify(figures);
  await db.meta.upsert({ where: { key: IMPACT_META_KEY }, update: { value }, create: { key: IMPACT_META_KEY, value } });
  return figures;
}
