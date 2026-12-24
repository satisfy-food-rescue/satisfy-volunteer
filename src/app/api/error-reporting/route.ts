import { errorReporting } from "@/lib/env";

// Where browsers (src/lib/browser-errors.ts) and the native app
// (mobile/src/lib/error-reporting.ts) send an error report. They ask only once
// there is one to send. An endpoint rather than settings built into either, so
// the server's POSTHOG_KEY switches all of them on and off. The project API
// key is made to be public: it can add events and read nothing.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(errorReporting(), { headers: { "Cache-Control": "no-store" } });
}
