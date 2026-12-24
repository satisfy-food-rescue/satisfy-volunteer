import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// A stand-in for PostHog, so what is checked is what would leave the server.
let server: Server;
let bodies: string[];

beforeEach(async () => {
  bodies = [];
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      bodies.push((body[0] === 0x1f ? gunzipSync(body) : body).toString());
      res.setHeader("content-type", "application/json").end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  vi.stubEnv("POSTHOG_HOST", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  vi.resetModules();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise((resolve) => server.close(resolve));
});

const failure = () => Object.assign(new TypeError("No shift for aroha@example.org"), { volunteer: { name: "Aroha Smith" } });

describe("reportError", () => {
  it("sends nothing without a key", async () => {
    vi.stubEnv("POSTHOG_KEY", "");
    const { reportError } = await import("@/lib/error-reporting");
    await reportError(failure(), { source: "job" });
    expect(bodies).toEqual([]);
  });

  it("sends the error, where it happened and nothing about anyone", async () => {
    vi.stubEnv("POSTHOG_KEY", "phc_test");
    const { reportError } = await import("@/lib/error-reporting");
    await reportError(failure(), { source: "render", route: "/app/shifts/[id]", method: "GET", digest: "123" });
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toMatch(/aroha/i);
    const event = JSON.parse(bodies[0]).batch[0];
    expect(event.event).toBe("$exception");
    expect(event.properties).toMatchObject({ surface: "server", source: "render", route: "/app/shifts/[id]", method: "GET", digest: "123" });
    expect(event.properties.$exception_list[0]).toMatchObject({ type: "TypeError", value: "No shift for [email]" });
    const frames = event.properties.$exception_list[0].stacktrace.frames;
    expect(frames.length).toBeGreaterThan(0);
    expect(frames.some((frame: object) => "context_line" in frame)).toBe(false);
  });

  it("never throws when PostHog cannot be reached", async () => {
    vi.stubEnv("POSTHOG_KEY", "phc_test");
    vi.stubEnv("POSTHOG_HOST", "http://127.0.0.1:1");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { reportError } = await import("@/lib/error-reporting");
    await expect(reportError(failure(), { source: "job" })).resolves.toBeUndefined();
    log.mockRestore();
  });

  it("refuses a personal API key, which browsers would be handed", async () => {
    vi.stubEnv("POSTHOG_KEY", "phx_secret");
    const { env } = await import("@/lib/env");
    expect(() => env()).toThrow(/POSTHOG_KEY/);
  });
});
