// Builds the how-to PDFs from content/*.ts and the screenshots that
// capture.ts took (see docs/guides/README.md):
//
//   pnpm exec tsx docs/guides/build.ts
//
// Each guide becomes an A4 PDF to print or download; the volunteer guide is
// also a 16:9 slideshow for in-person training. Brand graphics come from the
// app's own components and Montserrat from the app's font files, so the
// guides match the app exactly.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium } from "playwright";
import QRCode from "qrcode";
import { BrandWaves, FoodIcon, Logo } from "@/components/brand/logo";
import { coordinatorGuide } from "./content/coordinator";
import { APP_STORE_URL, PLAY_STORE_URL, WEBSITE_URL } from "./content/settings";
import { volunteerGuide } from "./content/volunteer";
import type { Guide, GuidePage } from "./content/types";

const DIR = __dirname;
const ROOT = path.resolve(DIR, "../..");
const SHOTS = path.join(DIR, "screenshots");
const WORK = path.join(DIR, ".build");

// Brand colours, as in src/app/globals.css.
const C = {
  teal: "#106379",
  tealDeep: "#0b4a5b",
  tealTint: "#dcebef",
  tealTintSoft: "#eef5f7",
  tealOn: "#b8e3c4",
  green: "#00a651",
  greenText: "#00783b",
  greenTint: "#dbf2e3",
  orange: "#e08c3c",
  orangeText: "#8f4a10",
  orangeTint: "#fbe9d7",
  sky: "#4395a2",
  skyText: "#1d5c66",
  skyTint: "#dfeff1",
  ink: "#10303a",
  inkSoft: "#48616a",
  canvas: "#f3f7f8",
  border: "#d6e3e7",
};

const svg = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const LOGO_WHITE = svg(createElement(Logo, { tone: "white", className: "logo" }));
const WAVES = svg(createElement(BrandWaves, { className: "waves" }));
const FOOD = ["broccoli", "carrot", "apple"].map((kind) => svg(createElement(FoodIcon, { kind: kind as "broccoli", className: "food" }))).join("");
const PICTURES: Record<string, string> = {
  "app-icon.png": `<img class="app-icon" src="${pathToFileURL(path.join(DIR, "assets/app-icon.png"))}" alt="">`,
};

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Escapes, then turns **words** into bold: the words on the screen. */
function rich(s: string) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    // An email address breaks only after the @, never mid-word.
    .replace(/([\w.+-]+)@([\w-]+(?:\.[\w-]+)+)/g, '<span class="email">$1@<wbr>$2</span>');
}

function shotUrl(id: string) {
  const file = path.join(SHOTS, `${id}.jpg`);
  if (!existsSync(file)) throw new Error(`Missing screenshot ${id}.jpg: run capture.ts first.`);
  return pathToFileURL(file).toString();
}

const FONT_FACES = ["latin", "latin-ext"]
  .map((subset) => `@font-face { font-family: Montserrat; font-weight: 100 900; src: url("${pathToFileURL(path.join(DIR, `assets/fonts/montserrat-${subset}.woff2`))}") format("woff2"); ${subset === "latin" ? "" : "unicode-range: U+100-2BA, U+1E00-1EFF;"} }`)
  .join("\n");

const BASE_CSS = `
${FONT_FACES}
:root { --brand-green: ${C.green}; --brand-teal: ${C.teal}; --brand-orange: ${C.orange}; --brand-green-50: #80d190; --brand-green-75: #40bb6a; --brand-teal-90: #386983; --brand-orange-50: #f0ba84; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: Montserrat, sans-serif; color: ${C.ink}; font-variant-numeric: lining-nums; }
strong { font-weight: 700; color: ${C.ink}; }
.logo .text-white, svg.text-white { color: #fff; }
svg.logo { display: block; }
svg.logo.text-white { color: #fff; }
svg.logo.text-green { color: ${C.green}; }
.food { color: #fff; display: block; }
.steps { list-style: none; display: flex; flex-direction: column; }
.steps li { display: flex; align-items: flex-start; }
.num { flex: none; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; background: ${C.orange}; color: ${C.ink}; font-weight: 800; box-shadow: 0 0 0 2px #fff, 0 1px 3px rgba(16,48,58,.3); }
.box { border-radius: 14px; }
.box .label { display: block; font-weight: 800; text-transform: uppercase; letter-spacing: .08em; }
.tip { background: ${C.greenTint}; }
.tip .label { color: ${C.greenText}; }
.app { background: ${C.skyTint}; }
.app .label { color: ${C.skyText}; }
.phone { background: ${C.ink}; box-shadow: 0 10px 30px rgba(16,48,58,.22); }
.phone img { display: block; width: 100%; }
.desktop { border: 1px solid ${C.border}; box-shadow: 0 8px 24px rgba(16,48,58,.16); overflow: hidden; }
.desktop img { display: block; width: 100%; }
.eyebrow { font-weight: 700; text-transform: uppercase; letter-spacing: .14em; color: ${C.teal}; }
.qr-cards { display: flex; flex-direction: column; gap: 4mm; }
.qr { display: flex; align-items: center; gap: 4mm; padding: 3mm; border: 1px solid ${C.border}; border-radius: 4mm; background: #fff; }
.qr svg { flex: none; width: 27mm; height: 27mm; display: block; }
.qr .t { font-weight: 800; font-size: 12.5pt; color: ${C.ink}; }
.qr .s { font-size: 10pt; color: ${C.inkSoft}; margin-top: .8mm; line-height: 1.3; }
.app-icon { display: block; border-radius: 22%; box-shadow: 0 10px 28px rgba(16,48,58,.25); }
`;

// ---------------------------------------------------------------------------
// A4 guide

type Numbered = { page: GuidePage; section: string; number: number };

function guidePages(guide: Guide): { list: Numbered[]; contents: { title: string; summary: string; first: number }[] } {
  // Page 1 is the cover, 2 the welcome, 3 the contents.
  let n = 4;
  const list: Numbered[] = [];
  const contents = guide.sections.map((s) => {
    const first = n;
    for (const page of s.pages) list.push({ page, section: s.title, number: n++ });
    return { title: s.title, summary: s.summary, first };
  });
  list.push({ page: guide.help, section: "Help", number: n });
  return { list, contents };
}

const A4_CSS = `
@page { size: A4; margin: 0; }
.sheet { width: 210mm; height: 297mm; position: relative; overflow: hidden; page-break-after: always; background: #fff; }
.sheet:last-child { page-break-after: auto; }
.inner { position: absolute; inset: 16mm 16mm 22mm 16mm; display: flex; flex-direction: column; }
.sheet .eyebrow { font-size: 9pt; }
.sheet h1 { font-size: 23pt; line-height: 1.15; font-weight: 800; margin-top: 2.5mm; letter-spacing: -.01em; }
.sheet .intro { font-size: 13pt; line-height: 1.45; color: ${C.inkSoft}; margin-top: 3mm; max-width: 170mm; }
.sheet .intro strong { color: ${C.ink}; }
.cols { display: flex; gap: 8mm; margin-top: 8mm; flex: 1; min-height: 0; }
.cols .text { flex: 1; display: flex; flex-direction: column; gap: 6mm; min-width: 0; overflow-wrap: anywhere; }
.email { overflow-wrap: normal; }
.sheet .steps { gap: 5.5mm; }
.sheet .steps li { gap: 3.5mm; font-size: 14pt; line-height: 1.45; }
.sheet .num { width: 9mm; height: 9mm; font-size: 13pt; margin-top: -.6mm; }
.sheet .box { padding: 4.5mm 5mm; font-size: 12pt; line-height: 1.45; }
.sheet .box .label { font-size: 8.5pt; margin-bottom: 1.2mm; }
.sheet .phone { width: 86mm; flex: none; align-self: flex-start; border-radius: 9mm; padding: 2.2mm; }
.sheet .phone img { border-radius: 7mm; }
.sheet .desktop { border-radius: 4mm; }
.stack { display: flex; flex-direction: column; gap: 7mm; margin-top: 7mm; flex: 1; min-height: 0; }
.stack .steps-row { display: flex; gap: 9mm; }
.stack .steps-row > * { flex: 1; }
.body p { font-size: 13.5pt; line-height: 1.55; margin-bottom: 4.5mm; }
.picture { flex: none; width: 60mm; display: flex; justify-content: center; align-items: flex-start; padding-top: 4mm; }
.picture .app-icon { width: 46mm; }
.picture:has(.qr-cards) { width: 66mm; }
.foot { position: absolute; left: 0; right: 0; bottom: 0; height: 16mm; display: flex; align-items: center; }
.foot .waves { position: absolute; left: 0; bottom: 3mm; width: 80mm; height: 9mm; }
.foot .meta { margin-left: auto; margin-right: 16mm; display: flex; align-items: center; gap: 3mm; font-size: 9pt; color: ${C.inkSoft}; font-weight: 600; }
.foot .meta .pg { display: inline-flex; min-width: 8mm; height: 8mm; padding: 0 2mm; border-radius: 99px; background: ${C.teal}; color: #fff; align-items: center; justify-content: center; font-weight: 700; }
/* Cover */
.cover { background: ${C.teal}; color: #fff; }
.cover .inner { inset: 22mm 20mm 26mm 20mm; }
.cover svg.logo { height: 34mm; width: auto; }
.cover .eyebrow { color: ${C.tealOn}; font-size: 11pt; margin-top: 16mm; }
.cover h1 { font-size: 40pt; line-height: 1.08; margin-top: 4mm; color: #fff; }
.cover .sub { font-size: 16pt; line-height: 1.4; margin-top: 7mm; color: rgba(255,255,255,.9); max-width: 150mm; }
.cover .when { font-size: 11pt; color: rgba(255,255,255,.75); font-weight: 600; margin-top: 6mm; }
.cover .photo { position: absolute; left: 20mm; right: 20mm; bottom: 44mm; height: 92mm; border-radius: 6mm; overflow: hidden; box-shadow: 0 12px 30px rgba(0,0,0,.25); }
.cover .photo img { width: 100%; height: 100%; object-fit: cover; object-position: center 35%; display: block; }
.cover .band { position: absolute; left: 0; right: 0; bottom: 0; height: 34mm; display: flex; align-items: center; gap: 6mm; padding-right: 20mm; background: #fff; }
.cover .band .waves { flex: 1; height: 16mm; }
.cover .band .icons { display: flex; gap: 3mm; }
.cover .band .food { width: 12mm; height: 12mm; }
/* Contents */
.toc { margin-top: 6mm; border-top: 1px solid ${C.border}; }
.toc { list-style: none; margin-top: 9mm; }
.toc li { display: flex; align-items: center; gap: 6mm; padding: 4.6mm 0; border-bottom: 1px solid ${C.border}; }
.toc .t { font-weight: 700; font-size: 15pt; }
.toc .s { font-size: 11.5pt; color: ${C.inkSoft}; margin-top: 1.2mm; line-height: 1.4; }
.toc .p { margin-left: auto; flex: none; display: inline-flex; align-items: center; justify-content: center; width: 11mm; height: 11mm; border-radius: 99px; background: ${C.tealTint}; font-weight: 800; color: ${C.tealDeep}; font-size: 13pt; }
.welcome .body p { font-size: 14pt; margin-bottom: 5mm; }
`;

function phoneOrDesktop(frame: Guide["size"], id: string) {
  return frame === "phone"
    ? `<div class="phone"><img src="${shotUrl(id)}" alt=""></div>`
    : `<div class="desktop"><img src="${shotUrl(id)}" alt=""></div>`;
}

function steps(list: string[]) {
  return `<ol class="steps">${list.map((s, i) => `<li><span class="num">${i + 1}</span><span>${rich(s)}</span></li>`).join("")}</ol>`;
}

function boxes(p: GuidePage) {
  return [
    p.tip ? `<div class="box tip"><span class="label">Good to know</span>${rich(p.tip)}</div>` : "",
    p.app ? `<div class="box app"><span class="label">In the phone app</span>${rich(p.app)}</div>` : "",
  ].join("");
}

function footer(guide: Guide, number: number) {
  return `<div class="foot">${WAVES}<div class="meta"><span>Satisfy Food Rescue · ${esc(guide.short)}</span><span class="pg">${number}</span></div></div>`;
}

function a4Page(guide: Guide, { page: p, section, number }: Numbered) {
  const head = `<div class="eyebrow">${esc(section)}</div><h1>${rich(p.title)}</h1>${p.intro ? `<p class="intro">${rich(p.intro)}</p>` : ""}`;
  let main: string;
  const frame = p.frame ?? guide.size;
  if (p.shot && frame === "phone") {
    main = `<div class="cols"><div class="text">${p.steps ? steps(p.steps) : ""}${p.body ? `<div class="body">${p.body.map((b) => `<p>${rich(b)}</p>`).join("")}</div>` : ""}${boxes(p)}</div>${phoneOrDesktop(frame, p.shot)}</div>`;
  } else if (p.shot) {
    main = `<div class="stack">${phoneOrDesktop(frame, p.shot)}<div class="text" style="display:flex;flex-direction:column;gap:5mm">${p.steps ? steps(p.steps) : ""}${p.body ? `<div class="body">${p.body.map((b) => `<p>${rich(b)}</p>`).join("")}</div>` : ""}${boxes(p)}</div></div>`;
  } else {
    const picture = p.picture ? `<div class="picture">${PICTURES[p.picture] ?? ""}</div>` : "";
    main = `<div class="cols"><div class="text">${p.steps ? steps(p.steps) : ""}${p.body ? `<div class="body">${p.body.map((b) => `<p>${rich(b)}</p>`).join("")}</div>` : ""}${boxes(p)}</div>${picture}</div>`;
  }
  return `<section class="sheet"><div class="inner">${head}${main}</div>${footer(guide, number)}</section>`;
}

function photo(guide: Guide) {
  return pathToFileURL(path.join(ROOT, "src/assets/photos", `${guide.photo}.webp`)).toString();
}

function a4Cover(guide: Guide, when: string) {
  return `<section class="sheet cover"><div class="inner">${LOGO_WHITE}<div class="eyebrow">${esc(guide.audience)}</div><h1>${esc(guide.title)}</h1><p class="sub">${esc(guide.subtitle)}</p><p class="when">${esc(when)}</p></div><div class="photo"><img src="${photo(guide)}" alt=""></div><div class="band">${WAVES}<div class="icons">${FOOD}</div></div></section>`;
}

function a4Welcome(guide: Guide) {
  const w = guide.welcome;
  const picture = w.picture ? `<div class="picture">${PICTURES[w.picture] ?? ""}</div>` : "";
  return `<section class="sheet welcome"><div class="inner"><div class="eyebrow">Welcome</div><h1>${rich(w.title)}</h1><div class="cols"><div class="text"><div class="body">${(w.body ?? []).map((b) => `<p>${rich(b)}</p>`).join("")}</div>${boxes(w)}</div>${picture}</div></div>${footer(guide, 2)}</section>`;
}

function a4Contents(guide: Guide, contents: { title: string; summary: string; first: number }[], helpPage: number) {
  const rows = [...contents.map((c) => ({ t: c.title, s: c.summary, p: c.first })), { t: guide.help.title, s: "Who to ask.", p: helpPage }];
  return `<section class="sheet"><div class="inner"><div class="eyebrow">Contents</div><h1>In this guide</h1><ol class="toc">${rows.map((r) => `<li><div><div class="t">${esc(r.t)}</div><div class="s">${esc(r.s)}</div></div><span class="p">${r.p}</span></li>`).join("")}</ol></div>${footer(guide, 3)}</section>`;
}

function a4Html(guide: Guide, when: string) {
  const { list, contents } = guidePages(guide);
  const help = list[list.length - 1]!;
  const body = [a4Cover(guide, when), a4Welcome(guide), a4Contents(guide, contents, help.number), ...list.map((n) => a4Page(guide, n))].join("\n");
  return `<!doctype html><html lang="en-NZ"><head><meta charset="utf-8"><title>${esc(guide.title)}</title><style>${BASE_CSS}${A4_CSS}</style></head><body>${body}</body></html>`;
}

// ---------------------------------------------------------------------------
// 16:9 slides (13.333 x 7.5 inches, the PowerPoint default)

const SLIDE_CSS = `
@page { size: 13.333in 7.5in; margin: 0; }
.slide { width: 13.333in; height: 7.5in; position: relative; overflow: hidden; page-break-after: always; background: #fff; }
.slide:last-child { page-break-after: auto; }
.slide .content { position: absolute; left: .8in; top: .65in; bottom: .95in; width: 7.1in; display: flex; flex-direction: column; }
.slide .eyebrow { font-size: 13pt; }
.slide h1 { font-size: 34pt; line-height: 1.1; font-weight: 800; margin-top: .12in; letter-spacing: -.01em; }
.slide .intro { font-size: 17pt; line-height: 1.4; color: ${C.inkSoft}; margin-top: .14in; }
.slide .steps { gap: .2in; margin-top: .35in; }
.slide .steps li { gap: .16in; font-size: 20pt; line-height: 1.38; }
.slide .num { width: .48in; height: .48in; font-size: 18pt; margin-top: -.02in; }
.slide .box { padding: .14in .2in; font-size: 15pt; line-height: 1.4; margin-top: .3in; }
.slide .box .label { font-size: 10.5pt; margin-bottom: .04in; }
.slide .stage { position: absolute; right: 0; top: 0; bottom: 0; width: 4.9in; background: ${C.tealTintSoft}; display: flex; align-items: center; justify-content: center; }
.slide .phone { height: 6.7in; aspect-ratio: 390 / 844; border-radius: .38in; padding: .09in; }
.slide .phone img { border-radius: .3in; height: 100%; width: auto; }
.slide .app-icon { width: 2.6in; }
.slide .qr-cards { gap: .18in; width: 3.4in; }
.slide .qr { gap: .2in; padding: .14in .22in .14in .14in; border-radius: .16in; }
.slide .qr svg { width: 1.5in; height: 1.5in; }
.slide .qr .t { font-size: 17pt; }
.slide .qr .s { font-size: 12.5pt; }
.slide .sfoot { position: absolute; left: 0; bottom: .25in; width: 8.4in; height: .5in; }
.slide .sfoot .waves { width: 4.4in; height: .42in; }
.slide .sfoot .pg { position: absolute; left: .8in; bottom: -.12in; font-size: 10pt; color: ${C.inkSoft}; font-weight: 600; }
.slide.dark { background: ${C.teal}; color: #fff; }
.slide.dark .content { width: 10.5in; justify-content: center; top: .6in; bottom: 1.2in; }
.slide.dark h1 { color: #fff; font-size: 48pt; }
.slide.dark .eyebrow { color: ${C.tealOn}; }
.slide.dark .intro { color: rgba(255,255,255,.88); font-size: 22pt; max-width: 9.5in; margin-top: .25in; }
.slide.dark svg.logo { height: 1.7in; width: auto; margin-bottom: .55in; }
.slide.dark .band { position: absolute; left: 0; right: 0; bottom: 0; height: 1in; background: #fff; display: flex; align-items: center; gap: .3in; padding-right: .8in; }
.slide.dark .band .waves { flex: 1; height: .55in; }
.slide.dark .band .icons { display: flex; gap: .12in; }
.slide.dark .band .food { width: .5in; height: .5in; }
.slide .cover-photo { position: absolute; right: .8in; top: .6in; bottom: 1.4in; width: 4.6in; border-radius: .25in; overflow: hidden; box-shadow: 0 12px 30px rgba(0,0,0,.25); }
.slide .cover-photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
.slide .when { font-size: 13pt; color: rgba(255,255,255,.75); font-weight: 600; margin-top: .25in; }
.slide .section-no { font-size: 120pt; font-weight: 800; color: rgba(255,255,255,.14); position: absolute; right: .8in; top: .3in; line-height: 1; }
.slide .fit { display: flex; flex-direction: column; }
.slide.dark strong { color: #fff; }
.slide .bodytext p { font-size: 19pt; line-height: 1.45; margin-top: .2in; }
`;

function slideHtml(guide: Guide, when: string) {
  const out: string[] = [];
  const band = `<div class="band">${WAVES}<div class="icons">${FOOD}</div></div>`;
  out.push(`<section class="slide dark"><div class="content" style="width:6.6in">${LOGO_WHITE}<div class="eyebrow">${esc(guide.audience)}</div><h1>${esc(guide.title)}</h1><p class="intro">${esc(guide.subtitle)}.</p><p class="when">${esc(when)}</p></div><div class="cover-photo"><img src="${photo(guide)}" alt=""></div>${band}</section>`);
  const w = guide.welcome;
  out.push(`<section class="slide"><div class="content" style="width:11.7in"><div class="eyebrow">Welcome</div><h1>${rich(w.title)}</h1><div class="bodytext">${(w.body ?? []).slice(0, 4).map((b) => `<p>${rich(b)}</p>`).join("")}</div></div><div class="sfoot">${WAVES}</div></section>`);
  let n = 2;
  guide.sections.forEach((s, i) => {
    n++;
    out.push(`<section class="slide dark"><div class="section-no">${i + 1}</div><div class="content"><div class="eyebrow">Part ${i + 1} of ${guide.sections.length}</div><h1>${esc(s.title)}</h1><p class="intro">${esc(s.summary)}</p></div>${band}</section>`);
    for (const p of s.pages) {
      if (p.notOnSlides) continue;
      n++;
      const stage = p.shot ? `<div class="phone"><img src="${shotUrl(p.shot)}" alt=""></div>` : p.picture ? PICTURES[p.picture] ?? "" : "";
      const text = (p.steps ? steps(p.steps) : "") + (p.body ? `<div class="bodytext">${p.body.map((b) => `<p>${rich(b)}</p>`).join("")}</div>` : "");
      const box = p.tip ? `<div class="box tip"><span class="label">Good to know</span>${rich(p.tip)}</div>` : p.app ? `<div class="box app"><span class="label">In the phone app</span>${rich(p.app)}</div>` : "";
      out.push(`<section class="slide"><div class="content"><div class="fit"><div class="eyebrow">${esc(s.title)}</div><h1>${rich(p.title)}</h1>${p.intro ? `<p class="intro">${rich(p.intro)}</p>` : ""}${text}${box}</div></div><div class="stage">${stage}</div><div class="sfoot">${WAVES}<span class="pg">${n}</span></div></section>`);
    }
  });
  const h = guide.help;
  out.push(`<section class="slide dark"><div class="content"><h1>${rich(h.title)}</h1>${(h.body ?? []).map((b) => `<p class="intro">${rich(b)}</p>`).join("")}</div>${band}</section>`);
  return `<!doctype html><html lang="en-NZ"><head><meta charset="utf-8"><title>${esc(guide.title)}: training slides</title><style>${BASE_CSS}${SLIDE_CSS}</style></head><body>${out.join("\n")}</body></html>`;
}

// ---------------------------------------------------------------------------

/** Codes to scan with a phone's camera: the app in each store, and the website. */
async function qrCards() {
  const codes = [
    { url: APP_STORE_URL, title: "iPhone", sub: "App Store" },
    { url: PLAY_STORE_URL, title: "Android", sub: "Google Play" },
    { url: WEBSITE_URL, title: "Website", sub: "Opens in your browser" },
  ];
  const cards = await Promise.all(
    codes.map(async (c) => {
      const svg = await QRCode.toString(c.url, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: C.ink, light: "#ffffff" } });
      return `<div class="qr">${svg}<div><div class="t">${esc(c.title)}</div><div class="s">${esc(c.sub)}</div></div></div>`;
    }),
  );
  return `<div class="qr-cards">${cards.join("")}</div>`;
}

async function main() {
  mkdirSync(WORK, { recursive: true });
  PICTURES["app-qr"] = await qrCards();
  const when = `Updated ${new Date().toLocaleDateString("en-NZ", { month: "long", year: "numeric", timeZone: "Pacific/Auckland" })}`;
  const jobs = [
    { file: `${volunteerGuide.slug}.pdf`, html: a4Html(volunteerGuide, when), slides: false },
    { file: "satisfy-volunteer-training-slides.pdf", html: slideHtml(volunteerGuide, when), slides: true },
    { file: `${coordinatorGuide.slug}.pdf`, html: a4Html(coordinatorGuide, when), slides: false },
  ];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const job of jobs) {
      const html = path.join(WORK, job.file.replace(/\.pdf$/, ".html"));
      writeFileSync(html, job.html);
      await page.goto(pathToFileURL(html).toString(), { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      // A slide with more words than room is scaled down until it fits above the footer.
      const shrunk = await page.evaluate(() => {
        let n = 0;
        for (const fit of document.querySelectorAll<HTMLElement>(".slide .fit")) {
          const box = fit.parentElement!;
          let zoom = 1;
          while (box.scrollHeight > box.clientHeight + 1 && zoom > 0.72) {
            zoom -= 0.02;
            fit.style.zoom = String(zoom);
          }
          if (zoom < 1) n++;
        }
        return n;
      });
      if (shrunk) console.log(`  ${shrunk} slides scaled to fit`);
      const families = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family));
      if (!families.some((f) => f.includes("Montserrat"))) throw new Error("Montserrat did not load");
      await page.pdf({ path: path.join(DIR, "pdf", job.file), preferCSSPageSize: true, printBackground: true });
      console.log(`pdf/${job.file}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
