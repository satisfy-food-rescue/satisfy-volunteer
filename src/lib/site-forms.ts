// A harvest's site scope and induction form: filled in on the site visit,
// on a phone or the website, and kept with the harvest instead of in a
// spreadsheet on Google Drive. The questions are defined once in
// @satisfy/core/site-form so the website and the app ask the same ones.
import "server-only";
import { z } from "zod";
import type { Volunteer } from "@/generated/prisma/client";
import {
  SITE_CONTACT_FIELDS,
  SITE_FORM_CHECKS,
  emptyContact,
  isSiteFormKey,
  siteFormProgress,
  siteInductionFromForm,
  type GlossaryEntry,
  type SiteContact,
  type SiteFormAnswers,
} from "@satisfy/core/site-form";
import { db } from "./db";
import { dateToISO, formatDay, isoToDate, todayISO } from "./dates";
import { SITE_FORM_STATUSES, fullName, type SiteFormStatus } from "./domain";
import { shiftById } from "./roster";
import { tellSiteInductionChanged } from "./harvest-admin";
import type { ActionResult } from "./volunteer-actions";

type Admin = Pick<Volunteer, "id" | "firstName" | "lastName">;

const text = (max: number) => z.string().trim().max(max);
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const answersSchema = z
  .record(z.string(), z.object({ value: text(4000), check: z.enum(SITE_FORM_CHECKS) }))
  .refine((a) => Object.keys(a).every(isSiteFormKey), "Unknown question.");
const contactSchema = z.object(Object.fromEntries(SITE_CONTACT_FIELDS.map((f) => [f.key, text(300)])) as Record<keyof SiteContact, ReturnType<typeof text>>);
const glossarySchema = z.object({ term: text(120), meaning: text(1000) });

export const siteFormSchema = z.object({
  status: z.enum(SITE_FORM_STATUSES),
  siteName: text(160),
  visitedOn: iso.nullable(),
  completedBy: text(160),
  reviewedBy: text(160),
  answers: answersSchema,
  contacts: z.array(contactSchema).max(30),
  glossary: z.array(glossarySchema).max(60),
  useForInduction: z.boolean().optional(),
});
export type SiteFormValues = z.infer<typeof siteFormSchema>;

/** Stored JSON back into shapes the form can trust: unknown questions and
 *  malformed rows are dropped rather than failing the page. */
export function readAnswers(json: unknown): SiteFormAnswers {
  const parsed = answersSchema.safeParse(json);
  if (parsed.success) return parsed.data;
  if (!json || typeof json !== "object") return {};
  const out: SiteFormAnswers = {};
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
    const one = z.object({ value: z.string(), check: z.enum(SITE_FORM_CHECKS) }).safeParse(v);
    if (isSiteFormKey(k) && one.success) out[k] = one.data;
  }
  return out;
}

export function readContacts(json: unknown): SiteContact[] {
  if (!Array.isArray(json)) return [];
  return json.map((row) => {
    const c = emptyContact();
    if (row && typeof row === "object") for (const f of SITE_CONTACT_FIELDS) c[f.key] = typeof (row as Record<string, unknown>)[f.key] === "string" ? ((row as Record<string, string>)[f.key] ?? "") : "";
    return c;
  });
}

export function readGlossary(json: unknown): GlossaryEntry[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((row) => {
    const g = glossarySchema.safeParse(row);
    return g.success ? [g.data] : [];
  });
}

const formInclude = { updatedBy: { select: { firstName: true, lastName: true } } } as const;

export type SiteFormData = {
  status: SiteFormStatus | null;
  siteName: string;
  visitedOn: string | null;
  completedBy: string;
  reviewedBy: string;
  answers: SiteFormAnswers;
  contacts: SiteContact[];
  glossary: GlossaryEntry[];
  updatedLabel: string | null;
};

/** The harvest's form, or an empty one to start (named after the harvest's
 *  location, visited today, completed by the coordinator opening it). */
export async function siteFormFor(shiftId: string, admin: Admin): Promise<SiteFormData | null> {
  const view = await shiftById(shiftId, { drafts: true });
  if (!view || view.kind !== "HARVEST") return null;
  const form = await db.siteForm.findUnique({ where: { shiftId }, include: formInclude });
  if (!form) {
    return {
      status: null,
      siteName: view.shift.location ?? "",
      visitedOn: todayISO(),
      completedBy: fullName(admin),
      reviewedBy: "",
      answers: {},
      contacts: [emptyContact()],
      glossary: [],
      updatedLabel: null,
    };
  }
  return {
    status: form.status,
    siteName: form.siteName ?? "",
    visitedOn: form.visitedOn ? dateToISO(form.visitedOn) : null,
    completedBy: form.completedBy ?? "",
    reviewedBy: form.reviewedBy ?? "",
    answers: readAnswers(form.answers),
    contacts: readContacts(form.contacts),
    glossary: readGlossary(form.glossary),
    updatedLabel: `Updated ${formatDay(todayISO(form.updatedAt))}${form.updatedBy ? ` by ${fullName(form.updatedBy)}` : ""}`,
  };
}

/** How far along a harvest's form is, for the harvest page. */
export async function siteFormSummary(shiftId: string): Promise<{ status: SiteFormStatus | null; done: number; total: number }> {
  const form = await db.siteForm.findUnique({ where: { shiftId }, select: { status: true, answers: true } });
  const { done, total } = siteFormProgress(form ? readAnswers(form.answers) : {});
  return { status: form?.status ?? null, done, total };
}

/** Earlier forms to start from, newest first: the same site's first. */
export async function earlierSiteForms(shiftId: string, siteName: string): Promise<{ shiftId: string; label: string }[]> {
  const forms = await db.siteForm.findMany({
    where: { shiftId: { not: shiftId } },
    select: { shiftId: true, siteName: true, visitedOn: true, updatedAt: true, shift: { select: { date: true } } },
    orderBy: { updatedAt: "desc" },
    take: 30,
  });
  const site = siteName.trim().toLowerCase();
  const sameSite = (f: (typeof forms)[number]) => Boolean(site) && (f.siteName ?? "").trim().toLowerCase() === site;
  return [...forms.filter(sameSite), ...forms.filter((f) => !sameSite(f))].map((f) => ({
    shiftId: f.shiftId,
    label: `${f.siteName || "Unnamed site"}, ${formatDay(f.visitedOn ? dateToISO(f.visitedOn) : dateToISO(f.shift.date))}`,
  }));
}

/** An earlier harvest's form as a starting point, nothing saved: the
 *  answers and contacts carry over; the visit, sign-off and status start
 *  again for this visit. */
export async function copiedSiteForm(fromShiftId: string, admin: Admin): Promise<SiteFormData | null> {
  const from = await db.siteForm.findUnique({ where: { shiftId: fromShiftId } });
  if (!from) return null;
  return {
    status: null,
    siteName: from.siteName ?? "",
    visitedOn: todayISO(),
    completedBy: fullName(admin),
    reviewedBy: "",
    answers: readAnswers(from.answers),
    contacts: readContacts(from.contacts),
    glossary: readGlossary(from.glossary),
    updatedLabel: null,
  };
}

/** True when using the form would change the harvest's site induction. */
export function inductionDiffers(form: Pick<SiteFormData, "answers" | "contacts">, current: string | null): boolean {
  const words = siteInductionFromForm(form);
  return Boolean(words) && words !== (current ?? "");
}

/** Saves a harvest's form. With `useForInduction`, its summary becomes the
 *  harvest's site induction words (a linked document stays), and anyone
 *  signed up is asked to accept it again. */
export async function saveSiteForm(admin: Admin, shiftId: string, input: unknown): Promise<ActionResult> {
  const parsed = siteFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the form: an answer may be too long." };
  const d = parsed.data;
  const view = await shiftById(shiftId, { drafts: true });
  if (!view || view.kind !== "HARVEST") return { ok: false, error: "That harvest no longer exists.", notFound: true };
  const contacts = d.contacts.filter((c) => Object.values(c).some((v) => v));
  const glossary = d.glossary.filter((g) => g.term || g.meaning);
  const data = {
    status: d.status,
    siteName: d.siteName || null,
    visitedOn: d.visitedOn ? isoToDate(d.visitedOn) : null,
    completedBy: d.completedBy || null,
    reviewedBy: d.reviewedBy || null,
    answers: d.answers,
    contacts,
    glossary,
    updatedById: admin.id,
  };
  await db.siteForm.upsert({ where: { shiftId }, create: { shiftId, ...data }, update: data });
  if (!d.useForInduction) return { ok: true, message: "Site form saved." };

  if (view.shift.status === "CANCELLED" || view.iso < todayISO()) return { ok: true, message: "Site form saved. The harvest has passed, so its site induction was left as it was." };
  const words = siteInductionFromForm({ answers: d.answers, contacts });
  if (!words) return { ok: true, message: "Site form saved. There is nothing in it for the site induction yet." };
  if (words === (view.shift.siteInduction ?? "")) return { ok: true, message: "Site form saved. The site induction already matches it." };
  await db.shift.update({ where: { id: shiftId }, data: { siteInduction: words, siteInductionUpdatedAt: new Date() } });
  const after = await shiftById(shiftId);
  const reread = after ? await tellSiteInductionChanged(after) : 0;
  return {
    ok: true,
    message:
      reread > 0
        ? `Site form saved and used for the site induction. ${reread} ${reread === 1 ? "person signed up has" : "people signed up have"} been asked to read it again.`
        : "Site form saved and used for the site induction.",
  };
}
