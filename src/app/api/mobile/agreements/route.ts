import type { AgreementList } from "@satisfy/core/api";
import { json, mobileHandler } from "@/lib/mobile-auth";
import { agreementsFor } from "@/lib/documents";
import { documentItem } from "@/lib/mobile-api/documents";

export const dynamic = "force-dynamic";

export const GET = mobileHandler(async (me) => json<AgreementList>({ agreements: (await agreementsFor(me)).map(documentItem) }));
