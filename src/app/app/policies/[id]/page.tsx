import { redirect } from "next/navigation";
import { requireVolunteer } from "@/lib/session";
import { db } from "@/lib/db";

/** Older emails link to /app/policies/:id. Policies are now resources, and
 *  agreements have a page of their own. */
export default async function PolicyPage({ params }: { params: Promise<{ id: string }> }) {
  await requireVolunteer();
  const { id } = await params;
  const doc = await db.document.findUnique({ where: { id }, select: { kind: true } });
  if (!doc) redirect("/app/resources");
  redirect(doc.kind === "AGREEMENT" ? `/app/agreements/${id}` : `/app/resources/${id}`);
}
