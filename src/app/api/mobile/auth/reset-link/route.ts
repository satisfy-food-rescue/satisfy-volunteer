import { z } from "zod";
import type { ResetLinkInfo } from "@satisfy/core/api";
import { LINK_EXPIRED, findUsableToken } from "@/lib/auth";
import { apiHandler, failure, json } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

/** Opening an emailed sign-in link in the app: who it is for, without using
 *  it (the same as opening /reset-password on the website). */
export const POST = apiHandler(async (request) => {
  const parsed = z.object({ token: z.string().min(1).max(200) }).safeParse(await request.json().catch(() => null));
  const token = parsed.success ? await findUsableToken(parsed.data.token) : null;
  if (!token) return failure(410, LINK_EXPIRED);
  const { firstName, email, passwordHash } = token.volunteer;
  return json<ResetLinkInfo>({ firstName, email, invite: token.purpose === "INVITE", hasPassword: passwordHash !== null });
});
