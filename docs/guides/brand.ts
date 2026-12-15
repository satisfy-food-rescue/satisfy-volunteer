// Brand pieces shared by build.ts (the PDFs) and build-editable.ts (the Word
// and PowerPoint files that become Google Docs and Slides), so every version
// of the guides has the same colours, graphics and QR codes.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BrandWaves, FoodIcon, Logo } from "@/components/brand/logo";
import { APP_STORE_URL, PLAY_STORE_URL, WEBSITE_URL } from "./content/settings";

export const DIR = __dirname;
export const ROOT = path.resolve(DIR, "../..");
export const SHOTS = path.join(DIR, "screenshots");

// Brand colours, as in src/app/globals.css.
export const C = {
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
export const LOGO_WHITE = svg(createElement(Logo, { tone: "white", className: "logo" }));
export const WAVES = svg(createElement(BrandWaves, { className: "waves" }));
export const FOOD = ["broccoli", "carrot", "apple"].map((kind) => svg(createElement(FoodIcon, { kind: kind as "broccoli", className: "food" }))).join("");

export const FONT_FACES = ["latin", "latin-ext"]
  .map((subset) => `@font-face { font-family: Montserrat; font-weight: 100 900; src: url("${pathToFileURL(path.join(DIR, `assets/fonts/montserrat-${subset}.woff2`))}") format("woff2"); ${subset === "latin" ? "" : "unicode-range: U+100-2BA, U+1E00-1EFF;"} }`)
  .join("\n");

/** The CSS the brand graphics need: their colours come from these variables. */
export const BRAND_VARS = `:root { --brand-green: ${C.green}; --brand-teal: ${C.teal}; --brand-orange: ${C.orange}; --brand-green-50: #80d190; --brand-green-75: #40bb6a; --brand-teal-90: #386983; --brand-orange-50: #f0ba84; }`;

/** Codes to scan with a phone's camera: the app in each store, and the website. */
export const QR_CODES = [
  { url: APP_STORE_URL, title: "iPhone", sub: "App Store" },
  { url: PLAY_STORE_URL, title: "Android", sub: "Google Play" },
  { url: WEBSITE_URL, title: "Website", sub: "Opens in your browser" },
];

/** A guide's cover photo, from the app's own photos. */
export function photoUrl(photo: string) {
  return pathToFileURL(path.join(ROOT, "src/assets/photos", `${photo}.webp`)).toString();
}
