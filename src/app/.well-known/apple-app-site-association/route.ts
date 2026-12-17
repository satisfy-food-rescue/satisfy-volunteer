import { env } from "@/lib/env";
import { NATIVE_IOS_APP_ID } from "@/lib/native-app";

export const dynamic = "force-dynamic";

/** Tells iOS the native app may use this site's passwords and passkeys
 *  (webcredentials), and that emailed sign-in links (/reset-password) open in
 *  the app where it is installed (applinks). The app declares both for this
 *  host in its associated domains. Apple fetches the file through its CDN,
 *  so it must be served over HTTPS without redirects. */
export function GET() {
  const { APPLE_TEAM_ID } = env();
  if (!APPLE_TEAM_ID) return new Response("Not found", { status: 404 });
  const app = `${APPLE_TEAM_ID}.${NATIVE_IOS_APP_ID}`;
  return Response.json({
    applinks: { details: [{ appIDs: [app], components: [{ "/": "/reset-password", comment: "Choosing a password from an emailed link" }] }] },
    webcredentials: { apps: [app] },
  });
}
