import type { ResourceList } from "@satisfy/core/api";
import { json, mobileHandler } from "@/lib/mobile-auth";
import { resourcesFor } from "@/lib/documents";
import { resourceItem } from "@/lib/mobile-api/documents";

export const dynamic = "force-dynamic";

export const GET = mobileHandler(async (me) => json<ResourceList>({ resources: (await resourcesFor(me)).map(resourceItem) }));
