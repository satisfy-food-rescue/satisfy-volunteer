import { z } from "zod";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { recordCoordinatorCompletion } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

/** Checked by the action, whose messages are written for the coordinator. */
const schema = z.record(z.string(), z.unknown());

export const POST = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const input = await readBody(request, schema);
  return mutation(await recordCoordinatorCompletion(admin, { ...input, volunteerId: (await params).id }));
});
