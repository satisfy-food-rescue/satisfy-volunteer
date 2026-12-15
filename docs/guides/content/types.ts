// The shape of a guide: sections of pages, one task to a page. The same
// content makes the printable guide (A4) and the training slideshow (16:9).
//
// Text may use **bold** for the words on a button or screen, which is how
// readers find them. Step numbers match the numbered markers in the page's
// screenshot (shots.ts), so keep them in step.

export type GuidePage = {
  title: string;
  /** One or two sentences under the title: what this page is for. */
  intro?: string;
  /** Screenshot id in docs/guides/screenshots, without .jpg. */
  shot?: string;
  /** The screenshot's frame, when it differs from the guide's (a phone
   *  screen in the coordinator guide). */
  frame?: "phone" | "desktop";
  /** Picture for a page with no screenshot, from docs/guides/assets. */
  picture?: string;
  steps?: string[];
  /** A green "Good to know" box. */
  tip?: string;
  /** A blue "In the phone app" box, where the app differs from the website. */
  app?: string;
  /** Plain paragraphs instead of steps, for pages that explain rather than instruct. */
  body?: string[];
  /** Left out of the slideshow, for pages only worth reading at home. */
  notOnSlides?: boolean;
};

export type GuideSection = {
  title: string;
  /** Said on the section's divider slide and in the contents. */
  summary: string;
  pages: GuidePage[];
};

export type Guide = {
  /** File name stem for the PDFs. */
  slug: string;
  title: string;
  subtitle: string;
  /** "Volunteer guide", in the page footers. */
  short: string;
  /** Who it is for, on the cover. */
  audience: string;
  /** Before the first section: how to use the guide. */
  welcome: GuidePage;
  sections: GuideSection[];
  /** The last page: where to get help. */
  help: GuidePage;
  size: "phone" | "desktop";
  /** Cover photo from src/assets/photos, without .webp. */
  photo: "team" | "warehouse" | "harvest" | "driver" | "driver-help";
};
