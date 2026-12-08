import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { declineApplication, declineSchema } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

export const POST = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const body = await readBody(request, declineSchema);
  return mutation(await declineApplication(admin, (await params).id, body));
});
