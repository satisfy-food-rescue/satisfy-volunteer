import { beforeEach, describe, expect, it, vi } from "vitest";

const init = vi.fn();
const captured = vi.fn();
vi.mock("posthog-js", () => ({ default: { init, captureException: captured } }));

const ORIGIN = "https://volunteer.example.org";
const CONFIG = { key: "phc_test", host: "https://posthog.example.org", environment: "production" };

async function load(config: unknown) {
  vi.resetModules();
  vi.stubGlobal("window", { location: { origin: ORIGIN, pathname: "/app/shifts/cmb1x2y3z0000abcd12345678" } });
  const fetched = vi.fn(async () => Response.json(config));
  vi.stubGlobal("fetch", fetched);
  return { ...(await import("@/lib/browser-errors")), fetched };
}

/** An error as the browser would build it in one of the site's own files. */
function siteError(message: string) {
  const error = new TypeError(message);
  error.stack = `TypeError: ${message}\n    at save (${ORIGIN}/_next/static/chunks/app.js:1:200)`;
  return error;
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 10));

beforeEach(() => {
  init.mockClear();
  captured.mockClear();
});

describe("reportBrowserError", () => {
  it("loads nothing more when error reporting is off", async () => {
    const { reportBrowserError } = await load(null);
    reportBrowserError(siteError("boom"), "window");
    await settled();
    expect(init).not.toHaveBeenCalled();
  });

  it("sends a scrubbed copy with the route's pattern, once", async () => {
    const { reportBrowserError } = await load(CONFIG);
    const error = siteError("no shift for aroha@example.org");
    reportBrowserError(error, "window");
    reportBrowserError(error, "boundary");
    await settled();
    expect(captured).toHaveBeenCalledTimes(1);
    const [sent, place] = captured.mock.calls[0];
    expect(sent.message).toBe("no shift for [email]");
    expect(place).toEqual({ surface: "browser", environment: "production", source: "window", route: "/app/shifts/[id]" });
  });

  it("ignores lost connections, browser extensions and what the server reported", async () => {
    const { reportBrowserError, fetched } = await load(CONFIG);
    reportBrowserError(siteError("Failed to fetch"), "window");
    reportBrowserError(Object.assign(siteError("An error occurred in the Server Components render"), { digest: "123" }), "boundary");
    const extension = new Error("extension");
    extension.stack = "Error: extension\n    at chrome-extension://abc/content.js:1:1";
    reportBrowserError(extension, "window");
    reportBrowserError(undefined, "window");
    await settled();
    expect(fetched).not.toHaveBeenCalled();
  });

  it("stops after five", async () => {
    const { reportBrowserError } = await load(CONFIG);
    for (let i = 0; i < 8; i++) reportBrowserError(siteError(`e${i}`), "window");
    await settled();
    expect(captured).toHaveBeenCalledTimes(5);
  });
});
