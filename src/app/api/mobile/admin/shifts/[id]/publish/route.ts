import { z } from "zod";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { publishShift } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

const schema = z.object({ callout: z.boolean() });

export const POST = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { callout } = await readBody(request, schema);
  return mutation(await publishShift(admin, (await params).id, callout));
});
