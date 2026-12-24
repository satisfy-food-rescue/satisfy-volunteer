import { describe, expect, it } from "vitest";
import { reportableError, reportableEvent, routePattern, scrubText } from "@satisfy/core/error-report";

describe("scrubText", () => {
  it("takes out email addresses and phone numbers", () => {
    expect(scrubText("No account for aroha.smith+vol@example.co.nz (021 555 0142)")).toBe("No account for [email] ([phone])");
    expect(scrubText("call +64 3 555 0142 back")).toBe("call [phone] back");
  });

  it("takes out queries, tokens and ids", () => {
    expect(scrubText("GET https://volunteer.example.org/reset-password?token=abc failed")).toBe("GET https://volunteer.example.org/reset-password failed");
    expect(scrubText("no shift cmb1x2y3z0000abcd12345678")).toBe("no shift [id]");
    expect(scrubText("ExponentPushToken[AbCdEfGhIjKlMnOpQrSt12]")).toBe("ExponentPushToken[[id]]");
    expect(scrubText("session 3f786850e387550fdab836ed7e6dc881de23001b3f786850e387550fdab836ed")).toBe("session [id]");
  });

  it("takes out the text that JSON.parse quotes back", () => {
    let message = "";
    try {
      JSON.parse("Aroha Smith, 12 Percival Street");
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("Aroha");
    expect(scrubText(message)).not.toContain("Aroha");
  });

  it("leaves an ordinary message alone", () => {
    for (const message of [
      "Cannot read properties of undefined (reading 'startsAt') at 2026-12-24, status 500",
      "Is next@16.5.3 installed? See /docs",
    ]) {
      expect(scrubText(message)).toBe(message);
    }
  });

  it("takes out an address at the end of a sentence or inside a link", () => {
    expect(scrubText("Sent to aroha@example.org.")).not.toContain("aroha");
    expect(scrubText("open mailto:aroha@example.org?subject=hi")).not.toContain("aroha");
    expect(scrubText("GET /invite?email=aroha@example.org#top")).toBe("GET /invite");
  });

  it("stays quick on a very long message", () => {
    const started = performance.now();
    for (const piece of ["a", "/", '"', "0 ", "a@", "00"]) scrubText(piece.repeat(200_000));
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe("routePattern", () => {
  it("drops queries and ids and keeps the words", () => {
    expect(routePattern("/app/shifts/cmb1x2y3z0000abcd12345678?from=home")).toBe("/app/shifts/[id]");
    expect(routePattern("/api/mobile/sessions/42/book")).toBe("/api/mobile/sessions/[id]/book");
    expect(routePattern("/admin/notification-settings")).toBe("/admin/notification-settings");
    expect(routePattern("/invite/aroha%40example.org")).toBe("/invite/[id]");
  });
});

describe("reportableError", () => {
  it("keeps the name and frames, and scrubs the message in both places", () => {
    const error = new TypeError("bad address aroha@example.org\nsecond line aroha@example.org");
    const copy = reportableError(error);
    expect(copy.name).toBe("TypeError");
    expect(copy.message).toContain("[email]");
    expect(copy.stack).toContain("error-report.test.ts");
    expect(copy.stack).not.toContain("aroha");
  });

  it("reduces a database error to its code", () => {
    const error = Object.assign(new Error("Unique constraint failed: Aroha Smith"), { name: "PrismaClientKnownRequestError", code: "P2002", meta: { name: "Aroha" } });
    const copy = reportableError(error);
    expect(copy.message).toBe("Database error P2002");
    expect(JSON.stringify([copy.stack, Object.entries(copy)])).not.toContain("Aroha");
  });

  it("scrubs the causes, and stops at a loop", () => {
    const error = new Error("outer", { cause: new Error("inner aroha@example.org") });
    expect((reportableError(error).cause as Error).message).toBe("inner [email]");
    const loop = new Error("loop");
    loop.cause = loop;
    expect(() => reportableError(loop)).not.toThrow();
  });

  it("does not repeat a thrown value that is not an error", () => {
    expect(reportableError({ email: "aroha@example.org" }).message).toBe("A value that is not an Error was thrown (object)");
    expect(reportableError("Aroha Smith").message).not.toContain("Aroha");
  });
});

describe("reportableEvent", () => {
  it("drops everything that is not an error report", () => {
    expect(reportableEvent("$pageview", {})).toBeNull();
    expect(reportableEvent("$identify", {})).toBeNull();
  });

  it("keeps only the listed properties", () => {
    const kept = reportableEvent("$exception", {
      token: "phc_test",
      route: "/app/shifts/[id]",
      $os: "iOS",
      $device_name: "Aroha's iPhone",
      $current_url: "https://volunteer.example.org/app/shifts/1?token=abc",
      $ip: "203.0.113.7",
      $set: { email: "aroha@example.org" },
      $exception_list: [{ type: "Error", value: "for aroha@example.org" }],
    });
    expect(kept).toEqual({ token: "phc_test", route: "/app/shifts/[id]", $os: "iOS", $exception_list: [{ type: "Error", value: "for [email]" }] });
  });
});
