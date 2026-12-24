"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { reportBrowserError } from "@/lib/browser-errors";

/** Shown in place of any page that fails to load. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportBrowserError(error, "boundary"), [error]);
  return (
    <AuthShell
      title="Something went wrong"
      description="This page could not load. Please try again. If it keeps happening, tell your volunteer coordinator which page it was."
      footer={
        <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-teal">
          Go to the front page
        </Link>
      }
    >
      <Button onClick={() => retry()} className="w-full">
        Try again
      </Button>
    </AuthShell>
  );
}
