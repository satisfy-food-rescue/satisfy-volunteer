// Sends the app's own errors to PostHog, when the server it talks to has a
// POSTHOG_KEY. Nothing is set up and nobody is contacted until something
// breaks: only then does the app ask the server where reports go. It records
// no screens, taps or sessions and stores nothing on the phone. What a report
// may carry is decided in packages/core/src/error-report.ts.
//
// A request the server refused or never got is not reported: the volunteer has
// been told, and the server reports its own failures.
import type PostHog from "posthog-react-native";

import { connectionLost, reportableError, reportableEvent, type ErrorPlace, type ErrorReporting } from "@satisfy/core/error-report";

import { ApiError } from "./api";
import { API_URL } from "./config";

// How long a crash may wait for its report to go before the app closes.
const CRASH_GRACE_MS = 3_000;
const MAX_REPORTS_PER_LAUNCH = 5;

type Source = "crash" | "uncaught" | "promise" | "boundary";
type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
type ReactNativeGlobal = {
  ErrorUtils?: { getGlobalHandler(): GlobalHandler; setGlobalHandler(handler: GlobalHandler): void };
  HermesInternal?: { enablePromiseRejectionTracker?(options: { allRejections: boolean; onUnhandled(id: number, error: unknown): void }): void };
};

let reports = 0;
let route: string | undefined;
const seen = new WeakSet<Error>();
let sender: Promise<{ posthog: PostHog; environment: string } | null> | null = null;

/** Whether an error is the app's own fault, and so worth a report. */
export function worthReporting(error: unknown): boolean {
  if (!(error instanceof Error)) return true;
  return !(error instanceof ApiError) && error.name !== "AbortError" && !connectionLost(error);
}

/** The router's segments, e.g. ["(tabs)", "shifts", "[id]"], which name the
 *  route and not the record that is open. */
export function setErrorRoute(segments: readonly string[]) {
  route = `/${segments.join("/")}`;
}

async function start() {
  const response = await fetch(`${API_URL}/api/error-reporting`);
  const config = response.ok ? ((await response.json()) as ErrorReporting) : null;
  if (!config) return null;
  const { default: Client } = await import("posthog-react-native");
  const posthog = new Client(config.key, {
    host: config.host,
    persistence: "memory",
    personProfiles: "never",
    captureAppLifecycleEvents: false,
    preloadFeatureFlags: false,
    setDefaultPersonProperties: false,
    disableSurveys: true,
    enableSessionReplay: false,
    errorTracking: { autocapture: false },
    before_send: (message) => {
      const properties = message && reportableEvent(message.event, message.properties ?? {});
      return properties ? { uuid: message.uuid, event: message.event, timestamp: message.timestamp, properties: properties as typeof message.properties } : null;
    },
  });
  return { posthog, environment: config.environment };
}

/** Reports an error once. Never throws and need not be awaited. */
export async function reportError(error: unknown, source: Source): Promise<void> {
  if (__DEV__ || !worthReporting(error) || reports >= MAX_REPORTS_PER_LAUNCH) return;
  if (error instanceof Error) {
    if (seen.has(error)) return;
    seen.add(error);
  }
  reports += 1;
  const properties: ErrorPlace = { surface: "app", environment: "unknown", source, route };
  try {
    sender ??= start();
    const ready = await sender;
    if (!ready) return;
    ready.posthog.captureException(reportableError(error), { ...properties, environment: ready.environment });
    await ready.posthog.flush();
  } catch {
    // Offline, most likely. The next error tries again.
    sender = null;
  }
}

/** Listens for errors nothing caught. Called once, as the app starts. In
 *  development they show in the terminal and on screen instead. */
export function watchForErrors() {
  if (__DEV__) return;
  const { ErrorUtils, HermesInternal } = globalThis as unknown as ReactNativeGlobal;
  if (ErrorUtils) {
    const next = ErrorUtils.getGlobalHandler();
    ErrorUtils.setGlobalHandler((error, isFatal) => {
      const reported = reportError(error, isFatal ? "crash" : "uncaught");
      if (!isFatal) return next(error, isFatal);
      // The default handler closes the app, so the report goes first.
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        next(error, isFatal);
      };
      setTimeout(close, CRASH_GRACE_MS);
      void reported.then(close);
    });
  }
  HermesInternal?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (_id, error) => void reportError(error, "promise") });
}
