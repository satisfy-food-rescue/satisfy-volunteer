import type { ResourceItem } from "@satisfy/core/api";
import { failure, json, mobileHandler } from "@/lib/mobile-auth";
import { resourcesFor } from "@/lib/documents";
import { resourceItem } from "@/lib/mobile-api/documents";

export const dynamic = "force-dynamic";

export const GET = mobileHandler<{ id: string }>(async (me, _request, { params }) => {
  const { id } = await params;
  const found = (await resourcesFor(me)).find((r) => r.document.id === id);
  return found ? json<ResourceItem>(resourceItem(found)) : failure(404, "That resource is no longer available.");
});
