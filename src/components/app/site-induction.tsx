import { CheckCircle2, HardHat, TriangleAlert } from "lucide-react";
import { formatDate, instantToISO } from "@/lib/dates";
import type { SiteInductionStatus } from "@/lib/site-induction";
import type { SiteInductionImage } from "@satisfy/core/site-form";
import { SiteImageGallery } from "@/components/shared/site-image";
import { DocumentFrame } from "@/components/shared/document-frame";
import { AcceptSiteInductionButton } from "./accept-site-induction";

/** A harvest's site induction on its page: always there to look back over,
 *  with where the volunteer stands and, once signed up, a button to accept it
 *  when they have not (a coordinator put them on, or it changed since). */
export function SiteInduction({
  shiftId,
  title,
  url,
  body,
  images,
  status,
  signedUp,
  upcoming,
}: {
  shiftId: string;
  title: string;
  url: string | null;
  body: string | null;
  images: SiteInductionImage[];
  status: SiteInductionStatus;
  signedUp: boolean;
  upcoming: boolean;
}) {
  const accepted = status.acceptedAt ? formatDate(instantToISO(status.acceptedAt)) : null;
  return (
    <section id="site-induction" aria-labelledby="site-induction-h" className="flex scroll-mt-6 flex-col gap-4 rounded-2xl border border-border bg-card p-4 @3xl/app:p-6">
      <div className="flex flex-col gap-2">
        <h2 id="site-induction-h" className="flex items-center gap-2 text-xl text-ink">
          <HardHat className="size-5 text-teal" aria-hidden /> Site induction
        </h2>
        {status.current ? (
          <p className="flex items-start gap-2 font-semibold text-green-text">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden /> You accepted this on {accepted}. It is here to look back over any time.
          </p>
        ) : status.acceptedAt ? (
          <p className="flex items-start gap-2 font-semibold text-orange-text">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden /> This has changed since you accepted it on {accepted}. Please read it again.
          </p>
        ) : (
          <p className="text-ink-soft">Health and safety for this site. {signedUp ? "Please read it before the day and accept it." : "Read it, then tick that you accept it to sign up."}</p>
        )}
      </div>
      <DocumentFrame title={`Site induction for ${title}`} url={url} body={body} />
      <SiteImageGallery images={images} />
      {signedUp && upcoming && !status.current && <AcceptSiteInductionButton shiftId={shiftId} />}
    </section>
  );
}
