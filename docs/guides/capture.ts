// Takes the screenshots for the how-to guides (see docs/guides/README.md).
//
// Signs in as the made-up demo people against a local server, sets each screen
// up the way its guide page describes, draws the numbered markers the steps
// refer to, and saves docs/guides/screenshots/<id>.jpg. It reseeds the guide
// database first, so every run starts from the same demo data, and it refuses
// to run against anything but a local database.
//
//   pnpm exec tsx docs/guides/capture.ts            every screenshot
//   pnpm exec tsx docs/guides/capture.ts v-shift c-   only ids starting "v-shift" or "c-"
import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { Client } from "pg";
import { shots, type Persona, type Shot } from "./shots";

const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(__dirname, "screenshots");
export const BASE_URL = process.env.GUIDE_URL ?? "http://localhost:3150";
const DATABASE_URL = process.env.GUIDE_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5435/satisfy_guide";
const PASSWORD = "kai-rescue-demo"; // the demo seed's persona password (src/lib/personas.ts)

export const EMAILS: Record<Persona, string> = {
  phillipa: "phillipa@satisfyfoodrescue.org.nz",
  margaret: "margaret.fairweather@example.nz",
  tony: "tony.ratana@example.nz",
  jess: "jess.moorhouse@example.nz",
  emma: "emma.whitcombe@example.nz",
  dave: "dave.hollis@example.nz",
  kim: "kim.brosnan@example.nz",
  ravi: "ravi.naidoo@example.nz",
};

const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
  /** For a coordinator form that does not fit a laptop screen. */
  tall: { viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2 },
} as const;

export type Size = keyof typeof SIZES;

function assertLocal(url: string, what: string) {
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) throw new Error(`${what} must be local, not ${host}: the guides only use made-up demo people.`);
}

export async function sql<T extends Record<string, unknown> = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return (await client.query<T>(text, params)).rows;
  } finally {
    await client.end();
  }
}

/** A fresh demo, with the demo-only wording taken out of what the screens
 *  show, and passwords for the extra people the guides sign in as. */
async function prepareDatabase() {
  console.log("Reseeding the guide database...");
  execSync("pnpm db:seed", { cwd: ROOT, stdio: "inherit", env: { ...process.env, DATABASE_URL, NODE_ENV: "development" } });
  const demoLine = String.raw`Sample (wording|policy) for the demo\.( [^\n]*)?(\n\n)?`;
  await sql(`UPDATE "Document" SET body = NULLIF(regexp_replace(body, $1, '', 'g'), ''), summary = regexp_replace(summary, $1, '', 'g')`, [demoLine]);
  await sql(`UPDATE "Shift" SET "siteInduction" = regexp_replace("siteInduction", $1, '', 'g') WHERE "siteInduction" IS NOT NULL`, [demoLine]);
  await sql(`UPDATE "TrainingModule" SET content = regexp_replace(content, $1, '', 'g') WHERE content IS NOT NULL`, [demoLine]);
  // The demo never sends email; the outbox shows what production shows.
  await sql(`UPDATE "Email" SET status = 'SENT', "sentAt" = COALESCE("sentAt", "createdAt") WHERE status = 'CAPTURED'`);
  await sql(`UPDATE "Volunteer" SET "passwordHash" = (SELECT "passwordHash" FROM "Volunteer" WHERE email = $1) WHERE email = ANY($2)`, [EMAILS.margaret, Object.values(EMAILS)]);
}

/** A single-use link of the kind the invite email carries. Its token is
 *  only ever emailed, so the guide makes one the way the server does. */
export async function signInLink(email: string, purpose: "INVITE" | "PASSWORD_RESET" = "INVITE") {
  const raw = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(raw).digest("hex");
  const [v] = await sql<{ id: string }>(`SELECT id FROM "Volunteer" WHERE email = $1`, [email]);
  await sql(`INSERT INTO "AuthToken" (id, "tokenHash", "volunteerId", purpose, "expiresAt") VALUES ($1, $2, $3, $4, now() + interval '1 hour')`, [`guide_${raw.slice(0, 12)}`, hash, v.id, purpose]);
  return `/reset-password?token=${raw}`;
}

// ---------------------------------------------------------------------------
// Markers: an orange ring round each thing a step mentions, with its number.

/** `badge` places the number: beside a short thing (a button, a field) it
 *  sits on the middle of the left edge, so it hides no label; on a tall one
 *  (a card) at the top-left corner, outside the ring where there is room.
 *  `top` centres it on the top edge, for buttons that sit side by side. */
export type Mark = { at: Locator; n?: number | string; pad?: number; badge?: "left" | "right" | "corner" | "top" };

async function drawMarks(page: Page, marks: Mark[]) {
  const boxes = [];
  for (const m of marks) {
    const box = await m.at.first().boundingBox();
    if (!box) throw new Error(`Marker ${m.n ?? ""} has nothing to point at: ${m.at}`);
    boxes.push({ ...box, n: m.n == null ? "" : String(m.n), pad: m.pad ?? 6, badge: m.badge ?? (box.height <= 72 ? "left" : "corner") });
  }
  await page.evaluate((list) => {
    document.querySelectorAll("[data-guide-mark]").forEach((e) => e.remove());
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    for (const b of list) {
      const ring = document.createElement("div");
      ring.dataset.guideMark = "";
      const left = Math.max(3, b.x - b.pad);
      const top = Math.max(3, b.y - b.pad);
      const right = Math.min(vw - 3, b.x + b.width + b.pad);
      Object.assign(ring.style, {
        position: "fixed", zIndex: "2147483646", pointerEvents: "none",
        left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${b.height + b.pad * 2 - (top - (b.y - b.pad))}px`,
        border: "3.5px solid #E08C3C", borderRadius: "14px", boxShadow: "0 0 0 2px rgba(255,255,255,0.95), 0 2px 10px rgba(16,48,58,0.25)",
      });
      document.body.appendChild(ring);
      if (!b.n) continue;
      const badge = document.createElement("div");
      badge.dataset.guideMark = "";
      badge.textContent = b.n;
      const size = 30;
      const height = b.height + b.pad * 2;
      // Outside the ring where there is room, so it covers nothing; beside a
      // short thing at the page edge, after it instead.
      const narrow = right - left < vw * 0.6;
      const roomLeft = left - size - 3 >= 2;
      const bx =
        b.badge === "right" ? Math.min(vw - size - 2, right - size / 2)
        : b.badge === "top" ? left + (right - left) / 2 - size / 2
        : b.badge === "corner" ? (roomLeft ? left - size - 3 : Math.max(2, left - size / 2))
        : roomLeft ? left - size - 3
        : narrow ? Math.min(vw - size - 2, right + 4)
        : Math.max(2, left - size / 2);
      const by =
        b.badge === "top" ? Math.max(2, top - size / 2 - 2)
        : b.badge === "corner" ? (roomLeft ? top : Math.max(2, top - size / 2))
        // A ring taller than the screen gets its number near the top.
        : top + height / 2 + size / 2 > vh - 8 ? top + 8
        : top + height / 2 - size / 2;
      Object.assign(badge.style, {
        position: "fixed", zIndex: "2147483647", pointerEvents: "none", left: `${bx}px`, top: `${by}px`, width: `${size}px`, height: `${size}px`,
        borderRadius: "999px", background: "#E08C3C", color: "#10303a", border: "2.5px solid #fff", boxShadow: "0 2px 6px rgba(16,48,58,0.35)",
        font: "800 16px/25px Montserrat, var(--font-brand), sans-serif", textAlign: "center",
      });
      document.body.appendChild(badge);
    }
  }, boxes);
}

// ---------------------------------------------------------------------------

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  // Let toasts, focus rings and transitions finish.
  await page.waitForTimeout(400);
}

/** Scrolls so `target` sits at `block` of the screen, below any sticky header. */
export async function scrollTo(page: Page, target: Locator, block: "start" | "center" | "end" = "start", offset = 0) {
  await target.first().evaluate((el, [b, o]) => {
    el.scrollIntoView({ block: b as ScrollLogicalPosition });
    if (o) window.scrollBy(0, -Number(o));
  }, [block, offset] as const);
  await page.waitForTimeout(250);
}

class Sessions {
  private contexts = new Map<string, BrowserContext>();
  constructor(private browser: Browser) {}

  async page(as: Persona | null, size: Size): Promise<Page> {
    const key = `${as ?? "anon"}-${size}`;
    let ctx = this.contexts.get(key);
    if (!ctx) {
      ctx = await this.browser.newContext({ ...SIZES[size], locale: "en-NZ", timezoneId: "Pacific/Auckland", reducedMotion: "reduce" });
      // Video and outside links open in a new tab; the guides never need them.
      ctx.on("page", (p) => { if (p !== ctx!.pages()[0]) void p.close(); });
      await ctx.route(/youtube|vimeo|loom|google\.com|justice\.govt/, (r) => r.abort());
      const page = await ctx.newPage();
      if (as) {
        await page.goto(`${BASE_URL}/sign-in`);
        await page.getByLabel("Email", { exact: true }).fill(EMAILS[as]);
        await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await page.waitForURL((u) => !u.pathname.startsWith("/sign-in"), { timeout: 30_000 });
      }
      this.contexts.set(key, ctx);
    }
    const [page] = ctx.pages();
    await page.evaluate(() => document.querySelectorAll("[data-guide-mark]").forEach((e) => e.remove())).catch(() => {});
    return page;
  }

  async forget(as: Persona) {
    for (const [key, ctx] of this.contexts) if (key.startsWith(`${as}-`)) { await ctx.close(); this.contexts.delete(key); }
  }

  async close() {
    for (const ctx of this.contexts.values()) await ctx.close();
  }
}

async function take(sessions: Sessions, shot: Shot) {
  const size = shot.size ?? "phone";
  const page = await sessions.page(shot.as, size);
  const url = typeof shot.go === "function" ? await shot.go() : shot.go;
  if (url) await page.goto(BASE_URL + url);
  await settle(page);
  const marks = (await shot.act?.(page)) ?? [];
  await settle(page);
  // Pop-up confirmations would cover the screen; the guide's text says what they say.
  await page.addStyleTag({ content: "[data-sonner-toaster] { display: none !important; }" });
  await drawMarks(page, marks);
  await page.screenshot({ path: path.join(OUT, `${shot.id}.jpg`), type: "jpeg", quality: 88, animations: "disabled", caret: "hide" });
  if (shot.signOutAfter && shot.as) await sessions.forget(shot.as);
}

async function main() {
  assertLocal(BASE_URL, "GUIDE_URL");
  assertLocal(DATABASE_URL, "GUIDE_DATABASE_URL");
  // Ids or the start of them, to retake only those: `capture.ts v-shift c-roster`.
  const only = process.argv.slice(2);
  mkdirSync(OUT, { recursive: true });
  await prepareDatabase();
  const browser = await chromium.launch();
  const sessions = new Sessions(browser);
  const failed: string[] = [];
  try {
    for (const shot of shots) {
      if (only.length && !only.some((p) => shot.id.startsWith(p))) continue;
      process.stdout.write(`${shot.id} `);
      try {
        await take(sessions, shot);
        console.log("ok");
      } catch (e) {
        failed.push(shot.id);
        console.log(`FAILED\n  ${(e as Error).message.split("\n").slice(0, 4).join("\n  ")}`);
      }
    }
  } finally {
    await sessions.close();
    await browser.close();
  }
  if (failed.length) {
    console.error(`\n${failed.length} screenshot(s) failed: ${failed.join(", ")}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
