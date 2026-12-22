import type { SiteInductionImage } from "@satisfy/core/site-form";
import { cn } from "@/lib/utils";

export const siteImageUrl = (id: string) => `/api/site-images/${id}`;

/** A site form's photo or map. A plain img: it is private to signed-in
 *  people and already sized, so the image optimiser has nothing to add. */
export function SiteImage({ image, alt, className, lazy = false }: { image: { id: string; width: number; height: number }; alt: string; className?: string; lazy?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={siteImageUrl(image.id)} width={image.width} height={image.height} alt={alt} loading={lazy ? "lazy" : undefined} className={cn("h-auto", className)} />;
}

/** The photos and maps in a site induction. Each opens full size, to zoom
 *  in on a map. */
export function SiteImageGallery({ images }: { images: SiteInductionImage[] }) {
  if (images.length === 0) return null;
  return (
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-4" aria-label="Photos and maps of the site">
      {images.map((i) => (
        <li key={i.id}>
          <figure className="flex flex-col gap-1.5">
            <a href={siteImageUrl(i.id)} target="_blank" rel="noopener noreferrer" className="overflow-hidden rounded-xl border border-border bg-muted focus-visible:outline-3 focus-visible:outline-ring">
              <SiteImage image={i} alt={i.caption || i.label} lazy className="aspect-[4/3] w-full object-contain" />
              <span className="sr-only"> (opens full size in a new tab)</span>
            </a>
            <figcaption className="text-sm text-ink-soft">
              <span className="font-semibold text-ink">{i.label}</span>
              {i.caption && <span className="block">{i.caption}</span>}
            </figcaption>
          </figure>
        </li>
      ))}
    </ul>
  );
}
