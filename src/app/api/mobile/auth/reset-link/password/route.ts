import { z } from "zod";
import type { SignInResult } from "@satisfy/core/api";
import { LINK_EXPIRED, NEW_PASSWORD, setPasswordWithLink } from "@/lib/auth";
import { apiHandler, createMobileSession, failure, json } from "@/lib/mobile-auth";
import { mobileSession } from "@/lib/mobile-api/session";

export const dynamic = "force-dynamic";

const schema = z.object({ token: z.string().min(1).max(200), password: NEW_PASSWORD });

/** Choosing a password from an emailed link in the app. The same rules as
 *  the website's /reset-password, then signs this phone in. */
export const POST = apiHandler(async (request) => {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return issue?.path[0] === "password" ? failure(400, issue.message) : failure(410, LINK_EXPIRED);
  }
  const volunteer = await setPasswordWithLink(parsed.data.token, parsed.data.password);
  if (!volunteer) return failure(410, LINK_EXPIRED);
  const token = await createMobileSession(volunteer.id, request.headers.get("user-agent"));
  return json<SignInResult>({ token, session: await mobileSession(volunteer) });
});
