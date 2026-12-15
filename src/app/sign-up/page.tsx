import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { postSignInPath } from "@/lib/auth-shared";
import { SignUpFrame } from "@/components/auth/sign-up-frame";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata: Metadata = { title: "Sign up to volunteer" };
export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  const user = await currentUser();
  // Coordinators share this form, so they can open it to check it.
  if (user && user.role !== "ADMIN") redirect(postSignInPath(user, null));
  return (
    <SignUpFrame coordinator={Boolean(user)}>
      <SignUpForm />
    </SignUpFrame>
  );
}
