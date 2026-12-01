import { z } from "zod";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { markSessionAttendance } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

const schema = z.object({ attended: z.boolean() });

export const POST = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { attended } = await readBody(request, schema);
  return mutation(await markSessionAttendance(admin, (await params).id, attended));
});
