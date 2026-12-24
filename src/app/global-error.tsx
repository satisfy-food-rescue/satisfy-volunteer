"use client";

import { useEffect } from "react";
import { reportBrowserError } from "@/lib/browser-errors";
import "./globals.css";

/** Shown when the root layout itself fails, in place of the whole document,
 *  so it relies on as little of the site as it can. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportBrowserError(error, "boundary"), [error]);
  return (
    <html lang="en-NZ">
      <body className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center text-ink">
        <title>Something went wrong</title>
        <h1 className="text-2xl">Something went wrong</h1>
        <p className="text-ink-soft">The site could not load. Please try again in a minute.</p>
        <button type="button" onClick={() => retry()} className="min-h-11 rounded-full bg-teal px-6 font-bold text-white">
          Try again
        </button>
      </body>
    </html>
  );
}
