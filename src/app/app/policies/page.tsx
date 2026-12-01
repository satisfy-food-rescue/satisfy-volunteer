import { redirect } from "next/navigation";
import { requireVolunteer } from "@/lib/session";

/** Policies moved to Resources; agreements have a page of their own. */
export default async function PoliciesPage() {
  await requireVolunteer();
  redirect("/app/resources");
}
