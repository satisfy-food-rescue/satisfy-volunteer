import { z } from "zod";
import { VOLUNTEER_ROLES } from "@satisfy/core/domain";
import { adminHandler, mutation, readBody } from "@/lib/mobile-auth";
import { setVolunteerRoles } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

const schema = z.object({ roles: z.array(z.enum(VOLUNTEER_ROLES)) });

export const PUT = adminHandler<{ id: string }>(async (admin, request, { params }) => {
  const { roles } = await readBody(request, schema);
  return mutation(await setVolunteerRoles(admin, (await params).id, roles));
});
