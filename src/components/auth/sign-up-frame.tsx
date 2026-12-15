import Link from "next/link";
import { ORG } from "@/lib/brand";
import { SignedOutFrame } from "./auth-shell";

/** Around each sign-up form, with the way in for people who have an account,
 *  or the way back for a coordinator checking the form they share. */
export function SignUpFrame({ coordinator, children }: { coordinator: boolean; children: React.ReactNode }) {
  return (
    <SignedOutFrame width="form">
      {children}
      <p className="mt-6 text-center text-ink-soft">
        {coordinator ? "This is the form people see." : `Already volunteering with ${ORG.shortName}?`}{" "}
        <Link href={coordinator ? "/admin/applications" : "/sign-in"} className="whitespace-nowrap font-semibold text-teal underline underline-offset-4">
          {coordinator ? "Back to Applications" : "Sign in"}
        </Link>
      </p>
    </SignedOutFrame>
  );
}
