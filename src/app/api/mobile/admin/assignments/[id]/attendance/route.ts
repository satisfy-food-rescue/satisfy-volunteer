import { z } from "zod";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { attendanceStatusSchema, setAttendance } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

const schema = z.object({ status: attendanceStatusSchema });

export const POST = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { status } = await readBody(request, schema);
  return mutation(await setAttendance(admin, (await params).id, status));
});
