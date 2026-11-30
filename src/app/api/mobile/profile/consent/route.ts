import { mobileHandler, mutation, readBody } from "@/lib/mobile-auth";
import { consentSchema, setConsent } from "@/lib/volunteer-actions";

export const dynamic = "force-dynamic";

export const PUT = mobileHandler(async (me, request) => mutation(await setConsent(me, await readBody(request, consentSchema))));
