import { failure, mobileHandler } from "@/lib/mobile-auth";
import { siteImageResponse } from "@/lib/site-images";

export const dynamic = "force-dynamic";

export const GET = mobileHandler<{ id: string }>(async (me, _request, { params }) => {
  return (await siteImageResponse(me, (await params).id)) ?? failure(404, "That image is no longer available.");
});
