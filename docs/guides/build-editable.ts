// Builds editable copies of the how-to guides, for Satisfy to keep up to date
// in Google Docs and Google Slides (see docs/guides/README.md):
//
//   pnpm exec tsx docs/guides/build-editable.ts
//
// From the same words and screenshots as the PDFs it makes, in editable/:
//   - satisfy-volunteer-guide.docx and satisfy-coordinator-guide.docx, which
//     become Google Docs: real headings, numbered lists and text throughout,
//     one task to a page, with the screenshot beside or above the steps;
//   - satisfy-volunteer-training-slides.pptx, which becomes Google Slides:
//     every word in a text box, the brand art in the slide layouts.
// Uploaded to Google Drive, each is converted to its Google type. The
// screenshots (with their orange numbers drawn in) and the brand graphics are
// pictures; Montserrat is one of Google's own fonts.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  AlignmentType,
  Bookmark,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  InternalHyperlink,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableBorders,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlignTable,
  WidthType,
  type IRunOptions,
  type ParagraphChild,
} from "docx";
import JSZip from "jszip";
import { chromium, type Page } from "playwright";
import PptxGenJS from "pptxgenjs";
import QRCode from "qrcode";
import { BRAND_VARS, C, DIR, FONT_FACES, FOOD, LOGO_WHITE, QR_CODES, SHOTS, WAVES, photoUrl } from "./brand";
import { coordinatorGuide } from "./content/coordinator";
import { volunteerGuide } from "./content/volunteer";
import type { Guide, GuidePage } from "./content/types";

const OUT = path.join(DIR, "editable");
const WORK = path.join(DIR, ".build", "editable");

/** "#106379" to "106379", as both file formats want. */
const hex = (c: string) => c.replace("#", "").toUpperCase();

/** A colour seen through white at this opacity on top of another. */
function over(base: string, alpha: number) {
  const n = parseInt(base.slice(1), 16);
  const mix = (v: number) => Math.round(v * (1 - alpha) + 255 * alpha).toString(16).padStart(2, "0");
  return `#${mix(n >> 16)}${mix((n >> 8) & 255)}${mix(n & 255)}`;
}

/** Splits text into plain and **bold** parts: the bold words are the ones on a screen. */
function parts(text: string) {
  return text
    .split(/(\*\*.+?\*\*)/g)
    .filter(Boolean)
    .map((p) => (p.startsWith("**") ? { text: p.slice(2, -2), bold: true } : { text: p, bold: false }));
}

// ---------------------------------------------------------------------------
// Pictures: the brand graphics and framed screenshots, drawn in the browser
// the PDFs use, at twice their size so they stay sharp.

type Picture = { data: Buffer; w: number; h: number; type: "png" | "jpg" };

class Painter {
  private n = 0;
  constructor(private page: Page) {}

  async paint(html: string, opts: { type: "png" | "jpg"; transparent?: boolean; css?: string }): Promise<Picture> {
    const file = path.join(WORK, `paint-${this.n++ % 2}.html`);
    writeFileSync(
      file,
      `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_FACES}${BRAND_VARS}
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: transparent; }
body { font-family: Montserrat, sans-serif; color: ${C.ink}; }
#x { display: inline-block; }
svg.logo { display: block; color: #fff; }
.food { color: #fff; display: block; }
img { display: block; }
${opts.css ?? ""}</style></head><body><div id="x">${html}</div></body></html>`,
    );
    await this.page.goto(pathToFileURL(file).toString(), { waitUntil: "load" });
    await this.page.evaluate(() => document.fonts.ready);
    const el = this.page.locator("#x");
    const box = (await el.boundingBox())!;
    const data =
      opts.type === "png"
        ? await el.screenshot({ type: "png", omitBackground: opts.transparent ?? false })
        : await el.screenshot({ type: "jpeg", quality: 82 });
    return { data, w: box.width, h: box.height, type: opts.type };
  }

  /** A phone screenshot in its dark frame, on a background of this colour. */
  phone(id: string, background: string) {
    const src = pathToFileURL(path.join(SHOTS, `${id}.jpg`)).toString();
    return this.paint(
      `<div style="background:${background}"><div style="width:320px;padding:7px;border-radius:32px;background:${C.ink}"><img src="${src}" style="width:100%;border-radius:25px"></div></div>`,
      { type: "jpg" },
    );
  }

  /** A computer screenshot with a thin border. */
  desktop(id: string) {
    const src = pathToFileURL(path.join(SHOTS, `${id}.jpg`)).toString();
    return this.paint(
      `<div style="background:#fff"><div style="width:720px;border:1px solid ${C.border};border-radius:10px;overflow:hidden"><img src="${src}" style="width:100%"></div></div>`,
      { type: "jpg" },
    );
  }

  logo(heightPx: number) {
    return this.paint(LOGO_WHITE, { type: "png", transparent: true, css: `svg.logo { height: ${heightPx}px; width: auto; }` });
  }

  /** The white band of waves and food icons at the foot of a cover. */
  band(widthPx: number, heightPx: number, padRight = heightPx * 0.8) {
    return this.paint(
      `<div style="width:${widthPx}px;height:${heightPx}px;background:#fff;display:flex;align-items:center;gap:${heightPx * 0.3}px;padding-right:${padRight}px">${WAVES}<div style="display:flex;gap:${heightPx * 0.12}px">${FOOD}</div></div>`,
      { type: "png", css: `.waves { flex: 1; height: ${heightPx * 0.55}px; } .food { width: ${heightPx * 0.5}px; height: ${heightPx * 0.5}px; }` },
    );
  }

  waves(widthPx: number, heightPx: number) {
    return this.paint(WAVES, { type: "png", transparent: true, css: `.waves { display: block; width: ${widthPx}px; height: ${heightPx}px; }` });
  }

  /** The cover photo, cropped to this shape, with rounded corners on teal. */
  photo(guide: Guide, widthPx: number, heightPx: number) {
    return this.paint(
      `<div style="background:${C.teal}"><div style="width:${widthPx}px;height:${heightPx}px;border-radius:${Math.min(widthPx, heightPx) * 0.06}px;overflow:hidden"><img src="${photoUrl(guide.photo)}" style="width:100%;height:100%;object-fit:cover;object-position:center 35%"></div></div>`,
      { type: "jpg" },
    );
  }

  appIcon(sizePx: number) {
    const src = pathToFileURL(path.join(DIR, "assets/app-icon.png")).toString();
    return this.paint(`<img src="${src}" style="width:${sizePx}px;border-radius:22%">`, { type: "png", transparent: true });
  }

  /** How tall these paragraphs are in inches, set as Google Slides sets them. */
  async measure(paras: SlidePara[], widthIn: number, scale: number): Promise<number> {
    const html = paras
      .map((p) => {
        const inner = parts(p.caps ? p.text.toUpperCase() : p.text)
          .map((r) => (r.bold || p.bold ? `<b>${esc(r.text)}</b>` : esc(r.text)))
          .join("");
        return `<p style="font-size:${p.size * scale}pt;line-height:${p.line * LINE};padding-top:${(p.before ?? 0) * scale}pt;padding-left:${p.number ? INDENT * scale : 0}pt;letter-spacing:${p.tracking ?? 0}em">${inner}</p>`;
      })
      .join("");
    const file = path.join(WORK, "measure.html");
    writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_FACES} * { margin: 0; padding: 0; box-sizing: border-box; } body { font-family: Montserrat; } b { font-weight: 700; } #x { width: ${widthIn}in; }</style></head><body><div id="x">${html}</div></body></html>`);
    await this.page.goto(pathToFileURL(file).toString(), { waitUntil: "load" });
    await this.page.evaluate(() => document.fonts.ready);
    // The sizes are only right in the real font.
    const loaded = await this.page.evaluate(() => [...document.fonts].some((f) => f.family.includes("Montserrat") && f.status === "loaded"));
    if (!loaded) throw new Error("Montserrat did not load");
    const h = await this.page.locator("#x").evaluate((el) => el.getBoundingClientRect().height);
    return h / 96;
  }
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ---------------------------------------------------------------------------
// Google Docs, by way of Word: A4, one task to a page.

const PAGE_W = 178; // mm between the margins
const twip = (mm: number) => Math.round(mm * 56.6929);
const pixels = (mm: number) => Math.round((mm * 96) / 25.4);
const half = (pt: number) => Math.round(pt * 2);
// Line spacing in 240ths of a line. Montserrat's own line is 1.22 of its
// size, so 1.19 lines is the PDF's 1.45.
const lines = (n: number) => Math.round(n * 240);

const NONE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" } as const;
const NO_MARGINS = { top: 0, bottom: 0, left: 0, right: 0 };

function runs(text: string, base: IRunOptions = {}, strong?: string): TextRun[] {
  return parts(text).map((p) => new TextRun({ ...base, text: p.text, bold: p.bold || base.bold, color: p.bold && strong ? hex(strong) : base.color }));
}

function image(pic: Picture, widthMm: number, description: string) {
  return new ImageRun({
    type: pic.type,
    data: pic.data,
    transformation: { width: pixels(widthMm), height: pixels((widthMm * pic.h) / pic.w) },
    altText: { name: description, title: description, description },
  });
}

function eyebrow(text: string, opts: { pageBreak?: boolean; color?: string; size?: number } = {}) {
  const size = opts.size ?? 9;
  return new Paragraph({
    spacing: { after: 80 },
    children: [
      ...(opts.pageBreak === false ? [] : [new PageBreak()]),
      new TextRun({ text: text.toUpperCase(), bold: true, color: hex(opts.color ?? C.teal), size: half(size), characterSpacing: Math.round(size * 0.14 * 20) }),
    ],
  });
}

function heading(text: string, anchor?: string) {
  const children: ParagraphChild[] = runs(text);
  return new Paragraph({ heading: HeadingLevel.HEADING_1, children: anchor ? [new Bookmark({ id: anchor, children })] : children });
}

function intro(text: string) {
  return new Paragraph({ spacing: { after: twip(3), line: lines(1.19) }, children: runs(text, { color: hex(C.inkSoft), size: half(13) }, C.ink) });
}

let listInstance = 0;
function steps(list: string[]) {
  const instance = listInstance++;
  return list.map(
    (s) => new Paragraph({ numbering: { reference: "steps", level: 0, instance }, spacing: { after: twip(4.5), line: lines(1.19) }, children: runs(s, { size: half(14) }) }),
  );
}

function body(list: string[], size = 13.5) {
  return list.map((b) => new Paragraph({ spacing: { after: twip(4), line: lines(1.27) }, children: runs(b, { size: half(size) }) }));
}

/** A tinted box: "Good to know" or "In the phone app". */
function box(label: string, text: string, fill: string, labelColor: string) {
  const edge = { style: BorderStyle.SINGLE, size: 8, color: hex(fill), space: 8 };
  return new Paragraph({
    shading: { type: ShadingType.CLEAR, fill: hex(fill), color: "auto" },
    border: { top: edge, bottom: edge, left: edge, right: edge },
    indent: { left: 180, right: 180 },
    spacing: { before: twip(4), after: twip(4), line: lines(1.19) },
    children: [
      new TextRun({ text: label.toUpperCase(), bold: true, color: hex(labelColor), size: half(8.5), characterSpacing: 24 }),
      new TextRun({ break: 1, text: "" }),
      ...runs(text, { size: half(12) }),
    ],
  });
}

function boxes(p: GuidePage) {
  return [
    ...(p.tip ? [box("Good to know", p.tip, C.greenTint, C.greenText)] : []),
    ...(p.app ? [box("In the phone app", p.app, C.skyTint, C.skyText)] : []),
  ];
}

/** Ends a table cell with a paragraph, as Word requires after a table. */
function cellChildren(children: (Paragraph | Table)[]) {
  return children.length && children[children.length - 1] instanceof Paragraph ? children : [...children, new Paragraph({})];
}

/** Two columns side by side, without lines: words on the left, a picture on the right. */
function columns(left: (Paragraph | Table)[], right: (Paragraph | Table)[], rightMm: number, gapMm = 8) {
  const leftMm = PAGE_W - rightMm;
  return new Table({
    width: { size: twip(PAGE_W), type: WidthType.DXA },
    columnWidths: [twip(leftMm), twip(rightMm)],
    layout: TableLayoutType.FIXED,
    borders: TableBorders.NONE,
    rows: [
      new TableRow({
        children: [
          new TableCell({ width: { size: twip(leftMm), type: WidthType.DXA }, margins: { ...NO_MARGINS, right: twip(gapMm) }, children: cellChildren(left) }),
          new TableCell({ width: { size: twip(rightMm), type: WidthType.DXA }, margins: NO_MARGINS, children: cellChildren(right) }),
        ],
      }),
    ],
  });
}

type DocPictures = {
  shot: (id: string, frame: "phone" | "desktop") => Promise<Picture>;
  appIcon: Picture;
  qr: Picture[];
  logo: Picture;
  band: Picture;
  waves: Picture;
  photo: Picture;
};

/** The three QR codes, each with what it opens. */
function qrCards(pics: DocPictures, widthMm: number) {
  const edge = { style: BorderStyle.SINGLE, size: 6, color: hex(C.border) };
  return new Table({
    width: { size: twip(widthMm), type: WidthType.DXA },
    columnWidths: [twip(33), twip(widthMm - 33)],
    layout: TableLayoutType.FIXED,
    borders: { top: edge, bottom: edge, left: edge, right: edge, insideHorizontal: edge, insideVertical: NONE },
    rows: QR_CODES.map(
      (c, i) =>
        new TableRow({
          children: [
            new TableCell({ margins: { top: twip(3), bottom: twip(3), left: twip(3), right: twip(3) }, children: [new Paragraph({ children: [image(pics.qr[i]!, 27, `QR code for ${c.sub}`)] })] }),
            new TableCell({
              verticalAlign: VerticalAlignTable.CENTER,
              margins: { top: 0, bottom: 0, left: twip(1), right: twip(2) },
              children: [
                new Paragraph({ children: [new TextRun({ text: c.title, bold: true, size: half(12.5) })] }),
                new Paragraph({ children: [new TextRun({ text: c.sub, size: half(10), color: hex(C.inkSoft) })] }),
              ],
            }),
          ],
        }),
    ),
  });
}

async function docPage(guide: Guide, pics: DocPictures, page: GuidePage, section: string, anchor?: string) {
  const head = [eyebrow(section), heading(page.title, anchor), ...(page.intro ? [intro(page.intro)] : [])];
  const words = [...(page.steps ? steps(page.steps) : []), ...(page.body ? body(page.body) : []), ...boxes(page)];
  const frame = page.frame ?? guide.size;
  if (page.shot && frame === "phone") {
    const pic = await pics.shot(page.shot, "phone");
    return [...head, gap(4), columns(words, [new Paragraph({ children: [image(pic, 78, "Screenshot of the screen with numbered markers")] })], 80)];
  }
  if (page.shot) {
    const pic = await pics.shot(page.shot, "desktop");
    return [...head, new Paragraph({ spacing: { before: twip(4), after: twip(5) }, children: [image(pic, PAGE_W, "Screenshot of the screen with numbered markers")] }), ...words];
  }
  if (page.picture === "app-qr") return [...head, gap(4), columns(words, [qrCards(pics, 66)], 66)];
  if (page.picture === "app-icon.png") return [...head, gap(4), columns(words, [new Paragraph({ alignment: AlignmentType.CENTER, children: [image(pics.appIcon, 46, "The Satisfy Volunteers app icon")] })], 60)];
  return [...head, ...words];
}

function gap(mm: number) {
  return new Paragraph({ spacing: { before: 0, after: 0, line: twip(mm), lineRule: "exact" }, children: [] });
}

function docCover(guide: Guide, pics: DocPictures, when: string) {
  const white = (o: IRunOptions) => ({ ...o, color: "FFFFFF" });
  return [
    new Table({
      width: { size: twip(PAGE_W), type: WidthType.DXA },
      columnWidths: [twip(PAGE_W)],
      layout: TableLayoutType.FIXED,
      borders: TableBorders.NONE,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: hex(C.teal), color: "auto" },
              margins: { top: twip(12), bottom: twip(12), left: twip(12), right: twip(12) },
              children: [
                new Paragraph({ spacing: { after: twip(10) }, children: [image(pics.logo, 30, "Satisfy Food Rescue")] }),
                eyebrow(guide.audience, { pageBreak: false, color: C.tealOn, size: 11 }),
                new Paragraph({ spacing: { before: twip(2), after: twip(5), line: lines(0.92) }, children: [new TextRun(white({ text: guide.title, bold: true, size: half(36) }))] }),
                new Paragraph({ spacing: { after: twip(4), line: lines(1.15) }, children: [new TextRun({ text: guide.subtitle, size: half(15), color: hex(over(C.teal, 0.9)) })] }),
                new Paragraph({ spacing: { after: twip(9) }, children: [new TextRun({ text: when, bold: true, size: half(11), color: hex(over(C.teal, 0.75)) })] }),
                new Paragraph({ children: [image(pics.photo, PAGE_W - 24, "Satisfy volunteers at work")] }),
              ],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { before: twip(6) }, children: [image(pics.band, PAGE_W, "")] }),
  ];
}

function docContents(guide: Guide, firstPages: number[], helpPage: number) {
  const edge = { style: BorderStyle.SINGLE, size: 6, color: hex(C.border) };
  const rows = [
    ...guide.sections.map((s, i) => ({ t: s.title, s: s.summary, p: firstPages[i]!, anchor: `section${i + 1}` })),
    { t: guide.help.title, s: "Who to ask.", p: helpPage, anchor: "help" },
  ];
  return [
    eyebrow("Contents"),
    heading("In this guide"),
    gap(6),
    new Table({
      width: { size: twip(PAGE_W), type: WidthType.DXA },
      columnWidths: [twip(PAGE_W - 16), twip(16)],
      layout: TableLayoutType.FIXED,
      borders: { top: edge, bottom: edge, left: NONE, right: NONE, insideHorizontal: edge, insideVertical: NONE },
      rows: rows.map(
        (r) =>
          new TableRow({
            children: [
              new TableCell({
                margins: { top: twip(3.5), bottom: twip(3.5), left: 0, right: twip(4) },
                children: [
                  new Paragraph({ children: [new InternalHyperlink({ anchor: r.anchor, children: [new TextRun({ text: r.t, bold: true, size: half(15), color: hex(C.ink) })] })] }),
                  new Paragraph({ spacing: { before: 40 }, children: [new TextRun({ text: r.s, size: half(11.5), color: hex(C.inkSoft) })] }),
                ],
              }),
              new TableCell({
                verticalAlign: VerticalAlignTable.CENTER,
                margins: NO_MARGINS,
                children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: String(r.p), bold: true, size: half(13), color: hex(C.tealDeep) })] })],
              }),
            ],
          }),
      ),
    }),
  ];
}

async function buildDoc(guide: Guide, painter: Painter, when: string, qr: Picture[]) {
  listInstance = 0;
  const shots = new Map<string, Picture>();
  const pics: DocPictures = {
    shot: async (id, frame) => {
      const key = `${frame}:${id}`;
      if (!shots.has(key)) shots.set(key, frame === "phone" ? await painter.phone(id, "#ffffff") : await painter.desktop(id));
      return shots.get(key)!;
    },
    appIcon: await painter.appIcon(220),
    qr,
    logo: await painter.logo(220),
    band: await painter.band(1340, 160, 0),
    waves: await painter.waves(420, 48),
    photo: await painter.photo(guide, 1160, 600),
  };

  // Page 1 is the cover, 2 the welcome, 3 the contents, then one task to a page.
  let n = 4;
  const firstPages: number[] = [];
  const pages: (Paragraph | Table)[] = [];
  for (const [i, s] of guide.sections.entries()) {
    firstPages.push(n);
    for (const [j, p] of s.pages.entries()) {
      pages.push(...(await docPage(guide, pics, p, s.title, j === 0 ? `section${i + 1}` : undefined)));
      n++;
    }
  }
  pages.push(...(await docPage(guide, pics, guide.help, "Help", "help")));

  const w = guide.welcome;
  const welcomeWords = [...body(w.body ?? [], 14), ...boxes(w)];
  const welcome = [
    eyebrow("Welcome"),
    heading(w.title),
    gap(6),
    ...(w.picture === "app-icon.png"
      ? [columns(welcomeWords, [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: twip(4) }, children: [image(pics.appIcon, 46, "The Satisfy Volunteers app icon")] })], 60)]
      : welcomeWords),
  ];

  const footerText = { size: half(9), color: hex(C.inkSoft), bold: true };
  const doc = new Document({
    title: guide.title,
    description: guide.subtitle,
    creator: "Satisfy Food Rescue",
    styles: {
      default: {
        document: { run: { font: "Montserrat", size: half(12), color: hex(C.ink), language: { value: "en-NZ" } }, paragraph: { spacing: { line: lines(1.19) } } },
        heading1: { run: { font: "Montserrat", size: half(23), bold: true, color: hex(C.ink) }, paragraph: { spacing: { before: twip(1), after: twip(3), line: lines(0.95) } } },
      },
      characterStyles: [{ id: "Hyperlink", name: "Hyperlink", run: { color: hex(C.ink) } }],
    },
    numbering: {
      config: [
        {
          reference: "steps",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1",
              alignment: AlignmentType.LEFT,
              style: { run: { bold: true, color: hex(C.orangeText), size: half(14) }, paragraph: { indent: { left: twip(9), hanging: twip(9) } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: { size: { width: twip(210), height: twip(297) }, margin: { top: twip(16), bottom: twip(22), left: twip(16), right: twip(16), footer: twip(7) } },
        },
        footers: {
          first: new Footer({ children: [new Paragraph({})] }),
          // Waves on the left, the guide's name and the page number on the right.
          default: new Footer({
            children: [
              new Table({
                width: { size: twip(PAGE_W), type: WidthType.DXA },
                columnWidths: [twip(70), twip(PAGE_W - 70)],
                layout: TableLayoutType.FIXED,
                borders: TableBorders.NONE,
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({ verticalAlign: VerticalAlignTable.CENTER, margins: NO_MARGINS, children: [new Paragraph({ children: [image(pics.waves, 56, "")] })] }),
                      new TableCell({
                        verticalAlign: VerticalAlignTable.CENTER,
                        margins: NO_MARGINS,
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.RIGHT,
                            children: [
                              new TextRun({ ...footerText, text: `Satisfy Food Rescue · ${guide.short}    ` }),
                              new TextRun({ ...footerText, color: hex(C.teal), size: half(10), children: [PageNumber.CURRENT] }),
                            ],
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              new Paragraph({}),
            ],
          }),
        },
        children: [...docCover(guide, pics, when), ...welcome, ...docContents(guide, firstPages, n), ...pages],
      },
    ],
  });
  const file = path.join(OUT, `${guide.slug}.docx`);
  writeFileSync(file, await Packer.toBuffer(doc));
  console.log(`editable/${guide.slug}.docx`);
}

// ---------------------------------------------------------------------------
// Google Slides, by way of PowerPoint: 16:9 at 13.333 x 7.5 inches.

/** One paragraph of a slide's text box. Sizes in points. */
type SlidePara = {
  text: string;
  size: number;
  /** Line spacing as a multiple of the font's own line. */
  line: number;
  color: string;
  /** The colour of **bold** words, when it differs. */
  strong?: string;
  bold?: boolean;
  caps?: boolean;
  /** Letter spacing, in ems. */
  tracking?: number;
  /** Space above, in points. */
  before?: number;
  /** A numbered step. */
  number?: boolean;
};

const LINE = 1.219; // Montserrat's own line height, as a multiple of its size
const INDENT = 34; // points from a step's number to its words
const W = 13.333;
const H = 7.5;

type Run = { text: string; options: PptxGenJS.TextPropsOptions };

function slideRuns(paras: SlidePara[], scale: number): Run[] {
  const out: Run[] = [];
  paras.forEach((p, i) => {
    const bits = parts(p.caps ? p.text.toUpperCase() : p.text);
    bits.forEach((b, j) => {
      out.push({
        text: b.text,
        options: {
          fontFace: "Montserrat",
          fontSize: Math.round(p.size * scale * 2) / 2,
          color: hex(b.bold && p.strong ? p.strong : p.color),
          bold: b.bold || p.bold,
          lineSpacingMultiple: p.line,
          paraSpaceBefore: (p.before ?? 0) * scale,
          charSpacing: p.tracking ? p.tracking * p.size * scale : undefined,
          // Only a paragraph's first run says it is numbered: pptxgenjs starts
          // a new paragraph at every run that does.
          bullet: p.number && j === 0 ? ({ type: "number", style: "arabicPlain", indent: INDENT * scale } as PptxGenJS.TextPropsOptions["bullet"]) : undefined,
          breakLine: j === bits.length - 1 && i < paras.length - 1,
        },
      });
    });
  });
  return out;
}

function addText(slide: PptxGenJS.Slide, paras: SlidePara[], scale: number, box: { x: number; y: number; w: number; h: number }, name: string, valign: "top" | "middle" = "top") {
  slide.addText(slideRuns(paras, scale), { ...box, margin: 0, valign, isTextBox: true, fit: "none", objectName: name, autoFit: false });
}

const eyebrowPara = (text: string, size: number, color: string): SlidePara => ({ text, size, line: 1, color, bold: true, caps: true, tracking: 0.14 });

async function buildSlides(guide: Guide, painter: Painter, when: string, qr: Picture[]) {
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE";
  pres.title = `${guide.title}: training slides`;
  pres.company = "Satisfy Food Rescue";
  pres.theme = { headFontFace: "Montserrat", bodyFontFace: "Montserrat" };

  const png = (pic: Picture) => `image/${pic.type === "jpg" ? "jpeg" : "png"};base64,${pic.data.toString("base64")}`;
  const band = await painter.band(1280, 96);
  const waves = await painter.waves(422, 40);
  const logo = await painter.logo(200);
  const photo = await painter.photo(guide, 441, 528);
  const appIcon = await painter.appIcon(250);

  // The frames each slide sits in: teal for the cover, part and closing
  // slides; white with the screenshot's panel for the steps.
  pres.defineSlideMaster({ title: "Satisfy dark", background: { color: hex(C.teal) }, objects: [{ image: { x: 0, y: H - 1, w: W, h: 1, data: png(band) } }] });
  pres.defineSlideMaster({
    title: "Satisfy steps",
    background: { color: "FFFFFF" },
    objects: [
      { rect: { x: W - 4.9, y: 0, w: 4.9, h: H, fill: { color: hex(C.tealTintSoft) }, line: { color: hex(C.tealTintSoft), width: 0 } } },
      { image: { x: 0, y: H - 0.71, w: 4.4, h: (4.4 * waves.h) / waves.w, data: png(waves) } },
    ],
    slideNumber: { x: 0.8, y: H - 0.3, w: 1, h: 0.24, fontFace: "Montserrat", fontSize: 10, color: hex(C.inkSoft), bold: true },
  });
  pres.defineSlideMaster({
    title: "Satisfy plain",
    background: { color: "FFFFFF" },
    objects: [{ image: { x: 0, y: H - 0.71, w: 4.4, h: (4.4 * waves.h) / waves.w, data: png(waves) } }],
  });

  // Cover
  {
    const slide = pres.addSlide({ masterName: "Satisfy dark" });
    const paras: SlidePara[] = [
      eyebrowPara(guide.audience, 13, C.tealOn),
      { text: guide.title, size: 46, line: 0.92, color: "#ffffff", bold: true, before: 8 },
      { text: `${guide.subtitle}.`, size: 21, line: 1.15, color: over(C.teal, 0.88), before: 16 },
      { text: when, size: 13, line: 1, color: over(C.teal, 0.75), bold: true, before: 16 },
    ];
    const logoH = 1.5;
    const textH = await painter.measure(paras, 6.4, 1);
    const top = 0.6 + (H - 1 - 0.6 - (logoH + 0.5 + textH)) / 2;
    slide.addImage({ data: png(logo), x: 0.8, y: top, h: logoH, w: (logoH * logo.w) / logo.h, altText: "Satisfy Food Rescue" });
    addText(slide, paras, 1, { x: 0.8, y: top + logoH + 0.5, w: 6.4, h: textH + 0.15 }, "Cover text");
    slide.addImage({ data: png(photo), x: W - 0.8 - 4.6, y: 0.6, w: 4.6, h: 5.5, altText: "Satisfy volunteers at work" });
  }

  // Welcome
  {
    const slide = pres.addSlide({ masterName: "Satisfy plain" });
    const w = guide.welcome;
    const paras: SlidePara[] = [
      eyebrowPara("Welcome", 13, C.teal),
      { text: w.title, size: 34, line: 0.92, color: C.ink, bold: true, before: 8 },
      ...(w.body ?? []).slice(0, 4).map((b) => ({ text: b, size: 19, line: 1.19, color: C.ink, before: 14 })),
    ];
    const fit = await fitScale(painter, paras, 11.7, 5.9);
    addText(slide, paras, fit.scale, { x: 0.8, y: 0.65, w: 11.7, h: fit.height + 0.2 }, "Welcome text");
  }

  for (const [i, s] of guide.sections.entries()) {
    const part = pres.addSlide({ masterName: "Satisfy dark" });
    part.addText(String(i + 1), { x: W - 0.8 - 3, y: 0.3, w: 3, h: 2, margin: 0, align: "right", valign: "top", fontFace: "Montserrat", fontSize: 120, bold: true, color: hex(over(C.teal, 0.14)), isTextBox: true, objectName: "Part number" });
    const paras: SlidePara[] = [
      eyebrowPara(`Part ${i + 1} of ${guide.sections.length}`, 13, C.tealOn),
      { text: s.title, size: 46, line: 0.92, color: "#ffffff", bold: true, before: 10 },
      { text: s.summary, size: 22, line: 1.15, color: over(C.teal, 0.88), before: 18 },
    ];
    const h = await painter.measure(paras, 10.5, 1);
    addText(part, paras, 1, { x: 0.8, y: 0.6 + (H - 1.2 - 0.6 - h) / 2, w: 10.5, h: h + 0.15 }, "Part title");

    for (const p of s.pages) {
      if (p.notOnSlides) continue;
      const slide = pres.addSlide({ masterName: "Satisfy steps" });
      const paras: SlidePara[] = [
        eyebrowPara(s.title, 13, C.teal),
        { text: p.title, size: 34, line: 0.92, color: C.ink, bold: true, before: 8 },
        ...(p.intro ? [{ text: p.intro, size: 17, line: 1.15, color: C.inkSoft, strong: C.ink, before: 10 }] : []),
        ...(p.steps ?? []).map((t, k) => ({ text: t, size: 20, line: 1.13, color: C.ink, number: true, before: k === 0 ? 24 : 14 })),
        ...(p.body ?? []).map((t) => ({ text: t, size: 19, line: 1.19, color: C.ink, before: 14 })),
      ];
      const note = p.tip ? { label: "Good to know", text: p.tip, fill: C.greenTint, color: C.greenText } : p.app ? { label: "In the phone app", text: p.app, fill: C.skyTint, color: C.skyText } : undefined;
      const noteParas: SlidePara[] = note
        ? [eyebrowPara(note.label, 10.5, note.color), { text: note.text, size: 15, line: 1.15, color: C.ink, before: 3 }]
        : [];
      // Shrink a slide with more words than room until it fits above the footer.
      let scale = 1;
      let textH = 0;
      let noteH = 0;
      for (;;) {
        textH = await painter.measure(paras, 7.1, scale);
        noteH = note ? (await painter.measure(noteParas, 7.1 - 0.4, scale)) + 0.28 : 0;
        if (textH + (note ? 0.3 + noteH : 0) <= 5.9 || scale <= 0.72) break;
        scale -= 0.02;
      }
      if (scale < 1) console.log(`  slide "${parts(p.title).map((x) => x.text).join("")}" scaled to ${Math.round(scale * 100)}%`);
      addText(slide, paras, scale, { x: 0.8, y: 0.65, w: 7.1, h: textH + 0.1 }, "Steps");
      if (note) {
        slide.addText(slideRuns(noteParas, scale), {
          shape: pres.ShapeType.roundRect,
          rectRadius: 0.14,
          x: 0.8,
          y: 0.65 + textH + 0.3,
          w: 7.1,
          h: noteH,
          fill: { color: hex(note.fill) },
          line: { color: hex(note.fill), width: 0 },
          margin: [10, 14, 10, 14],
          valign: "top",
          objectName: note.label,
        });
      }
      await stage(slide, painter, p, appIcon, qr, png, pres);
    }
  }

  // Closing: where to get help
  {
    const slide = pres.addSlide({ masterName: "Satisfy dark" });
    const h = guide.help;
    const paras: SlidePara[] = [
      { text: h.title, size: 46, line: 0.92, color: "#ffffff", bold: true },
      ...(h.body ?? []).map((b) => ({ text: b, size: 22, line: 1.15, color: over(C.teal, 0.88), strong: "#ffffff", before: 18 })),
    ];
    const fit = await fitScale(painter, paras, 10.5, 4.7);
    addText(slide, paras, fit.scale, { x: 0.8, y: 0.6 + (H - 1.2 - 0.6 - fit.height) / 2, w: 10.5, h: fit.height + 0.15 }, "Help");
  }

  // Two fixes to what pptxgenjs writes, in each slide's XML.
  const buffer = (await pres.write({ outputType: "nodebuffer" })) as Buffer;
  const zip = await JSZip.loadAsync(buffer);
  for (const name of Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))) {
    let xml = await zip.file(name)!.async("string");
    // pptxgenjs gives every run of a paragraph its own paragraph properties,
    // and the last one ("no number") wins in Google Slides. A paragraph has
    // one, before its first run: keep that.
    xml = xml.replace(/<a:p>([\s\S]*?)<\/a:p>/g, (_, inner: string) => {
      let seen = false;
      return `<a:p>${inner.replace(/<a:pPr\b[^>]*\/>|<a:pPr\b[^>]*>[\s\S]*?<\/a:pPr>/g, (pPr) => (seen ? "" : ((seen = true), pPr)))}</a:p>`;
    });
    // Step numbers in bold orange-brown, like the markers on the screenshots.
    // A number otherwise takes the weight of its step's first word.
    xml = xml.replaceAll('<a:buSzPct val="100000"/><a:buFont typeface="+mj-lt"/><a:buAutoNum', `<a:buClr><a:srgbClr val="${hex(C.orangeText)}"/></a:buClr><a:buSzPct val="100000"/><a:buFont typeface="Montserrat Bold"/><a:buAutoNum`);
    zip.file(name, xml);
  }
  // Written back as pptxgenjs wrote it, folder entries and all: Google Drive
  // refused to convert the deck when they were taken out.
  const file = path.join(OUT, "satisfy-volunteer-training-slides.pptx");
  writeFileSync(file, await zip.generateAsync({ type: "nodebuffer" }));
  console.log("editable/satisfy-volunteer-training-slides.pptx");
}

async function fitScale(painter: Painter, paras: SlidePara[], width: number, room: number) {
  let scale = 1;
  let height = await painter.measure(paras, width, scale);
  while (height > room && scale > 0.72) {
    scale -= 0.02;
    height = await painter.measure(paras, width, scale);
  }
  return { scale, height };
}

/** The right-hand panel: the phone screenshot, the app icon or the QR codes. */
async function stage(slide: PptxGenJS.Slide, painter: Painter, p: GuidePage, appIcon: Picture, qr: Picture[], png: (pic: Picture) => string, pres: PptxGenJS) {
  const centre = W - 4.9 / 2;
  if (p.shot) {
    const pic = await painter.phone(p.shot, C.tealTintSoft);
    const h = 6.7;
    const w = (h * pic.w) / pic.h;
    slide.addImage({ data: png(pic), x: centre - w / 2, y: (H - h) / 2, w, h, altText: "Screenshot of the screen with numbered markers" });
  } else if (p.picture === "app-icon.png") {
    slide.addImage({ data: png(appIcon), x: centre - 1.3, y: H / 2 - 1.3, w: 2.6, h: 2.6, altText: "The Satisfy Volunteers app icon" });
  } else if (p.picture === "app-qr") {
    const cardH = 1.78;
    const top = (H - (3 * cardH + 2 * 0.18)) / 2;
    QR_CODES.forEach((c, i) => {
      const y = top + i * (cardH + 0.18);
      const x = centre - 1.7;
      slide.addShape(pres.ShapeType.roundRect, { x, y, w: 3.4, h: cardH, rectRadius: 0.16, fill: { color: "FFFFFF" }, line: { color: hex(C.border), width: 1 }, objectName: `${c.title} card` });
      slide.addImage({ data: png(qr[i]!), x: x + 0.14, y: y + 0.14, w: 1.5, h: 1.5, altText: `QR code for ${c.sub}` });
      slide.addText(
        [
          { text: c.title, options: { fontFace: "Montserrat", fontSize: 17, bold: true, color: hex(C.ink), breakLine: true } },
          { text: c.sub, options: { fontFace: "Montserrat", fontSize: 12.5, color: hex(C.inkSoft) } },
        ],
        { x: x + 1.84, y, w: 3.4 - 1.84 - 0.1, h: cardH, margin: 0, valign: "middle", isTextBox: true, objectName: `${c.title} label` },
      );
    });
  }
}

// ---------------------------------------------------------------------------

async function main() {
  mkdirSync(WORK, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const when = `Updated ${new Date().toLocaleDateString("en-NZ", { month: "long", year: "numeric", timeZone: "Pacific/Auckland" })}`;
  const qr: Picture[] = await Promise.all(
    QR_CODES.map(async (c) => ({
      data: await QRCode.toBuffer(c.url, { type: "png", width: 480, margin: 0, errorCorrectionLevel: "M", color: { dark: C.ink, light: "#ffffff" } }),
      w: 480,
      h: 480,
      type: "png" as const,
    })),
  );
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ deviceScaleFactor: 2 });
    const painter = new Painter(await context.newPage());
    await buildDoc(volunteerGuide, painter, when, qr);
    await buildDoc(coordinatorGuide, painter, when, qr);
    await buildSlides(volunteerGuide, painter, when, qr);
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
