// Every screenshot in the guides: who is signed in, where, what is done to
// the screen first, and what its numbered markers point at. The numbers match
// the steps on the guide page that shows it (content/*.ts). Shots run in this
// order, and some build on earlier ones (Jess signs her agreements before her
// training opens), so add new ones where their story fits.
import type { Locator, Page } from "playwright";
import { EMAILS, scrollTo, signInLink, sql, type Mark, type Size } from "./capture";

export type Persona = "phillipa" | "margaret" | "tony" | "jess" | "emma" | "dave" | "kim" | "ravi";

export type Shot = {
  id: string;
  /** Who is signed in; null for the signed-out pages. */
  as: Persona | null;
  size?: Size;
  /** Where to open, or nothing to stay on the page the last shot left. */
  go?: string | (() => Promise<string>);
  /** Sets the screen up and returns the markers to draw. */
  act?: (page: Page) => Promise<Mark[] | void>;
  /** Sign this person out afterwards, so the next shot signs in afresh. */
  signOutAfter?: boolean;
};

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }).first();
const link = (page: Page, name: string | RegExp) => page.getByRole("link", { name, exact: typeof name === "string" }).first();
const text = (page: Page, t: string | RegExp) => page.getByText(t, { exact: typeof t === "string" }).first();
const tabBar = (page: Page) => page.getByRole("navigation").filter({ has: page.getByRole("link", { name: "Home" }) }).last();
const tab = (page: Page, name: string) => tabBar(page).getByRole("link", { name: new RegExp(`^${name}\\b`) }).first();
/** The card or row a piece of text sits in. */
const box = (page: Page, t: string | RegExp, tag = "li, article, section, [data-slot=card], a") =>
  page.locator(tag).filter({ has: page.getByText(t, { exact: typeof t === "string" }) }).last();

async function settleShort(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(300);
}

/** The coming Monday to Friday, as YYYY-MM-DD, for marking away. */
function nextWeek(): [string, string] {
  const nz = new Date(new Date().toLocaleString("en-US", { timeZone: "Pacific/Auckland" }));
  const day = nz.getDay();
  const monday = new Date(nz);
  monday.setDate(nz.getDate() + ((8 - day) % 7 || 7));
  const friday = new Date(monday);
  friday.setDate(monday.getDate() + 4);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return [iso(monday), iso(friday)];
}

/** Picks a day in the app's date picker (a button that opens a calendar). */
async function pickDate(page: Page, trigger: Locator, iso: string) {
  await trigger.click();
  const date = new Date(`${iso}T12:00:00`);
  const month = date.toLocaleString("en-US", { month: "long" });
  const day = page.getByRole("button", { name: new RegExp(`${month} ${date.getDate()}(st|nd|rd|th)?, ${date.getFullYear()}`) });
  if (!(await day.isVisible())) await page.getByRole("button", { name: /next month/i }).click();
  await day.click();
  await page.waitForTimeout(200);
}

export const shots: Shot[] = [
  // ---- Coordinators (Phillipa, at a computer) -----------------------------
  // First, while the demo is untouched by the volunteer shots below.
  {
    id: "c-today",
    as: "phillipa",
    size: "desktop",
    go: "/admin",
    act: async (page) => [
      { at: page.locator("aside, [data-slot=sidebar]").first(), n: 1, pad: 0, badge: "right" },
      { at: page.locator("section").filter({ hasText: /need cover/ }).first(), n: 2 },
      { at: link(page, "Open the roster"), n: 3, badge: "right" },
    ],
  },
  {
    id: "c-gaps",
    as: "phillipa",
    size: "desktop",
    go: "/admin",
    act: async (page) => {
      // From "Today's roster", so nothing is cut off at the top.
      await scrollTo(page, page.getByRole("heading", { name: "Today's roster" }), "start", 24);
      return [{ at: page.locator("a[href^='/admin/roster/']").filter({ hasText: /away/ }).first(), n: 1 }];
    },
  },
  {
    id: "c-find-cover",
    as: "phillipa",
    size: "desktop",
    go: "/admin",
    act: async (page) => {
      const gap = page.locator("a[href^='/admin/roster/']").filter({ hasText: /away/ }).first();
      await page.goto(new URL((await gap.getAttribute("href"))!, page.url()).toString());
      await settleShort(page);
      const panel = page.locator("aside[aria-labelledby=add-h]");
      return [
        { at: text(page, "Released from this shift").locator("xpath=.."), n: 1 },
        { at: panel, n: 2, badge: "top" },
        { at: panel.getByRole("button", { name: "Add" }).first(), n: 3, badge: "right" },
      ];
    },
  },
  {
    id: "c-roster",
    as: "phillipa",
    size: "desktop",
    go: "/admin/roster",
    act: async (page) => [
      { at: page.getByRole("link", { name: "Previous week" }).locator("xpath=.."), n: 1 },
      { at: page.getByRole("navigation", { name: "Roster view" }), n: 2 },
      { at: page.getByRole("link", { name: /New shift/ }).or(button(page, /New shift/)).first(), n: 3 },
      { at: page.getByRole("link", { name: /Bulk schedule/ }).first(), n: 4, badge: "right" },
    ],
  },
  {
    id: "c-applications",
    as: "phillipa",
    size: "desktop",
    go: "/admin/applications",
    act: async (page) => {
      const card = page.locator("article, li, section").filter({ has: button(page, /^Approve/) }).first();
      await scrollTo(page, card, "start", 24);
      return [
        { at: card.getByRole("button", { name: /^Approve/ }), n: 1, badge: "top" },
        { at: card.getByRole("button", { name: "Waiting list" }), n: 2, badge: "top" },
        { at: card.getByRole("button", { name: "Decline" }), n: 3, badge: "top" },
      ];
    },
  },
  {
    id: "c-volunteers",
    as: "phillipa",
    size: "desktop",
    go: "/admin/volunteers",
    act: async (page) => [
      { at: page.getByRole("searchbox").or(page.getByPlaceholder(/search|name/i)).first(), n: 1 },
      { at: page.locator("main tbody tr").first(), n: 2 },
    ],
  },
  {
    id: "c-volunteer",
    as: "phillipa",
    size: "desktop",
    go: "/admin/volunteers",
    act: async (page) => {
      const href = await page.locator("a[href^='/admin/volunteers/']").filter({ hasText: "Jess Moorhouse" }).first().getAttribute("href");
      await page.goto(new URL(href!, page.url()).toString());
      await settleShort(page);
      return [
        { at: page.locator("section, div").filter({ has: text(page, /initial visit/i) }).filter({ has: page.getByRole("button", { name: /initial visit/i }).or(page.getByRole("link", { name: /initial visit/i })) }).last(), n: 1 },
        { at: page.locator("section").filter({ has: page.getByRole("heading", { name: "Induction" }) }).first(), n: 2 },
        { at: page.locator("section").filter({ has: page.getByRole("heading", { name: "Contact and availability" }) }).first(), n: 3, badge: "right" },
      ];
    },
  },
  {
    id: "c-volunteer-training",
    as: "phillipa",
    size: "desktop",
    act: async (page) => {
      await scrollTo(page, page.getByRole("heading", { name: "Training record" }), "start", 24);
      return [
        { at: page.getByRole("button", { name: "Mark complete" }).first(), n: 1, badge: "right" },
        { at: page.locator("section").filter({ has: page.getByRole("heading", { name: "Roles" }) }).first(), n: 2, badge: "right" },
      ];
    },
  },
  {
    id: "c-induction",
    as: "phillipa",
    size: "tall",
    go: "/admin/induction",
    act: async (page) => {
      const row = page.locator("tr, li").filter({ has: button(page, /Record (new )?check/) }).first();
      await scrollTo(page, page.locator("main section").first(), "start", 24);
      return [
        { at: page.locator("main").getByRole("link", { name: /^Needs something/ }).or(page.locator("main").getByRole("button", { name: /^Needs something/ })).first(), n: 1 },
        { at: row.getByRole("button", { name: /Record (new )?check/ }), n: 2, badge: "right" },
      ];
    },
  },
  {
    id: "c-record-check",
    as: "phillipa",
    size: "tall",
    go: "/admin/induction",
    act: async (page) => {
      await scrollTo(page, page.locator("main section").first(), "start", 24);
      await page.locator("tr, li").getByRole("button", { name: /Record (new )?check/ }).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      return [
        { at: dialog.locator("button[aria-haspopup=dialog], input[type=date]").first(), n: 1 },
        { at: dialog.getByRole("button", { name: "Record check" }), n: 2, badge: "top" },
      ];
    },
  },
  {
    id: "c-training",
    as: "phillipa",
    size: "desktop",
    go: "/admin/training",
    act: async (page) => [
      { at: page.getByRole("tablist").first(), n: 1 },
      { at: page.locator("a[href*='tab=people']").filter({ hasText: /overdue/ }).first(), n: 2, badge: "right" },
    ],
  },
  {
    id: "c-sessions",
    as: "phillipa",
    size: "desktop",
    go: "/admin/training?tab=sessions",
    act: async (page) => [
      { at: page.getByRole("button", { name: /session/i }).or(page.getByRole("link", { name: /Add a session|New session|Schedule/i })).first(), n: 1 },
      { at: page.locator("a[href^='/admin/training/sessions/']").first(), n: 2 },
    ],
  },
  {
    id: "c-harvests",
    as: "phillipa",
    size: "desktop",
    go: "/admin/harvests",
    act: async (page) => [
      { at: link(page, /Plan a harvest/), n: 1, badge: "right" },
      { at: page.locator("a").filter({ hasText: "Rhubarb harvest" }).first(), n: 2 },
    ],
  },
  {
    id: "c-harvest",
    as: "phillipa",
    size: "desktop",
    go: "/admin/harvests",
    act: async (page) => {
      const href = await page.locator("a").filter({ hasText: "Lemon and grapefruit picking" }).first().getAttribute("href");
      await page.goto(new URL(href!, page.url()).toString());
      await settleShort(page);
      return [
        { at: page.locator("#harvest-lead").locator("xpath=ancestor::div[2]"), n: 1 },
        { at: text(page, "Site induction").locator("xpath=.."), n: 2, badge: "top" },
        { at: page.getByRole("link", { name: /Message crew/ }).or(button(page, /Message crew/)).first(), n: 3, badge: "right" },
      ];
    },
  },
  {
    id: "c-announcement",
    as: "phillipa",
    size: "tall",
    go: "/admin/announcements",
    act: async (page) => {
      await scrollTo(page, page.locator("main form").first(), "start", 24);
      await page.getByLabel("Subject").fill("Warehouse closed on Friday");
      await page.getByLabel("Message").fill("The warehouse is closed this Friday for a deep clean, so there is no sorting shift. See you next week.");
      return [
        { at: page.locator("fieldset, div").filter({ has: text(page, "Who it goes to") }).filter({ has: text(page, "A shift type") }).last(), n: 1 },
        { at: page.getByLabel("Message"), n: 2 },
        { at: button(page, "Review and send"), n: 3 },
      ];
    },
  },
  {
    id: "c-absences",
    as: "phillipa",
    size: "desktop",
    go: "/admin/absences",
    act: async (page) => [{ at: page.locator("main a[href^='/admin/roster/']").filter({ hasText: "Needs cover" }).first(), n: 1 }],
  },
  {
    id: "c-absence-record",
    as: "phillipa",
    size: "desktop",
    go: "/admin/absences",
    act: async (page) => {
      const form = page.locator("section[aria-labelledby=rec-h]");
      await scrollTo(page, form, "end", -24);
      await page.locator("#ab-vol").click();
      await page.getByRole("option", { name: "Colin Baxter" }).click();
      await scrollTo(page, form, "end", -24);
      return [
        { at: page.locator("#ab-vol").locator("xpath=.."), n: 1 },
        { at: page.locator("#ab-start").locator("xpath=.."), n: 2 },
        { at: page.locator("#ab-reason").locator("xpath=.."), n: 3 },
        { at: form.getByRole("button", { name: "Record absence" }), n: 4 },
      ];
    },
  },
  {
    id: "c-resources",
    as: "phillipa",
    size: "tall",
    go: "/admin/resources",
    act: async (page) => {
      await button(page, /Add a resource/).click();
      const dialog = page.locator("form").filter({ has: page.getByLabel("Title") }).first();
      await dialog.waitFor();
      await scrollTo(page, dialog, "start", 24);
      await dialog.locator("label").filter({ hasText: /Guides and videos/ }).first().click().catch(() => {});
      await dialog.getByLabel("Title").fill("How to use the volunteer app");
      await dialog.getByLabel("Summary").fill("A step-by-step guide with pictures, to read or print.");
      await dialog.getByLabel("Link").fill("https://drive.google.com/file/d/your-file/view");
      return [
        { at: dialog.locator("label").filter({ hasText: /Guides and videos/ }).first(), n: 1 },
        { at: dialog.getByLabel("Link"), n: 2 },
        { at: dialog.getByRole("button", { name: /Add|Save/ }).last(), n: 3 },
      ];
    },
  },
  {
    id: "c-coordinators",
    as: "phillipa",
    size: "desktop",
    go: "/admin/coordinators",
    act: async (page) => [
      { at: button(page, /Add coordinator/), n: 1, badge: "right" },
      { at: text(page, "Global coordinator"), n: 2 },
    ],
  },
  {
    id: "c-outbox",
    as: "phillipa",
    size: "desktop",
    go: "/admin/outbox",
  },
  {
    id: "s-whos-on",
    as: "kim",
    go: "/app/roster",
    act: async (page) => {
      const mine = page.locator("section[aria-labelledby=mine-h]");
      await scrollTo(page, mine, "start", 90);
      return [
        { at: mine, n: 1 },
        { at: page.locator("div, a").filter({ hasText: /^Warehouse sorting/ }).filter({ hasText: /You · supervisor/ }).first(), n: 2 },
      ];
    },
  },

  // ---- Signed out ---------------------------------------------------------
  {
    id: "v-front",
    as: null,
    go: "/",
    act: async (page) => [
      { at: link(page, "Sign up to volunteer"), n: 1 },
      { at: link(page, "I already volunteer"), n: 2 },
    ],
  },
  // The volunteer form, filled in by a made-up person, then sent. The
  // pages follow each other down the one form.
  {
    id: "v-signup",
    as: null,
    go: "/sign-up",
    act: async (page) => {
      await page.getByLabel("First name").fill("Grace");
      await page.getByLabel("Last name").fill("Wilson");
      await page.getByLabel("Email").fill("grace.wilson@example.nz");
      await page.getByLabel("Mobile").fill("027 555 0142");
      await page.getByLabel("Street address").fill("12 Kowhai Street");
      await page.getByLabel("Suburb or town").fill("Rangiora");
      await page.getByLabel("Postcode").fill("7400");
      await page.evaluate(() => window.scrollTo(0, 0));
      return [
        { at: link(page, "Use the Harvest only form").locator("xpath=.."), n: 1 },
        { at: page.locator("fieldset").filter({ hasText: "About you" }), n: 2 },
      ];
    },
  },
  {
    id: "v-signup-help",
    as: null,
    act: async (page) => {
      const help = page.locator("fieldset").filter({ hasText: "How you would like to help" });
      await help.locator("label").filter({ hasText: /sorting/i }).first().click();
      await page.getByLabel("Usual availability").fill("Tuesday mornings, and some Saturdays");
      await scrollTo(page, help, "start", 16);
      return [{ at: help, n: 1 }];
    },
  },
  {
    id: "v-signup-send",
    as: null,
    act: async (page) => {
      await page.getByLabel("Their name").fill("Tom Wilson");
      await page.getByLabel("Their phone").fill("027 555 0198");
      const privacy = page.locator("label").filter({ hasText: "privacy policy" });
      await privacy.click();
      const emergency = page.locator("fieldset").filter({ hasText: "Emergency contact" });
      await scrollTo(page, emergency, "start", 16);
      return [
        { at: emergency, n: 1 },
        { at: privacy, n: 2 },
        { at: button(page, "Send my application"), n: 3 },
      ];
    },
  },
  {
    id: "v-signup-sent",
    as: null,
    act: async (page) => {
      await button(page, "Send my application").click();
      await page.getByRole("heading", { name: "Thanks, Grace" }).waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      return [];
    },
  },
  {
    id: "v-signup-harvest",
    as: null,
    go: "/sign-up/harvest",
    act: async (page) => [
      { at: page.getByRole("heading", { name: "Harvest only sign-up" }).locator("xpath=following-sibling::p[1]"), n: 1 },
      { at: link(page, "Use the volunteer form").locator("xpath=.."), n: 2 },
    ],
  },
  {
    id: "v-sign-in",
    as: null,
    go: "/sign-in",
    act: async (page) => [
      { at: page.getByLabel("Email", { exact: true }), n: 1 },
      { at: page.getByLabel("Password", { exact: true }), n: 2 },
      { at: button(page, "Sign in"), n: 3 },
    ],
  },
  {
    id: "v-sign-in-other",
    as: null,
    go: "/sign-in",
    act: async (page) => {
      const google = page.getByText("Continue with Google");
      await scrollTo(page, google, "center");
      return [
        { at: page.locator("div").filter({ has: google }).filter({ has: page.getByText(/passkey/) }).last(), n: 1 },
        { at: link(page, /Set up your password/), n: 2 },
      ];
    },
  },
  {
    id: "v-set-up-password",
    as: null,
    go: "/forgot-password?first=1",
    act: async (page) => {
      await page.getByLabel(/email/i).first().fill(EMAILS.margaret);
      return [
        { at: page.getByLabel(/email/i).first(), n: 1 },
        { at: page.getByRole("button").filter({ hasText: /link|send|email/i }).first(), n: 2 },
      ];
    },
  },
  {
    id: "v-welcome",
    as: null,
    go: () => signInLink(EMAILS.jess, "INVITE"),
    act: async (page) => {
      const fields = page.locator("input[type=password]");
      await fields.nth(0).fill("Rhubarb-crumble-42");
      if ((await fields.count()) > 1) await fields.nth(1).fill("Rhubarb-crumble-42");
      return [
        { at: fields.first(), n: 1 },
        { at: button(page, "Set password and sign in"), n: 2 },
      ];
    },
  },
  {
    id: "v-forgot",
    as: null,
    go: "/sign-in",
    act: async (page) => [{ at: link(page, /Forgot/), n: 1 }],
  },

  // ---- Finding your way around (Margaret, a regular) -----------------------
  {
    id: "v-home",
    as: "margaret",
    go: "/app",
    act: async (page) => [
      { at: page.locator("section, div").filter({ has: text(page, /^Next shift/i) }).filter({ has: page.getByRole("link") }).last(), n: 1 },
      { at: tabBar(page), n: 2, pad: 2 },
    ],
  },
  {
    id: "v-home-more",
    as: "margaret",
    go: "/app",
    act: async (page) => {
      await scrollTo(page, link(page, /Mark me away/), "center");
      return [
        { at: link(page, /Mark me away/), n: 1 },
        { at: link(page, /need cover/), n: 2 },
      ];
    },
  },
  {
    id: "v-me",
    as: "margaret",
    go: "/app/profile",
    act: async (page) => [
      { at: tab(page, "Me"), n: 1 },
      { at: page.getByRole("link", { name: /regular slot/i }).first().locator("xpath=ancestor::*[self::ul or self::nav][1]"), n: 2 },
    ],
  },

  // ---- Induction (Jess, approved two days ago) ----------------------------
  {
    id: "v-induction-start",
    as: "jess",
    go: "/app",
    act: async (page) => [{ at: link(page, "Start my induction"), n: 1 }],
  },
  {
    id: "v-induction-moj",
    as: "jess",
    go: "/app/induction",
    act: async (page) => {
      await scrollTo(page, text(page, "Ministry of Justice check"), "start", 16);
      return [
        { at: link(page, /justice\.govt\.nz/), n: 1, pad: 4 },
        { at: text(page, /forward it to/), n: 2, pad: 4 },
      ];
    },
  },
  {
    id: "v-induction-help",
    as: "jess",
    go: "/app/induction",
    act: async (page) => {
      await scrollTo(page, text(page, /No computer, printer or scanner/), "center");
      return [{ at: page.locator("div").filter({ has: text(page, /No computer, printer or scanner/) }).filter({ has: page.getByRole("link", { name: /Ask for a hand/ }) }).last(), n: 1 }];
    },
  },
  {
    id: "v-induction-read",
    as: "jess",
    go: "/app/induction",
    act: async (page) => {
      await scrollTo(page, text(page, "Read and sign"), "start", 16);
      return [{ at: page.locator("details").first(), n: 1 }];
    },
  },
  {
    id: "v-induction-sign",
    as: "jess",
    go: "/app/induction",
    act: async (page) => {
      const boxes = page.getByRole("checkbox");
      for (let i = 0; i < 3; i++) await boxes.nth(i).check();
      await scrollTo(page, text(page, /^Confirm and sign,/), "start", 16);
      return [
        { at: page.locator("label").filter({ has: boxes.nth(0) }).first(), n: 1, badge: "left" },
        { at: button(page, "Confirm and sign"), n: 2 },
      ];
    },
  },
  {
    id: "v-induction-photos",
    as: "jess",
    act: async (page) => {
      await button(page, "Confirm and sign").click();
      await page.waitForTimeout(1500);
      await page.goto(page.url());
      await page.locator("label").filter({ hasText: /^Yes$/ }).first().click();
      await page.locator("label").filter({ hasText: /^Yes$/ }).nth(1).click();
      await scrollTo(page, text(page, "Photos and video"), "start", 16);
      const question = (q: string) => page.locator("div, fieldset").filter({ has: text(page, q) }).filter({ has: page.locator("label").filter({ hasText: /^No$/ }) }).last();
      return [
        { at: question("Are you happy to appear in photos?"), n: 1 },
        { at: question("Are you happy to appear in videos?"), n: 2 },
        { at: button(page, "Save my answers"), n: 3 },
      ];
    },
  },

  // ---- Training -----------------------------------------------------------
  {
    id: "v-training",
    as: "margaret",
    go: "/app/training",
    act: async (page) => {
      await scrollTo(page, text(page, "Food Safety and Hygiene"), "center");
      return [
        { at: box(page, "Manual Handling", "li, article"), n: 1 },
        { at: box(page, "Food Safety and Hygiene", "li, article"), n: 2 },
      ];
    },
  },
  {
    id: "v-training-overdue",
    as: "tony",
    go: "/app",
    act: async (page) => {
      const alert = page.locator("a").filter({ hasText: /refresher is overdue/ }).first();
      await scrollTo(page, alert, "center");
      return [{ at: alert, n: 1 }];
    },
  },
  {
    id: "v-module-read",
    as: "tony",
    go: "/app/training/MANUAL_HANDLING",
    act: async (page) => [
      { at: text(page, "Overdue"), n: 1 },
      { at: page.locator("section[aria-label=Read] li").first(), n: 2, badge: "right" },
    ],
  },
  {
    id: "v-module-confirm",
    as: "tony",
    go: "/app/training/MANUAL_HANDLING",
    act: async (page) => {
      await page.mouse.wheel(0, 20000);
      await page.waitForTimeout(400);
      const links = page.locator("section[aria-labelledby=watch-h] a");
      for (let i = 0; i < (await links.count()); i++) await links.nth(i).click({ modifiers: [] });
      await page.waitForTimeout(400);
      await page.getByRole("checkbox").check();
      await scrollTo(page, page.locator("section[aria-labelledby=watch-h]"), "start", 16);
      return [
        { at: page.locator("section[aria-labelledby=watch-h] li").first(), n: 1 },
        { at: page.locator("label").filter({ has: page.getByRole("checkbox") }), n: 2 },
        { at: button(page, "Record completion"), n: 3 },
      ];
    },
  },
  {
    id: "v-session",
    as: "jess",
    go: async () => {
      // The coordinator has seen Jess's Ministry of Justice check, so her
      // training is open and she can book her initial visit.
      const [jess] = await sql<{ id: string }>(`SELECT id FROM "Volunteer" WHERE email = $1`, [EMAILS.jess]);
      await sql(`INSERT INTO "MojCheck" (id, "volunteerId", "checkedOn") VALUES ('guide_moj_jess', $1, CURRENT_DATE - 3) ON CONFLICT DO NOTHING`, [jess.id]);
      return "/app/training";
    },
    act: async (page) => {
      await scrollTo(page, page.locator("#sessions"), "start", 8);
      const first = page.locator("#sessions li, #sessions article").first();
      return [
        { at: first, n: 1 },
        { at: first.getByRole("button", { name: /be there/ }), n: 2 },
      ];
    },
  },
  {
    id: "v-session-booked",
    as: "jess",
    act: async (page) => {
      await page.locator("#sessions").getByRole("button", { name: /be there/ }).first().click();
      await page.waitForTimeout(1500);
      await scrollTo(page, page.locator("#sessions"), "start", 8);
      return [{ at: page.locator("#sessions").getByText("You're booked in").first(), n: 1 }];
    },
  },

  // ---- Shifts (Margaret) ----------------------------------------------------
  {
    id: "v-shifts",
    as: "margaret",
    go: "/app/shifts",
    act: async (page) => {
      // Next week, so the picture is the same whatever day the capture runs:
      // no days folded away, nothing finished, and her regular slot near the
      // top. Scroll just enough to lift that card clear of the tab bar.
      await page.getByRole("link", { name: "Next week" }).first().click();
      await page.waitForURL(/week=/);
      const regular = page.locator("a").filter({ hasText: "Your regular slot" }).first();
      const card = (await regular.boundingBox())!;
      const bar = (await tabBar(page).boundingBox())!;
      const overlap = card.y + card.height + 16 - bar.y;
      if (overlap > 0) await page.evaluate((y) => window.scrollBy(0, y), overlap);
      return [
        { at: tab(page, "Shifts"), n: 1 },
        { at: regular, n: 2 },
        { at: page.getByRole("link", { name: /next week/i }).or(page.getByRole("button", { name: /next/i })).first(), n: 3, badge: "right" },
      ];
    },
  },
  {
    id: "v-shift-book",
    as: "margaret",
    go: "/app/shifts",
    act: async (page) => {
      // A sorting shift that is open to book: later in the week has none on
      // some days (the capture follows today), so look at next week then.
      const open = () => page.locator("a[href^='/app/shifts/']").filter({ hasText: "Warehouse sorting" }).filter({ hasNotText: /regular slot|Needs cover|Today|Finished|You were on/ }).first();
      if ((await open().count()) === 0) {
        await page.getByRole("link", { name: /next week/i }).first().click();
        await page.waitForURL(/week=/);
      }
      await page.goto(new URL((await open().getAttribute("href"))!, page.url()).toString());
      await scrollTo(page, button(page, "Book this shift"), "center");
      return [{ at: button(page, "Book this shift"), n: 1 }];
    },
  },
  {
    id: "v-shift-booked",
    as: "margaret",
    act: async (page) => {
      await button(page, "Book this shift").click();
      await text(page, "You're booked on").waitFor();
      await scrollTo(page, text(page, "You're booked on"), "center");
      return [
        { at: text(page, "You're booked on"), n: 1, badge: "right" },
        { at: button(page, "Cancel my booking"), n: 2 },
      ];
    },
  },
  {
    id: "v-shift-cancel",
    as: "margaret",
    act: async (page) => {
      await button(page, "Cancel my booking").click();
      const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog")).first();
      await dialog.waitFor();
      return [{ at: dialog.getByRole("button", { name: "Cancel booking" }), n: 1 }];
    },
  },
  {
    id: "v-cover",
    as: "margaret",
    go: "/app/gaps",
    act: async (page) => [
      { at: tab(page, "Cover"), n: 1 },
      { at: button(page, "I can cover this"), n: 2 },
    ],
  },
  {
    id: "v-last-minute",
    as: "margaret",
    go: "/app/profile",
    act: async (page) => {
      await scrollTo(page, text(page, "Send me last-minute cover requests"), "center");
      return [
        { at: page.locator("label, div").filter({ has: text(page, "Send me last-minute cover requests") }).filter({ has: page.getByRole("switch").or(page.getByRole("checkbox")) }).last(), n: 1 },
        { at: button(page, "Save changes"), n: 2 },
      ];
    },
  },

  // ---- Regular slot and away (Tony drives Wednesdays) -----------------------
  {
    id: "v-slot",
    as: "tony",
    go: "/app/slot",
    act: async (page) => [
      { at: page.locator("li").filter({ hasText: "Driver help: Rangiora / Kaiapoi" }).first(), n: 1 },
      { at: page.locator("form").getByRole("button", { name: "Mark me away" }), n: 2 },
    ],
  },
  {
    id: "v-away",
    as: "tony",
    go: "/app/slot",
    act: async (page) => {
      const [from, to] = nextWeek();
      await pickDate(page, page.locator("#away-start"), from);
      await pickDate(page, page.locator("#away-end"), to);
      await page.getByRole("radio", { name: "Holiday" }).check().catch(() => text(page, "Holiday").click());
      await scrollTo(page, text(page, "Mark me away").last(), "start", 16);
      return [
        { at: page.locator("div.grid").filter({ has: page.locator("#away-start") }).first(), n: 1 },
        { at: page.locator("fieldset").filter({ hasText: "Reason" }), n: 2 },
        { at: page.locator("form").getByRole("list").or(page.locator("form").getByText(/released|affected|will be/i)).first(), n: 3 },
        { at: page.locator("form").getByRole("button", { name: "Mark me away" }), n: 4 },
      ];
    },
  },
  {
    id: "v-away-done",
    as: "tony",
    act: async (page) => {
      await page.locator("form").getByRole("button", { name: "Mark me away" }).click();
      await page.waitForTimeout(1500);
      await page.goto(page.url());
      await scrollTo(page, text(page, "Upcoming absences"), "start", 16);
      return [
        { at: page.locator("li").filter({ hasText: /Holiday/ }).first(), n: 1 },
        { at: button(page, /Remove/), n: 2, badge: "right" },
      ];
    },
  },

  // ---- Harvests -------------------------------------------------------------
  {
    id: "v-harvest-join",
    as: "margaret",
    go: "/app/harvest",
    act: async (page) => {
      await scrollTo(page, text(page, "Join the harvest pool"), "start", 24);
      return [
        { at: button(page, "Count me in for harvests"), n: 1 },
        { at: page.locator("section").filter({ has: text(page, "Harvest training") }).first(), n: 2 },
      ];
    },
  },
  {
    id: "v-harvest-list",
    as: "ravi",
    go: "/app/harvest",
    act: async (page) => {
      await scrollTo(page, text(page, "Upcoming harvests"), "start", 16);
      return [{ at: page.locator("a").filter({ hasText: "Lemon and grapefruit picking" }).first(), n: 1 }];
    },
  },
  {
    id: "v-harvest-signup",
    as: "ravi",
    go: "/app/harvest",
    act: async (page) => {
      await page.locator("a").filter({ hasText: "Lemon and grapefruit picking" }).first().click();
      await page.waitForURL(/\/app\/shifts\/.+/);
      await page.getByRole("checkbox").check();
      await scrollTo(page, page.locator("#site-induction"), "start", 16);
      return [
        { at: page.locator("#site-induction"), n: 1 },
        { at: page.locator("label").filter({ has: page.getByRole("checkbox") }), n: 2 },
        { at: button(page, "Sign me up"), n: 3 },
      ];
    },
  },
  {
    id: "v-harvest-only",
    as: "emma",
    go: "/app",
    act: async (page) => [{ at: tabBar(page), n: 1, pad: 2 }],
  },
  {
    id: "v-harvest-lead",
    as: "emma",
    go: "/app",
    act: async (page) => {
      const card = page.locator("a").filter({ hasText: /You're leading/ }).first();
      await scrollTo(page, card, "center");
      return [{ at: card, n: 1 }];
    },
  },
  {
    id: "v-harvest-attendance",
    as: "emma",
    go: "/app",
    act: async (page) => {
      await page.locator("a").filter({ hasText: /You're leading/ }).first().click();
      await page.waitForURL(/\/app\/attendance\/.+/);
      const fiona = page.locator("li").filter({ hasText: "Fiona Grant" }).first();
      await scrollTo(page, fiona, "center");
      return [
        { at: fiona.getByRole("button", { name: "Sign in" }), n: 1, badge: "corner" },
        { at: fiona.getByRole("button", { name: "No-show" }), n: 2, badge: "right" },
        { at: fiona.getByRole("link", { name: /call/i }).or(fiona.locator("a[href^='tel:']")).first(), n: 3, badge: "right" },
      ];
    },
  },
  {
    id: "v-harvest-signed-in",
    as: "emma",
    act: async (page) => {
      const fiona = page.locator("li").filter({ hasText: "Fiona Grant" }).first();
      await fiona.getByRole("button", { name: "Sign in" }).click();
      await fiona.getByRole("button", { name: "Sign out" }).waitFor();
      await page.waitForTimeout(3500); // the toast goes
      await scrollTo(page, fiona, "center");
      return [
        { at: fiona.getByText("On site", { exact: true }), n: 1 },
        { at: fiona.getByRole("button", { name: "Sign out" }), n: 2, badge: "right" },
      ];
    },
  },

  // ---- Me ---------------------------------------------------------------------
  {
    id: "v-resources",
    as: "margaret",
    go: "/app/resources",
    act: async (page) => [{ at: page.locator("main a").nth(1), n: 1 }],
  },
  {
    id: "v-profile",
    as: "margaret",
    go: "/app/profile",
    act: async (page) => {
      await scrollTo(page, text(page, "Contact"), "start", 16);
      return [
        { at: page.getByLabel("Mobile"), n: 1 },
        { at: page.locator("section, fieldset, div").filter({ has: text(page, "Emergency contact") }).filter({ has: page.getByLabel("Phone") }).last(), n: 2 },
      ];
    },
  },
  {
    id: "v-roles",
    as: "margaret",
    go: "/app/profile",
    act: async (page) => {
      await button(page, "Ask to change my roles").click();
      await page.getByRole("textbox").first().waitFor();
      await page.getByRole("textbox").first().fill("I would like to try driver help on Fridays.");
      await scrollTo(page, text(page, "My roles"), "start", 16);
      return [
        { at: page.getByRole("textbox").first(), n: 1 },
        { at: page.getByRole("button", { name: /Send/ }).first(), n: 2 },
      ];
    },
  },
  {
    id: "v-security",
    as: "margaret",
    go: "/app/security",
    act: async (page) => {
      await scrollTo(page, text(page, "Password"), "start", 16);
      return [
        { at: page.getByLabel("Current password"), n: 1 },
        { at: page.getByLabel("New password"), n: 2 },
        { at: button(page, "Change password"), n: 3 },
      ];
    },
  },
];
