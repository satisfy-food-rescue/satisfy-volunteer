import type { DocumentItem } from "@satisfy/core/api";
import { failure, json, mobileHandler } from "@/lib/mobile-auth";
import { legacyPolicyItems } from "@/lib/mobile-api/documents";

export const dynamic = "force-dynamic";

/** App builds up to 1.0.3. Newer ones use /agreements and /resources. */
export const GET = mobileHandler<{ id: string }>(async (me, _request, { params }) => {
  const { id } = await params;
  const found = (await legacyPolicyItems(me)).find((d) => d.id === id);
  return found ? json<DocumentItem>(found) : failure(404, "That policy is no longer available.");
});
