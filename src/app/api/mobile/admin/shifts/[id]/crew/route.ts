import { z } from "zod";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { addToShift } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

const schema = z.object({ volunteerId: z.string().min(1) });

export const POST = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { volunteerId } = await readBody(request, schema);
  return mutation(await addToShift(admin, (await params).id, volunteerId));
});
