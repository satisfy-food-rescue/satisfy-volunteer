"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { postSignInPath } from "@/lib/auth-shared";
import { NEW_PASSWORD, setPasswordWithLink } from "@/lib/auth";
import { createSession } from "@/lib/session";

export type SetPasswordState = { error?: string; fieldErrors?: { password?: string; confirm?: string } };

const schema = z
  .object({
    token: z.string().min(1),
    password: NEW_PASSWORD,
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { message: "The two passwords do not match.", path: ["confirm"] });

const EXPIRED = "This link has expired or has already been used. Ask for a new one below.";

export async function setPasswordWithToken(_prev: SetPasswordState, formData: FormData): Promise<SetPasswordState> {
  const parsed = schema.safeParse({ token: formData.get("token"), password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) {
    const fieldErrors: SetPasswordState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === "token") return { error: EXPIRED };
      if (key === "password" || key === "confirm") fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors };
  }
  const volunteer = await setPasswordWithLink(parsed.data.token, parsed.data.password);
  if (!volunteer) return { error: EXPIRED };

  await createSession(volunteer.id);
  redirect(postSignInPath(volunteer, null));
}
