import { z } from "zod";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { cancelShift } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

const schema = z.object({ reason: z.string() });

export const POST = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { reason } = await readBody(request, schema);
  return mutation(await cancelShift(admin, (await params).id, reason));
});
