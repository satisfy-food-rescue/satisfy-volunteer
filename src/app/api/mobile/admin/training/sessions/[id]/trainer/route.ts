import { z } from "zod";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { setSessionTrainer } from "@/lib/staff";

export const dynamic = "force-dynamic";

const schema = z.object({ trainerId: z.string().min(1).nullable() });

export const PUT = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { trainerId } = await readBody(request, schema);
  return mutation(await setSessionTrainer(admin, (await params).id, trainerId));
});
