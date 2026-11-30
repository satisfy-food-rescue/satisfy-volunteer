import { mobileHandler, mutation } from "@/lib/mobile-auth";
import { requestRoleChange } from "@/lib/volunteer-actions";

export const dynamic = "force-dynamic";

// App builds up to 1.0.2 had a "Start training" button that put a harvest
// volunteer in training straight away. Satisfy wants that to be a request,
// so for those builds the button now asks the coordinators instead.
export const POST = mobileHandler(async (me) => mutation(await requestRoleChange(me, "I'd like to help regularly as well as at harvests.")));
