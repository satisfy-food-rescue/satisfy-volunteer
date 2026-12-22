import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";

import type { SiteFormDetail, SiteFormInput } from "@satisfy/core/api";
import { SITE_FORM_STATUSES, SITE_FORM_STATUS_LABEL } from "@satisfy/core/domain";
import {
  CONTACTS_CHECK_KEY,
  SITE_CONTACT_FIELDS,
  SITE_FORM_CHECKS,
  SITE_FORM_CHECK_LABEL,
  SITE_FORM_INTRO,
  SITE_FORM_SECTIONS,
  emptyContact,
  siteFormProgress,
  siteInductionFromForm,
  siteInductionImagesFromForm,
  takesSiteImages,
  type SiteFormAnswer,
  type SiteFormCheck,
  type SiteFormImage,
} from "@satisfy/core/site-form";
import { SiteFormImages, useImageUploads } from "@/components/site-form-images";
import { DateField } from "@/components/date-field";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CheckRow } from "@/components/ui/check-row";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { adminActions, copySiteForm, useAction, useAdminShift, useAdminSiteForm, useSession } from "@/lib/queries";
import { useToast } from "@/components/toast";
import { radius, useTheme } from "@/theme";

const EMPTY: SiteFormAnswer = { value: "", check: "PENDING" };

/** A harvest's site scope and induction form, filled in on the site visit:
 *  Satisfy's template, with a Pending / Completed / N/A tick per question. */
export function SiteFormScreen({ id }: { id: string }) {
  const form = useAdminSiteForm(id);
  const shift = useAdminShift(id);
  const today = useSession().data?.today;
  if (!form.data || !today) {
    return form.error ? <ErrorState message={form.error.message} onRetry={() => form.refetch()} /> : <LoadingState />;
  }
  // The harvest's induction can only change while it is still to come.
  const canUpdateInduction = shift.data ? shift.data.edit !== null : false;
  return <SiteFormEditor shiftId={id} detail={form.data} today={today} canUpdateInduction={canUpdateInduction} signedUp={shift.data?.siteInduction?.signedUp ?? shift.data?.confirmedCount ?? 0} />;
}

type Draft = Omit<SiteFormInput, "useForInduction" | "images"> & { images: SiteFormImage[] };

function toDraft(d: SiteFormDetail): Draft {
  return {
    status: d.status ?? "DRAFT",
    siteName: d.siteName,
    visitedOn: d.visitedOn,
    completedBy: d.completedBy,
    reviewedBy: d.reviewedBy,
    answers: d.answers,
    contacts: d.contacts.length ? d.contacts : [emptyContact()],
    glossary: d.glossary,
    images: d.images,
  };
}

function SiteFormEditor({ shiftId, detail, today, canUpdateInduction, signedUp }: { shiftId: string; detail: SiteFormDetail; today: string; canUpdateInduction: boolean; signedUp: number }) {
  const t = useTheme();
  const toast = useToast();
  const [form, setForm] = useState<Draft>(() => toDraft(detail));
  const [saved, setSaved] = useState(() => JSON.stringify(toDraft(detail)));
  const [useForInduction, setUseForInduction] = useState(false);
  const [copying, setCopying] = useState(false);
  const save = useAction(adminActions.saveSiteForm, {
    onSuccess: () => {
      setSaved(JSON.stringify(form));
      setUseForInduction(false);
    },
  });
  const dirty = JSON.stringify(form) !== saved;
  const progress = siteFormProgress(form.answers);
  // Something for the site induction: words, images or both.
  const forInduction = useMemo(() => Boolean(siteInductionFromForm(form)) || siteInductionImagesFromForm(form).length > 0, [form]);

  const answer = (key: string) => form.answers[key] ?? EMPTY;
  const setAnswer = (key: string, patch: Partial<SiteFormAnswer>) =>
    setForm((f) => {
      const next = { ...(f.answers[key] ?? EMPTY), ...patch };
      // Writing an answer to a pending question completes it, as on the website.
      if (patch.value !== undefined && patch.check === undefined && (f.answers[key]?.check ?? "PENDING") === "PENDING" && patch.value.trim()) next.check = "COMPLETED";
      return { ...f, answers: { ...f.answers, [key]: next } };
    });
  const started = detail.status !== null || Object.values(form.answers).some((a) => a.value) || form.contacts.some((c) => c.name) || form.images.length > 0;
  const uploads = useImageUploads(form.images.length, (field, image) =>
    setForm((f) => {
      const a = f.answers[field] ?? EMPTY;
      // A photo or map answers the question as writing does.
      return { ...f, images: [...f.images, { ...image, field, caption: "" }], answers: a.check === "PENDING" ? { ...f.answers, [field]: { ...a, check: "COMPLETED" } } : f.answers };
    }),
  );

  const copyFrom = (fromShiftId: string, label: string) => {
    const run = async () => {
      setCopying(true);
      try {
        const copied = await copySiteForm(shiftId, fromShiftId);
        setForm({ ...toDraft(copied), status: "DRAFT" });
        toast.show("Copied. Check each answer for this visit, then save.", "success");
      } catch (e) {
        toast.show(e instanceof Error ? e.message : "Couldn't copy that form.", "error");
      } finally {
        setCopying(false);
      }
    };
    if (!started) return void run();
    Alert.alert("Replace what is here?", `The answers, images, people and glossary from ${label} replace what is in this form now. Nothing is saved until you save.`, [
      { text: "Keep this form", style: "cancel" },
      { text: "Copy answers", onPress: run },
    ]);
  };

  const submit = () => save.mutate({ shiftId, ...form, useForInduction: useForInduction && forInduction });

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 20 }}>
      <View style={{ gap: 4 }}>
        <Text variant="eyebrow" tone="tealText">{detail.shiftName}</Text>
        <Text variant="small" tone="mutedText">{SITE_FORM_INTRO}</Text>
        {detail.updatedLabel && <Text variant="caption" tone="mutedText">{detail.updatedLabel}</Text>}
      </View>

      {detail.earlier.length > 0 && (
        <Card style={{ gap: 8 }}>
          <Text variant="bodySemibold">Start from an earlier form</Text>
          {detail.earlier.slice(0, 5).map((e) => (
            <Pressable
              key={e.shiftId}
              disabled={copying}
              onPress={() => copyFrom(e.shiftId, e.label)}
              accessibilityRole="button"
              accessibilityHint="Copies its answers into this form"
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, opacity: copying ? 0.5 : pressed ? 0.6 : 1 })}
            >
              <Icon name="document" size={18} color={t.tealText} />
              <Text variant="body" tone="tealText" style={{ flex: 1 }}>{e.label}</Text>
              <Icon name="chevronRight" size={14} color={t.mutedText} />
            </Pressable>
          ))}
        </Card>
      )}

      <Card style={{ gap: 14 }}>
        <Text variant="title" accessibilityRole="header">The site</Text>
        <Field label="Site name" value={form.siteName} onChangeText={(siteName) => setForm({ ...form, siteName })} maxLength={160} placeholder="e.g. Te Mata orchard" />
        <DateField label="Date of site visit" value={form.visitedOn ?? today} onChange={(visitedOn) => setForm({ ...form, visitedOn })} />
        <Field label="Completed by" value={form.completedBy} onChangeText={(completedBy) => setForm({ ...form, completedBy })} maxLength={160} />
        <Field label="Reviewed by" optional value={form.reviewedBy} onChangeText={(reviewedBy) => setForm({ ...form, reviewedBy })} maxLength={160} />
        <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Status">
          <Text variant="bodySemibold">Status</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {SITE_FORM_STATUSES.map((s) => (
              <Pill key={s} label={SITE_FORM_STATUS_LABEL[s]} selected={form.status === s} onPress={() => setForm({ ...form, status: s })} />
            ))}
          </View>
        </View>
      </Card>

      <Card style={{ gap: 14 }}>
        <View style={{ gap: 2 }}>
          <Text variant="title" accessibilityRole="header">Key people on site</Text>
          <Text variant="small" tone="mutedText">First aid, the health and safety rep, the owner or manager: anyone Satisfy may need on the day.</Text>
        </View>
        <CheckPicker label="Key people on site" value={answer(CONTACTS_CHECK_KEY).check} onChange={(check) => setAnswer(CONTACTS_CHECK_KEY, { check })} />
        {form.contacts.map((c, i) => (
          <View key={i} style={{ gap: 12, padding: 14, borderRadius: radius.lg, borderCurve: "continuous", borderWidth: 1, borderColor: t.border }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text variant="eyebrow" tone="mutedText">Person {i + 1}</Text>
              {form.contacts.length > 1 && (
                <Button label="Remove" icon="trash" variant="ghost" size="md" onPress={() => setForm({ ...form, contacts: form.contacts.filter((_, j) => j !== i) })} accessibilityHint={`Removes person ${i + 1}`} />
              )}
            </View>
            {SITE_CONTACT_FIELDS.map((f) => (
              <Field
                key={f.key}
                label={f.label}
                value={c[f.key]}
                onChangeText={(value) => setForm({ ...form, contacts: form.contacts.map((x, j) => (j === i ? { ...x, [f.key]: value } : x)) })}
                hint={i === 0 ? f.guidance : undefined}
                keyboardType={f.key === "contact" ? "phone-pad" : "default"}
                maxLength={300}
              />
            ))}
          </View>
        ))}
        <Button label="Add a person" icon="plus" variant="outline" size="md" onPress={() => setForm({ ...form, contacts: [...form.contacts, emptyContact()] })} />
      </Card>

      {SITE_FORM_SECTIONS.map((section) => (
        <Card key={section.key} style={{ gap: 16 }}>
          <View style={{ gap: 2 }}>
            <Text variant="title" accessibilityRole="header">{section.title}</Text>
            {section.hint && <Text variant="small" tone="mutedText">{section.hint}</Text>}
          </View>
          {section.fields.map((f, i) => {
            const a = answer(f.key);
            return (
              <View key={f.key} style={{ gap: 8, paddingTop: i === 0 ? 0 : 16, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.border }}>
                <Field
                  label={f.label}
                  hint={f.guidance}
                  value={a.value}
                  onChangeText={(value) => setAnswer(f.key, { value })}
                  multiline
                  editable={a.check !== "NA"}
                  placeholder={a.check === "NA" ? "Not applicable on this site" : undefined}
                  maxLength={4000}
                  style={{ minHeight: 72 }}
                />
                {takesSiteImages(f.key) && (
                  <SiteFormImages
                    field={f.key}
                    label={f.label}
                    images={form.images.filter((x) => x.field === f.key)}
                    onChange={(change) => setForm((d) => ({ ...d, images: change(d.images) }))}
                    uploads={uploads}
                    disabled={a.check === "NA"}
                  />
                )}
                <CheckPicker label={f.label} value={a.check} onChange={(check) => setAnswer(f.key, { check })} />
              </View>
            );
          })}
        </Card>
      ))}

      <Card style={{ gap: 14 }}>
        <View style={{ gap: 2 }}>
          <Text variant="title" accessibilityRole="header">Glossary</Text>
          <Text variant="small" tone="mutedText">Any jargon or acronyms used above, and what they mean.</Text>
        </View>
        {form.glossary.map((g, i) => (
          <View key={i} style={{ gap: 10, paddingTop: i === 0 ? 0 : 14, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.border }}>
            <Field label={`Term ${i + 1}`} value={g.term} onChangeText={(term) => setForm({ ...form, glossary: form.glossary.map((x, j) => (j === i ? { ...x, term } : x)) })} maxLength={120} />
            <Field label="What it means" value={g.meaning} onChangeText={(meaning) => setForm({ ...form, glossary: form.glossary.map((x, j) => (j === i ? { ...x, meaning } : x)) })} multiline maxLength={1000} />
            <View style={{ flexDirection: "row" }}>
              <Button label="Remove" icon="trash" variant="ghost" size="md" onPress={() => setForm({ ...form, glossary: form.glossary.filter((_, j) => j !== i) })} accessibilityHint={`Removes term ${i + 1}`} />
            </View>
          </View>
        ))}
        <Button label="Add a term" icon="plus" variant="outline" size="md" onPress={() => setForm({ ...form, glossary: [...form.glossary, { term: "", meaning: "" }] })} />
      </Card>

      <View style={{ gap: 12 }}>
        {canUpdateInduction && forInduction && (detail.inductionDiffers || dirty) && (
          <CheckRow checked={useForInduction} onToggle={() => setUseForInduction((u) => !u)}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodySemibold">Use it for the harvest&apos;s site induction</Text>
              <Text variant="small" tone="mutedText">
                Volunteers read who to look for, the facilities, hazards, what to bring and the emergency steps before they sign up.{form.images.length > 0 ? " The images under those questions go with it." : ""}{signedUp > 0 ? ` The ${signedUp} signed up will be asked to read it again.` : ""}
              </Text>
            </View>
          </CheckRow>
        )}
        <Text variant="small" tone="inkSoft" tabular accessibilityLiveRegion="polite">
          <Text variant="smallBold">{progress.done} of {progress.total}</Text> ticked Completed or N/A{dirty ? " · unsaved changes" : ""}
        </Text>
        <Button label="Save form" icon="check" block loading={save.isPending} disabled={uploads.busy} onPress={submit} />
        <Button label="Done" variant="ghost" block onPress={() => (dirty ? Alert.alert("Leave without saving?", "Your changes to the form are not saved.", [{ text: "Keep editing", style: "cancel" }, { text: "Leave", style: "destructive", onPress: () => router.back() }]) : router.back())} />
      </View>
    </ScrollView>
  );
}

function Pill({ label, selected, onPress, tone = "teal" }: { label: string; selected: boolean; onPress: () => void; tone?: "teal" | "green" | "neutral" }) {
  const t = useTheme();
  const on = { teal: { border: t.primary, bg: t.tealTint, text: "tealDeep" as const }, green: { border: t.greenText, bg: t.greenTint, text: "greenDeep" as const }, neutral: { border: t.neutral, bg: t.neutralTint, text: "ink" as const } }[tone];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: selected ? 2 : 1, borderColor: selected ? on.border : t.border, backgroundColor: selected ? on.bg : pressed ? t.muted : t.card })}
    >
      {selected && <Icon name="check" size={14} color={t[on.text]} />}
      <Text variant="smallBold" tone={selected ? on.text : "mutedText"}>{label}</Text>
    </Pressable>
  );
}

const CHECK_TONE: Record<SiteFormCheck, "teal" | "green" | "neutral"> = { PENDING: "teal", COMPLETED: "green", NA: "neutral" };

/** The template's Pending / Completed / N/A tick. */
function CheckPicker({ label, value, onChange }: { label: string; value: SiteFormCheck; onChange: (check: SiteFormCheck) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={`${label}: progress`}>
      {SITE_FORM_CHECKS.map((c) => (
        <Pill key={c} label={SITE_FORM_CHECK_LABEL[c]} selected={value === c} tone={CHECK_TONE[c]} onPress={() => onChange(c)} />
      ))}
    </View>
  );
}
