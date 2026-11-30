import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/session";

/** Agreements and policies became Agreements and Resources. */
export default async function PoliciesAdminPage() {
  await requireAdmin();
  redirect("/admin/agreements");
}
