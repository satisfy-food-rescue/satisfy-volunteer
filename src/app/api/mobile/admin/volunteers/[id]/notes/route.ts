import { z } from "zod";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { saveVolunteerNotes } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

const schema = z.object({ notes: z.string().max(5000) });

export const PUT = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { notes } = await readBody(request, schema);
  return mutation(await saveVolunteerNotes(admin, (await params).id, notes));
});
