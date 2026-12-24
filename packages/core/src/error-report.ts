// What an error report may carry, shared by the website, its server and the
// native app. Reports go to PostHog, outside Satisfy, and the people using
// these apps are volunteers, so this file is the one place that decides what
// leaves: an allow-list of properties, and messages with the personal details
// that have a recognisable shape taken out. A name has no such shape, so do
// not put one in the message of an error you throw. The sender's IP address is
// not decided here: PostHog sees it on the connection and keeps it, as the
// privacy policy says (DEPLOY.md, "Error reporting").

/** The only event ever sent. Anything else a PostHog library adds is dropped. */
const EXCEPTION_EVENT = "$exception";

const KEPT_PROPERTIES = new Set([
  // What PostHog needs to accept and group the report. The distinct_id is
  // random, never a volunteer's id, and no person profile is made for it.
  "token",
  "distinct_id",
  "$process_person_profile",
  "$geoip_disable",
  "$insert_id",
  "$time",
  "$lib",
  "$lib_version",
  // The error.
  "$exception_list",
  "$exception_level",
  "$exception_handled",
  "$exception_fingerprint",
  // The kind of device. Not its name, which is often "Aroha's iPhone".
  "$os",
  "$os_name",
  "$os_version",
  "$browser",
  "$browser_version",
  "$device_type",
  "$app_version",
  "$app_build",
  // Where it happened: ours, see ErrorPlace.
  "surface",
  "environment",
  "source",
  "route",
  "method",
  "digest",
]);

/** Where an error happened, sent with it. */
export type ErrorPlace = {
  surface: "server" | "browser" | "app";
  /** production, demo or development. */
  environment: string;
  /** The part of the code that caught it, e.g. "job" or "boundary". */
  source: string;
  /** The route pattern, from routePattern() or the router: no ids, no query. */
  route?: string;
  method?: string;
  /** Next.js's id for a server error, which the server log repeats. */
  digest?: string;
};

/** What GET /api/error-reporting answers: where browsers and the native app
 *  send their reports, or null when error reporting is off. The server's
 *  settings decide for all of them. */
export type ErrorReporting = { key: string; host: string; environment: string } | null;

// Each pattern below takes a whole run of characters and a function looks
// inside it. One pattern for "a URL with a query" or "an email address" would
// start again at every character, which is slow on a long message.
const URL_RUN = /[^\s"'`<>()]+/g;
const EMAIL_RUN = /[^\s"'`<>()[\]{},:;=/]+/g;
const WORD_RUN = /[\w-]{20,}/g;
const PHONE = /(?<![\w-])(?:\+\d|0\d)[\d\s().-]{5,}\d/g;

function withoutQuery(run: string): string {
  const end = run.search(/[?#]/);
  return end > 0 && run.slice(0, end).includes("/") ? run.slice(0, end) : run;
}

function withoutEmail(run: string): string {
  const at = run.lastIndexOf("@");
  if (at < 1) return run;
  const [domain] = /^[a-z0-9.-]*/i.exec(run.slice(at + 1)) ?? [""];
  return /\.[a-z]{2,}/i.test(domain) ? "[email]" : run;
}

/** Sign-in codes, session and push tokens, ids. Ordinary words this long have
 *  no digit in them; anything of 40 or more is taken for a token either way. */
function withoutToken(run: string): string {
  return run.length >= 40 || /\d/.test(run) ? "[id]" : run;
}

/** Takes query strings, email addresses, tokens, ids and phone numbers out of
 *  a piece of text. */
export function scrubText(text: string): string {
  // V8 quotes the start of the text it could not parse, whatever that text is.
  if (text.includes(" is not valid JSON")) return "[text] is not valid JSON";
  return text.replace(URL_RUN, withoutQuery).replace(EMAIL_RUN, withoutEmail).replace(WORD_RUN, withoutToken).replace(PHONE, "[phone]");
}

/** A path with its query dropped and its ids replaced, so
 *  /app/shifts/cmb1x2y3z0000abcd?from=home reads /app/shifts/[id]. */
export function routePattern(path: string): string {
  return path
    .split(/[?#]/)[0]
    .split("/")
    .map((part) => (/^\d+$/.test(part) || /^(?=.*\d)[\w-]{16,}$/.test(part) || /^[\w-]{40,}$/.test(part) || /@|%/.test(part) ? "[id]" : part))
    .join("/");
}

/** Losing the connection part way is not a fault in the app. The wording is
 *  Chrome's, Safari's, Firefox's and React Native's. */
export function connectionLost(error: Error): boolean {
  return /^(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?|network error|Network request failed)$/i.test(error.message);
}

const CAUSES = 3;

/** A copy of the error that is safe to hand to PostHog's library: same name
 *  and stack, scrubbed message, and nothing else hung on it. A database error
 *  keeps only its code, because its message can quote the row being saved. */
export function reportableError(error: unknown, depth = 0): Error {
  // Whatever was thrown could be a form's contents, so only its type is said.
  if (!(error instanceof Error)) return new Error(`A value that is not an Error was thrown (${error === null ? "null" : typeof error})`);
  const code = (error as { code?: unknown }).code;
  const database = /^(Prisma|DriverAdapterError|DatabaseError)/.test(error.name);
  const message = database ? `Database error ${typeof code === "string" ? code : "(no code)"}` : scrubText(error.message);
  const copy = new Error(message);
  copy.name = error.name;
  // Only the frames: a stack starts by repeating the message.
  copy.stack = `${error.name}: ${message}\n${stackFrames(error)}`;
  if (error.cause !== undefined && depth < CAUSES) copy.cause = reportableError(error.cause, depth + 1);
  return copy;
}

const V8_FRAME = /^\s+at .*(?::\d+:\d+\)?|\(native\)|<anonymous>\)?)$/;
const OTHER_FRAME = /^(?:[^@]*@)?(?:\S+:\d+:\d+|\[native code\])$/;

/** The stack without the message at the top of it, by keeping only lines that
 *  look like a frame: "    at name (file:1:2)" in Chrome, Node and Hermes,
 *  "name@file:1:2" in Safari and Firefox. */
function stackFrames(error: Error): string {
  const lines = (error.stack ?? "").split("\n");
  const v8 = lines.filter((line) => V8_FRAME.test(line));
  return (v8.length > 0 ? v8 : lines.filter((line) => OTHER_FRAME.test(line))).map((line) => line.replace(URL_RUN, withoutQuery)).join("\n");
}

type Exception = { value?: unknown; stacktrace?: { frames?: Record<string, unknown>[] } };

/** Where each frame is, without the lines of code PostHog's server library
 *  reads from the file around it. */
function withoutSource(exception: Exception): Exception {
  const frames = exception.stacktrace?.frames;
  if (!Array.isArray(frames)) return exception;
  const kept = frames.map((frame) => Object.fromEntries(Object.entries(frame).filter(([key]) => !["pre_context", "context_line", "post_context", "vars"].includes(key))));
  return { ...exception, stacktrace: { ...exception.stacktrace, frames: kept } };
}

/** The last step before sending, on whatever PostHog's library built: only
 *  error reports, only the properties above, and every message scrubbed again. */
export function reportableEvent(event: string, properties: Record<string, unknown>): Record<string, unknown> | null {
  if (event !== EXCEPTION_EVENT) return null;
  const kept = Object.fromEntries(Object.entries(properties).filter(([key]) => KEPT_PROPERTIES.has(key)));
  if (Array.isArray(kept.$exception_list)) {
    kept.$exception_list = (kept.$exception_list as Exception[])
      .map(withoutSource)
      .map((e) => (typeof e.value === "string" ? { ...e, value: scrubText(e.value) } : e));
  }
  return kept;
}
