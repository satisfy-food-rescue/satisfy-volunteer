import type { PolicyList } from "@satisfy/core/api";
import { json, mobileHandler } from "@/lib/mobile-auth";
import { legacyPolicyItems } from "@/lib/mobile-api/documents";

export const dynamic = "force-dynamic";

/** App builds up to 1.0.3. Newer ones use /agreements and /resources. */
export const GET = mobileHandler(async (me) => json<PolicyList>({ documents: await legacyPolicyItems(me) }));
