import { adminHandler, mutation } from "@/lib/mobile-auth";
import { setFirstAid } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

export const PUT = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  return mutation(await setFirstAid(admin, (await params).id, await request.json().catch(() => null)));
});
