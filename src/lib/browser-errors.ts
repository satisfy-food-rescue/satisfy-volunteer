// Sends errors in the browser to PostHog, when the server has a POSTHOG_KEY.
// Nothing is loaded and nobody is contacted until something breaks: only then
// is PostHog's library fetched (from this site), for the one report. It keeps
// no cookies or storage and records no page views, clicks or sessions.
import type { PostHog } from "posthog-js";
import { connectionLost, reportableError, reportableEvent, routePattern, type ErrorPlace, type ErrorReporting } from "@satisfy/core/error-report";

// A page stuck in a loop should not send the same news hundreds of times.
const MAX_REPORTS_PER_PAGE_LOAD = 5;
let reports = 0;
const seen = new WeakSet<Error>();

let sender: Promise<{ posthog: PostHog; environment: string } | null> | null = null;

async function start() {
  const response = await fetch("/api/error-reporting");
  const config = response.ok ? ((await response.json()) as ErrorReporting) : null;
  if (!config) return null;
  const { default: posthog } = await import("posthog-js");
  posthog.init(config.key, {
    api_host: config.host,
    persistence: "memory",
    person_profiles: "never",
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_performance: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    capture_exceptions: false,
    rageclick: false,
    disable_session_recording: true,
    disable_surveys: true,
    save_referrer: false,
    save_campaign_params: false,
    // No settings, scripts or feature flags from PostHog's servers.
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    // Send at once: whoever hit the error may be about to leave the page.
    request_batching: false,
    before_send: (result) => {
      const properties = result && reportableEvent(result.event, result.properties);
      return properties ? { uuid: result.uuid, event: result.event, timestamp: result.timestamp, properties } : null;
    },
  });
  return { posthog, environment: config.environment };
}

/** Reports an error once. `source` is "window" for one nothing caught, which
 *  may come from a browser extension, and "boundary" for one that replaced
 *  the page with an error message. */
export function reportBrowserError(error: unknown, source: "window" | "boundary"): void {
  if (!(error instanceof Error) || seen.has(error) || reports >= MAX_REPORTS_PER_PAGE_LOAD) return;
  // It happened on the server, which has reported it with the real message.
  if ("digest" in error) return;
  if (connectionLost(error)) return;
  if (source === "window" && !error.stack?.includes(`${window.location.origin}/_next/`)) return;
  seen.add(error);
  reports += 1;
  const route = routePattern(window.location.pathname);
  sender ??= start();
  sender
    .then((ready) => {
      if (!ready) return;
      const properties: ErrorPlace = { surface: "browser", environment: ready.environment, source, route };
      ready.posthog.captureException(reportableError(error), properties);
    })
    // Offline, or a blocker stopped it. There is nobody to tell.
    .catch(() => {
      sender = null;
    });
}
