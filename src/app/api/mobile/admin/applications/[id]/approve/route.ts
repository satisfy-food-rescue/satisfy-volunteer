import { adminHandler, mutation } from "@/lib/mobile-auth";
import { approveApplication } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

export const POST = adminHandler<{ id: string }>(async (admin, _request, { params }) => mutation(await approveApplication(admin, (await params).id)));
