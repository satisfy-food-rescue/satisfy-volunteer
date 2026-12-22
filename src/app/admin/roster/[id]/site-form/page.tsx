import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAdmin } from "@/lib/session";
import { shiftById } from "@/lib/roster";
import { readInductionImages } from "@/lib/site-image-lists";
import { earlierSiteForms, siteFormFor } from "@/lib/site-forms";
import { formatDayLong, todayISO } from "@/lib/dates";
import { SITE_FORM_INTRO } from "@satisfy/core/site-form";
import { PageHeader } from "@/components/shared/page-header";
import { SiteFormEditor } from "@/components/admin/site-form-editor";

export const metadata = { title: "Site form" };

export default async function SiteFormPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const view = await shiftById(id, { drafts: true });
  if (!view || view.kind !== "HARVEST") notFound();
  const form = await siteFormFor(id, admin);
  if (!form) notFound();
  const earlier = await earlierSiteForms(id, form.siteName);
  const canUpdateInduction = view.shift.status !== "CANCELLED" && view.iso >= todayISO();
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Link href={`/admin/roster/${id}`} className="-ml-1 inline-flex min-h-11 items-center gap-1 self-start pr-2 text-sm font-semibold text-muted-foreground hover:text-ink print:hidden">
        <ChevronLeft className="size-5" aria-hidden /> {view.name}
      </Link>
      <PageHeader className="print:hidden" eyebrow={`Site form · ${formatDayLong(view.iso)}`} title="Site scope and induction" description={SITE_FORM_INTRO} />
      <SiteFormEditor
        shiftId={id}
        initial={form}
        earlier={earlier}
        harvest={`${view.name}, ${formatDayLong(view.iso)}`}
        currentInduction={{ words: view.shift.siteInduction ?? "", images: readInductionImages(view.shift.siteInductionImages) }}
        canUpdateInduction={canUpdateInduction}
        signedUp={view.confirmed.filter((a) => a.status === "CONFIRMED").length}
      />
    </div>
  );
}
