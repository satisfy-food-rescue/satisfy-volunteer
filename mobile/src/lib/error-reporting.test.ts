import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.fn();
const options = vi.fn();
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: null } }));
vi.mock("posthog-react-native", () => ({
  default: class {
    constructor(key: string, given: unknown) {
      options(key, given);
    }
    captureException = captured;
    flush = async () => {};
  },
}));

async function load(config: unknown) {
  vi.resetModules();
  vi.stubGlobal("__DEV__", false);
  const fetched = vi.fn(async () => Response.json(config));
  vi.stubGlobal("fetch", fetched);
  const { ApiError } = await import("./api");
  return { ...(await import("./error-reporting")), ApiError, fetched };
}

const CONFIG = { key: "phc_test", host: "https://posthog.example.org", environment: "production" };

beforeEach(() => {
  captured.mockClear();
  options.mockClear();
});

describe("reportError", () => {
  it("does nothing more once the server says reporting is off", async () => {
    const { reportError, fetched } = await load(null);
    await reportError(new Error("one"), "boundary");
    await reportError(new Error("two"), "boundary");
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(options).not.toHaveBeenCalled();
  });

  it("sends a scrubbed copy with the route's pattern, once", async () => {
    const { reportError, setErrorRoute } = await load(CONFIG);
    setErrorRoute(["(tabs)", "shifts", "[id]"]);
    const error = new TypeError("no shift for aroha@example.org");
    await reportError(error, "crash");
    await reportError(error, "boundary");
    expect(captured).toHaveBeenCalledTimes(1);
    const [sent, place] = captured.mock.calls[0];
    expect(sent.message).toBe("no shift for [email]");
    expect(place).toEqual({ surface: "app", environment: "production", source: "crash", route: "/(tabs)/shifts/[id]" });
  });

  it("leaves out requests that failed, and contacts nobody for them", async () => {
    const { reportError, ApiError, fetched } = await load(CONFIG);
    await reportError(new ApiError("Can't reach Satisfy", 0), "promise");
    await reportError(new ApiError("Not allowed", 403), "promise");
    await reportError(new TypeError("Network request failed"), "promise");
    expect(fetched).not.toHaveBeenCalled();
  });

  it("stops after five", async () => {
    const { reportError } = await load(CONFIG);
    for (let i = 0; i < 8; i++) await reportError(new Error(`e${i}`), "promise");
    expect(captured).toHaveBeenCalledTimes(5);
  });
});

describe("watchForErrors", () => {
  it("sends a crash before the app closes, and still lets it close", async () => {
    const { watchForErrors } = await load(CONFIG);
    const previous = vi.fn();
    let handler = previous as (error: unknown, isFatal?: boolean) => void;
    vi.stubGlobal("ErrorUtils", { getGlobalHandler: () => previous, setGlobalHandler: (next: typeof handler) => (handler = next) });
    watchForErrors();
    const error = new Error("boom");
    handler(error, true);
    expect(previous).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(previous).toHaveBeenCalledWith(error, true));
    expect(captured).toHaveBeenCalledTimes(1);
    expect(previous).toHaveBeenCalledTimes(1);
  });
});
