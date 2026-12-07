import { z } from "zod";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { setShiftStaff } from "@/lib/staff";

export const dynamic = "force-dynamic";

const schema = z.object({ staffId: z.string().min(1).nullable() });

export const PUT = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { staffId } = await readBody(request, schema);
  return mutation(await setShiftStaff(admin, (await params).id, staffId));
});
