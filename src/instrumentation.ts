import type { Instrumentation } from "next";

// Runs once per server start, before any request is handled.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Skipped during `next build`, which loads this file with no database.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { env } = await import("@/lib/env");
  // Fail fast on bad configuration rather than on the first request.
  env();
  const { bootstrap } = await import("@/lib/bootstrap");
  await bootstrap();
}

// Called with whatever a page, server action or route handler throws. Next.js
// has already logged it. The request itself (its address, cookies and form)
// is not passed on, only the route's pattern.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("@/lib/error-reporting");
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : undefined;
  await reportError(error, { source: context.routeType, route: context.routePath, method: request.method, digest });
};
