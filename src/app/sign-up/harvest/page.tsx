import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HARVEST_SIGN_UP_INTRO, HARVEST_SIGN_UP_TITLE } from "@satisfy/core/sign-up";
import { currentUser } from "@/lib/session";
import { SignUpFrame } from "@/components/auth/sign-up-frame";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata: Metadata = { title: HARVEST_SIGN_UP_TITLE, description: HARVEST_SIGN_UP_INTRO };
export const dynamic = "force-dynamic";

/** The Harvest only form, for the harvest page of Satisfy's website to link
 *  to: straight into the harvest pool, with nothing about the warehouse. */
export default async function HarvestSignUpPage() {
  const user = await currentUser();
  // Someone with an account joins the harvest pool from the Harvest page.
  // Coordinators share this form, so they can open it to check it.
  if (user && user.role !== "ADMIN") redirect("/app/harvest");
  return (
    <SignUpFrame coordinator={Boolean(user)}>
      <SignUpForm form="HARVEST" />
    </SignUpFrame>
  );
}
