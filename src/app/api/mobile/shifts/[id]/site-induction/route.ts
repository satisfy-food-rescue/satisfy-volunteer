import { mobileHandler, mutation } from "@/lib/mobile-auth";
import { acceptSiteInduction } from "@/lib/volunteer-actions";

export const dynamic = "force-dynamic";

export const POST = mobileHandler<{ id: string }>(async (me, _request, { params }) => mutation(await acceptSiteInduction(me, (await params).id)));
