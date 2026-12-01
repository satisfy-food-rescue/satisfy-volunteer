import { mobileHandler, mutation, readBody } from "@/lib/mobile-auth";
import { bookSchema, bookShift } from "@/lib/volunteer-actions";

export const dynamic = "force-dynamic";

// Builds up to 1.0.4 send no body: a harvest with a site induction then
// answers with SITE_INDUCTION_REQUIRED, which says to update the app.
export const POST = mobileHandler<{ id: string }>(async (me, request, { params }) => {
  const input = await readBody(request, bookSchema);
  return mutation(await bookShift(me, (await params).id, input));
});
