import { adminHandler, mutation } from "@/lib/mobile-auth";
import { removeFromShift } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

/** Takes someone off a shift that is still to come. */
export const DELETE = adminHandler<{ id: string }>(async (admin, _request, { params }) => mutation(await removeFromShift(admin, (await params).id)));
