import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { waitlistApplication, waitlistSchema } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

export const POST = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const body = await readBody(request, waitlistSchema);
  return mutation(await waitlistApplication(admin, (await params).id, body));
});
