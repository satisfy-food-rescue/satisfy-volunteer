import { z } from "zod";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { declineApplication } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

const schema = z.object({ note: z.string().max(500) });

export const POST = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { note } = await readBody(request, schema);
  return mutation(await declineApplication(admin, (await params).id, note));
});
