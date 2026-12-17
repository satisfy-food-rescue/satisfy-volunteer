import { env } from "@/lib/env";
import { NATIVE_ANDROID_PACKAGE } from "@/lib/native-app";

export const dynamic = "force-dynamic";

/** Tells Android the native app may use this site's saved passwords and
 *  passkeys (get_login_creds, which Google Password Manager reads) and open
 *  its emailed sign-in links (handle_all_urls, for the app's verified
 *  /reset-password link), for each of its signing certificates. A Play
 *  install is signed with Google Play's app signing key, not the upload key,
 *  so both must be listed. */
export function GET() {
  const fingerprints = env().ANDROID_CERT_FINGERPRINTS;
  if (fingerprints.length === 0) return Response.json([]);
  return Response.json([
    {
      relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
      target: { namespace: "android_app", package_name: NATIVE_ANDROID_PACKAGE, sha256_cert_fingerprints: fingerprints },
    },
  ]);
}
