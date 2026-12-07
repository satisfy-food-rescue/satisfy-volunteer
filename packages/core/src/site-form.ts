// A harvest's site form: Satisfy's site induction template, which the
// harvest coordinator fills in on the site scope before a harvest. Written
// once here for the website and the native app. Answers are stored by field
// key (SiteForm.answers), so a field can be added or reworded here without a
// migration; a field taken out keeps its answer in the database but is no
// longer shown.

/** Satisfy's checkbox column on the template. */
export type SiteFormCheck = "PENDING" | "COMPLETED" | "NA";
export const SITE_FORM_CHECKS = ["PENDING", "COMPLETED", "NA"] as const satisfies readonly SiteFormCheck[];
export const SITE_FORM_CHECK_LABEL: Record<SiteFormCheck, string> = { PENDING: "Pending", COMPLETED: "Completed", NA: "N/A" };

export type SiteFormField = {
  key: string;
  label: string;
  /** The template's completion guidance, shown under the field. */
  guidance: string;
};

export type SiteFormSection = {
  key: string;
  title: string;
  /** Shown under the title. */
  hint?: string;
  fields: SiteFormField[];
};

/** Plain language, kept short, with any jargon explained in the glossary. */
export const SITE_FORM_INTRO =
  "Fill this in using simple, clear language and keep it short. Keep jargon and acronyms to a minimum, and explain any you use in the glossary at the end.";

/** Key personnel on site: one or more people, each with these details (the
 *  template's first contact and its Additional Site Contacts tab). */
export const SITE_CONTACT_FIELDS = [
  { key: "name", label: "Name", guidance: "Full name of the key on-site contact, for example first aid, health and safety rep, owner or manager." },
  { key: "role", label: "Role", guidance: "Their role on site: first aid, health and safety representative, owner, manager." },
  { key: "contact", label: "Contact details", guidance: "Phone number, mobile, extension or radio channel." },
  { key: "location", label: "Location", guidance: "Where to find them on site, for example the main office or dispatch desk." },
  { key: "description", label: "Description", guidance: "What they look like: uniform or hi-vis vest colour." },
] as const;

export type SiteContactKey = (typeof SITE_CONTACT_FIELDS)[number]["key"];
export type SiteContact = Record<SiteContactKey, string>;
export type GlossaryEntry = { term: string; meaning: string };
export type SiteFormAnswer = { value: string; check: SiteFormCheck };
export type SiteFormAnswers = Record<string, SiteFormAnswer>;

/** The contacts section has one tick for all its people. */
export const CONTACTS_CHECK_KEY = "contacts";

export const SITE_FORM_SECTIONS: SiteFormSection[] = [
  {
    key: "characteristics",
    title: "Site characteristics",
    fields: [
      { key: "entryExit", label: "Entering and leaving the site", guidance: "The entry and exit points Satisfy may use, and any instructions such as gate details." },
      { key: "speedLimits", label: "Site speed limits", guidance: "Any speed limits on site, and where they apply." },
      { key: "layout", label: "Site layout", guidance: "Details of the site layout, or where to find a map of it." },
    ],
  },
  {
    key: "facilities",
    title: "Key facilities",
    hint: "Each facility and its exact location on site.",
    fields: [
      { key: "firstAidKit", label: "First aid kit", guidance: "Exact location of the first aid kits, and an AED if there is one." },
      { key: "toilets", label: "Toilets", guidance: "Toilets Satisfy staff and volunteers can use." },
      { key: "parking", label: "Parking", guidance: "Where Satisfy vehicles park." },
      { key: "water", label: "Drinking water", guidance: "Drinking water stations or taps." },
      { key: "emergencyExits", label: "Emergency exits", guidance: "The nearest emergency exits and escape routes." },
      { key: "assemblyPoints", label: "Assembly points", guidance: "Where to gather in an evacuation." },
    ],
  },
  {
    key: "hazards",
    title: "Site hazards and risk management",
    fields: [
      { key: "knownHazards", label: "Known site hazards", guidance: "Known hazards on site, and where they are." },
      { key: "potentialHazards", label: "Potential site hazards", guidance: "Hazards that might be met on site." },
      { key: "riskMitigation", label: "Risk controls in place", guidance: "What the site does about the hazards above." },
      { key: "reporting", label: "Reporting hazards or incidents", guidance: "How to report a hazard or an incident on site." },
      { key: "ppe", label: "Protective equipment needed", guidance: "Protective equipment needed on site. If the site lends any, what and how many." },
    ],
  },
  {
    key: "emergency",
    title: "Emergency procedures",
    fields: [
      { key: "emergencyProcedures", label: "Site emergency procedures", guidance: "The site's emergency procedures." },
      { key: "emergencyEquipment", label: "Emergency equipment", guidance: "What emergency equipment there is on site, and where." },
    ],
  },
  {
    key: "policies",
    title: "Site policies",
    fields: [{ key: "siteRules", label: "Site rules, regulations and policies", guidance: "Site rules, regulations and policies that apply to Satisfy, and what they mean for us." }],
  },
  {
    key: "harvest",
    title: "Harvest details",
    fields: [
      { key: "binLocations", label: "Harvest bin locations", guidance: "Where harvest bins can go on site." },
      { key: "produce", label: "Produce being picked or gathered", guidance: "The type of produce, where it is, row numbers and so on." },
      { key: "produceRules", label: "Industry rules for the produce", guidance: "Any industry rules or regulations for this produce." },
      { key: "technique", label: "Picking techniques", guidance: "How the produce on this site should be picked." },
      { key: "tools", label: "Tools or equipment needed", guidance: "Tools or equipment for picking. If the site lends any, what and how many." },
      { key: "siteTraining", label: "Training or supervision needed", guidance: "Whether the site needs training or supervision for people new to it." },
    ],
  },
  {
    key: "satisfy",
    title: "Satisfy Food Rescue",
    hint: "Check the qualifications of the staff and volunteers who will be on site, and whether they have done a pre-induction.",
    fields: [{ key: "preInduction", label: "Pre-induction and qualifications check", guidance: "Confirm the qualifications needed, and whether staff and volunteers have done a pre-induction before coming on site." }],
  },
];

export const SITE_FORM_FIELDS: SiteFormField[] = SITE_FORM_SECTIONS.flatMap((s) => s.fields);
const FIELD_KEYS = new Set([CONTACTS_CHECK_KEY, ...SITE_FORM_FIELDS.map((f) => f.key)]);

export function isSiteFormKey(key: string): boolean {
  return FIELD_KEYS.has(key);
}

export function emptyContact(): SiteContact {
  return { name: "", role: "", contact: "", location: "", description: "" };
}

/** How far through the form is: a field counts once it is ticked Completed
 *  or N/A. The contacts tick counts as one. */
export function siteFormProgress(answers: SiteFormAnswers): { done: number; total: number } {
  const keys = [CONTACTS_CHECK_KEY, ...SITE_FORM_FIELDS.map((f) => f.key)];
  return { done: keys.filter((k) => answers[k]?.check === "COMPLETED" || answers[k]?.check === "NA").length, total: keys.length };
}

/** What volunteers need from the form, as the words of a harvest's site
 *  induction: who to look for, where things are, the hazards and what to
 *  wear and bring. Fields with nothing written, and anything only for
 *  coordinators (bin spots, industry rules, the pre-induction check), are
 *  left out. Paragraphs separated by blank lines. */
export function siteInductionFromForm(form: { answers: SiteFormAnswers; contacts: SiteContact[] }): string {
  const value = (key: string) => (form.answers[key]?.check === "NA" ? "" : (form.answers[key]?.value.trim() ?? ""));
  const block = (title: string, keys: string[]) => {
    const lines = keys
      .map((k) => ({ label: SITE_FORM_FIELDS.find((f) => f.key === k)!.label, text: value(k) }))
      .filter((l) => l.text)
      .map((l) => `${l.label}: ${l.text}`);
    return lines.length ? [title, ...lines].join("\n") : "";
  };
  const people = form.contacts
    .filter((c) => c.name.trim())
    .map((c) => [c.name.trim(), c.role.trim() && `(${c.role.trim()})`, c.location.trim() && `at ${c.location.trim()}`, c.description.trim() && `- ${c.description.trim()}`].filter(Boolean).join(" "));
  return [
    people.length ? ["Who to look for on site", ...people].join("\n") : "",
    block("Getting there", ["entryExit", "speedLimits", "parking", "layout"]),
    block("Facilities", ["toilets", "water", "firstAidKit"]),
    block("Hazards", ["knownHazards", "potentialHazards", "riskMitigation", "reporting"]),
    block("What to wear and bring", ["ppe", "tools"]),
    block("In an emergency", ["emergencyProcedures", "emergencyExits", "assemblyPoints", "emergencyEquipment"]),
    block("Site rules", ["siteRules"]),
    block("Picking", ["produce", "technique", "siteTraining"]),
  ]
    .filter(Boolean)
    .join("\n\n");
}
