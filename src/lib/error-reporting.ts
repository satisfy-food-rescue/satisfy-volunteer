import "server-only";
import { PostHog } from "posthog-node";
import { reportableError, reportableEvent, type ErrorPlace } from "@satisfy/core/error-report";
import { errorReporting } from "./env";

// Sends the server's unexpected errors to PostHog, when POSTHOG_KEY is set.
// Next.js hands over what pages, server actions and route handlers throw
// (src/instrumentation.ts). Code that catches an error and carries on calls
// reportError() itself, next to its console.error: the log in Coolify always
// has the whole error, and PostHog only what error-report.ts lets through.

let client: PostHog | null | undefined;

function posthog(): PostHog | null {
  if (client !== undefined) return client;
  const config = errorReporting();
  client = config
    ? new PostHog(config.key, {
        host: config.host,
        // A report is never worth holding anything up for.
        requestTimeout: 5_000,
        fetchRetryCount: 1,
        beforeSend: (message) => {
          const properties = reportableEvent(message.event, message.properties ?? {});
          return properties && { ...message, properties };
        },
      })
    : null;
  return client;
}

/** Reports an error that was not expected. Never throws and need not be
 *  awaited: reporting must not add a failure to the one being reported. */
export async function reportError(error: unknown, place: Pick<ErrorPlace, "source" | "route" | "method" | "digest">): Promise<void> {
  try {
    const sender = posthog();
    if (!sender) return;
    const properties: ErrorPlace = { surface: "server", environment: errorReporting()?.environment ?? "unknown", ...place };
    await sender.captureExceptionImmediate(reportableError(error), { properties });
  } catch (err) {
    console.error("[posthog] could not send an error report", err);
  }
}
