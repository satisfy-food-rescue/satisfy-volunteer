// Agreements and policies live in Google Drive, which the board keeps as the
// single source of truth, and are shown inside the app rather than copied
// into it. Other resources may be a video (how to use the app) or a page on
// Satisfy's website (the annual report). Shared by the web page, which
// embeds them, and the native app, which opens them in the in-app browser.

/** Google's own viewer for a Drive or Docs link, which can sit in an iframe.
 *  Null for anything else (any https page still opens as a link). The file
 *  has to be shared as "Anyone with the link can view". */
export function documentEmbedUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const path = u.pathname;
  if (u.hostname === "drive.google.com") {
    const file = path.match(/^\/file\/d\/([\w-]+)/)?.[1] ?? (path === "/open" ? u.searchParams.get("id") : null);
    if (file && /^[\w-]+$/.test(file)) return `https://drive.google.com/file/d/${file}/preview`;
    const folder = path.match(/^\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)/)?.[1];
    if (folder) return `https://drive.google.com/embeddedfolderview?id=${folder}#list`;
    return null;
  }
  if (u.hostname === "docs.google.com") {
    const doc = path.match(/^\/(document|spreadsheets|presentation)\/d\/([\w-]+)/);
    if (doc) return `https://docs.google.com/${doc[1]}/d/${doc[2]}/preview`;
  }
  return null;
}

/** "Google Drive", "Google Docs", "YouTube" or the site, e.g.
 *  "satisfyfoodrescue.org.nz", for the open-it-elsewhere link. */
export function documentSiteLabel(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^(www|m)\./, "");
    if (host === "drive.google.com") return "Google Drive";
    if (host === "docs.google.com") return "Google Docs";
    if (host === "youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com") return "YouTube";
    if (host === "vimeo.com" || host === "player.vimeo.com") return "Vimeo";
    if (host === "loom.com") return "Loom";
    return host;
  } catch {
    return "Link";
  }
}

/** A player that can sit in an iframe, for a YouTube, Vimeo or Loom link.
 *  Null for anything else. YouTube's privacy-enhanced player sets no
 *  cookies until the video plays. */
export function videoEmbedUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^(www|m)\./, "");
  const id = (s: string | null | undefined) => (s && /^[\w-]+$/.test(s) ? s : null);
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const v = u.pathname === "/watch" ? id(u.searchParams.get("v")) : id(u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/)?.[1]);
    return v ? `https://www.youtube-nocookie.com/embed/${v}` : null;
  }
  if (host === "youtu.be") {
    const v = id(u.pathname.slice(1));
    return v ? `https://www.youtube-nocookie.com/embed/${v}` : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    // An unlisted video carries its key after the number, or as ?h=.
    const m = u.pathname.match(/^\/(?:video\/)?(\d+)(?:\/([\da-f]+))?\/?$/);
    if (!m) return null;
    const key = m[2] ?? id(u.searchParams.get("h"));
    return `https://player.vimeo.com/video/${m[1]}${key ? `?h=${key}` : ""}`;
  }
  if (host === "loom.com") {
    const v = id(u.pathname.match(/^\/(?:share|embed)\/([\da-f]+)/)?.[1]);
    return v ? `https://www.loom.com/embed/${v}` : null;
  }
  return null;
}

/** What a resource's link opens: a document from Drive, a video, or any
 *  other page. Decides how it is shown and what its button says. */
export type LinkKind = "DOCUMENT" | "VIDEO" | "PAGE";

export function linkKind(url: string): LinkKind {
  if (documentEmbedUrl(url)) return "DOCUMENT";
  if (videoEmbedUrl(url)) return "VIDEO";
  return "PAGE";
}
