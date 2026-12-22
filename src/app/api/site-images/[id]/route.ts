import { currentUser } from "@/lib/session";
import { siteImageResponse } from "@/lib/site-images";

export const dynamic = "force-dynamic";

/** A site form's photo or map, for the website. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  const image = me && (await siteImageResponse(me, (await params).id));
  return image || new Response("Not found", { status: 404 });
}
