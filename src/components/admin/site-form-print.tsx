import {
  CONTACTS_CHECK_KEY,
  SITE_CONTACT_FIELDS,
  SITE_FORM_CHECK_LABEL,
  SITE_FORM_SECTIONS,
  type SiteFormAnswer,
} from "@satisfy/core/site-form";
import type { SiteFormData } from "@/lib/site-forms";
import { SiteImage } from "@/components/shared/site-image";
import { formatDayLong } from "@/lib/dates";
import { SITE_FORM_STATUS_LABEL, type SiteFormStatus } from "@/lib/domain";

/** The site form on paper or as a PDF: every answer in full with its images
 *  under it. Only shown when printing, in place of the form's boxes, which
 *  would cut long answers off. */
export function SiteFormPrint({ form, harvest }: { form: Omit<SiteFormData, "status" | "updatedLabel"> & { status: SiteFormStatus }; harvest: string }) {
  const check = (key: string) => SITE_FORM_CHECK_LABEL[form.answers[key]?.check ?? "PENDING"];
  const details = [
    ["Harvest", harvest],
    ["Date of site visit", form.visitedOn ? formatDayLong(form.visitedOn) : ""],
    ["Status", SITE_FORM_STATUS_LABEL[form.status]],
    ["Completed by", form.completedBy],
    ["Reviewed by", form.reviewedBy],
  ];
  const people = form.contacts.filter((c) => Object.values(c).some((v) => v.trim()));
  const glossary = form.glossary.filter((g) => g.term.trim() || g.meaning.trim());
  return (
    <div data-site-form-print className="hidden text-sm text-ink print:block">
      <h1 className="text-2xl">Site scope and induction</h1>
      <p className="mt-1 text-lg font-semibold">{form.siteName || "Unnamed site"}</p>
      <dl className="mt-3 grid grid-cols-[10rem_1fr] gap-y-1">
        {details.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="font-semibold">{term}</dt>
            <dd>{value || "-"}</dd>
          </div>
        ))}
      </dl>

      <Heading>Key people on site ({check(CONTACTS_CHECK_KEY)})</Heading>
      {people.length === 0 && <p>-</p>}
      {people.map((c, i) => (
        <dl key={i} className="mb-3 grid break-inside-avoid grid-cols-[10rem_1fr] gap-y-1">
          {SITE_CONTACT_FIELDS.filter((f) => c[f.key].trim()).map((f) => (
            <div key={f.key} className="contents">
              <dt className="font-semibold">{f.label}</dt>
              <dd>{c[f.key]}</dd>
            </div>
          ))}
        </dl>
      ))}

      {SITE_FORM_SECTIONS.map((section) => (
        <section key={section.key}>
          <Heading>{section.title}</Heading>
          {section.fields.map((f) => (
            <Answer key={f.key} label={f.label} check={check(f.key)} answer={form.answers[f.key]} images={form.images.filter((i) => i.field === f.key)} />
          ))}
        </section>
      ))}

      {glossary.length > 0 && (
        <>
          <Heading>Glossary</Heading>
          <dl className="grid grid-cols-[10rem_1fr] gap-y-1">
            {glossary.map((g, i) => (
              <div key={i} className="contents">
                <dt className="font-semibold">{g.term}</dt>
                <dd>{g.meaning}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-6 mb-2 break-after-avoid border-b border-ink pb-1 text-lg">{children}</h2>;
}

function Answer({ label, check, answer, images }: { label: string; check: string; answer?: SiteFormAnswer; images: SiteFormData["images"] }) {
  return (
    <div className="mb-3">
      <h3 className="break-after-avoid text-sm font-bold">
        {label} <span className="font-normal text-ink-soft">({check})</span>
      </h3>
      <p className="whitespace-pre-line">{answer?.check === "NA" ? "Not applicable on this site" : answer?.value.trim() || (images.length > 0 ? "" : "-")}</p>
      {images.length > 0 && (
        <div className="mt-2 flex flex-wrap items-start gap-4">
          {images.map((image) => (
            <figure key={image.id} className="max-w-full break-inside-avoid">
              <SiteImage image={image} alt={image.caption || label} className="max-h-[11cm] w-auto max-w-full" />
              {image.caption && <figcaption className="mt-1 text-xs">{image.caption}</figcaption>}
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
