import Link from "next/link";
import { CheckCircle2, ChevronRight, FileSignature } from "lucide-react";
import { requireVolunteer } from "@/lib/session";
import { formatDate, todayISO } from "@/lib/dates";
import { agreementsFor } from "@/lib/documents";
import { AGREEMENTS_TITLE } from "@/lib/domain";
import { AppPage, AppPageHeader } from "@/components/app/app-page-header";
import { Chip } from "@/components/shared/status-chip";
import { EmptyState } from "@/components/shared/empty-state";

export const metadata = { title: AGREEMENTS_TITLE };

export default async function AgreementsPage() {
  const me = await requireVolunteer();
  const agreements = await agreementsFor(me);
  return (
    <AppPage className="pt-3">
      <AppPageHeader
        back={{ href: "/app/profile", label: "Me", tabBarOnly: true }}
        eyebrow="From your induction"
        title={AGREEMENTS_TITLE}
        description="What you signed, or read and understood, during your induction, always the latest version. When one changes, we ask you to read it again on your induction page."
      />
      {agreements.length === 0 ? (
        <EmptyState icon={FileSignature} title="Nothing here yet" description="The coordinator adds the agreements for your roles here as they are published." />
      ) : (
        <ul className="flex max-w-[46rem] flex-col gap-2">
          {agreements.map(({ document: d, readAt, needsAction }) => {
            const signs = d.acceptance !== "READ";
            return (
              <li key={d.id}>
                <Link href={`/app/agreements/${d.id}`} className="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm transition-colors hover:border-teal/60">
                  <FileSignature className="size-5 shrink-0 text-teal" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">{d.title}</span>
                    <span className="block text-sm text-muted-foreground">
                      {needsAction
                        ? d.version > 1 ? `Updated ${formatDate(todayISO(d.versionAt))}` : d.summary
                        : `${signs ? "Signed" : "Read and understood"} ${formatDate(todayISO(readAt!))}`}
                    </span>
                  </span>
                  {needsAction ? (
                    <Chip tone="info" size="sm" className="shrink-0">{signs ? "To sign" : "To read"}</Chip>
                  ) : (
                    <CheckCircle2 className="size-5 shrink-0 text-status-good" aria-label={signs ? "Signed" : "Read"} />
                  )}
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </AppPage>
  );
}
