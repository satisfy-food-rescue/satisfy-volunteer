import { router, Stack } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import type { HarvestField, HarvestInput, HarvestType } from "@satisfy/core/api";
import { DateField } from "@/components/date-field";
import { TimeField } from "@/components/time-field";
import { Button } from "@/components/ui/button";
import { CheckRow } from "@/components/ui/check-row";
import { Field, FieldErrorText, FieldGroup } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { Text } from "@/components/ui/text";
import { ApiError } from "@/lib/api";
import { adminActions, useAction, useAdminHarvests, useAdminShift, useSession } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

/** Plans a harvest, or edits one still to come (`id`): the same form and
 *  rules as on the website. The harvest type cannot change once made. */
export function HarvestFormScreen({ id }: { id?: string }) {
  return id ? <EditHarvest id={id} /> : <NewHarvest />;
}

function Waiting({ title, error, onRetry }: { title: string; error: Error | null; onRetry: () => void }) {
  return (
    <>
      <Stack.Screen options={{ title }} />
      {error ? <ErrorState message={error.message} onRetry={onRetry} /> : <LoadingState />}
    </>
  );
}

function NewHarvest() {
  const title = "Plan a harvest";
  const today = useSession().data?.today;
  const query = useAdminHarvests();
  if (!today || !query.data) return <Waiting title={title} error={query.error} onRetry={() => query.refetch()} />;
  const types = query.data.harvestTypes;
  if (types.length === 0) {
    return (
      <>
        <Stack.Screen options={{ title }} />
        <EmptyState icon="leaf" title="No harvest type yet" text="Set up a harvest shift type on the website, under Shift types, then plan harvests from here." />
      </>
    );
  }
  return <HarvestForm title={title} today={today} initial={fromType(types[0], today)} types={types} wasPublished={false} />;
}

function EditHarvest({ id }: { id: string }) {
  const title = "Edit harvest";
  const today = useSession().data?.today;
  const query = useAdminShift(id);
  if (!today || !query.data) return <Waiting title={title} error={query.error} onRetry={() => query.refetch()} />;
  const edit = query.data.edit;
  if (!edit) {
    return (
      <>
        <Stack.Screen options={{ title }} />
        <EmptyState icon="lock" title="This harvest can't be changed" text="It has passed or been cancelled." />
      </>
    );
  }
  return <HarvestForm title={title} today={today} initial={edit} types={[]} shiftId={id} wasPublished={edit.publish} />;
}

function fromType(type: HarvestType, today: string): HarvestInput {
  return {
    templateId: type.id,
    date: today,
    startTime: type.startTime,
    endTime: type.endTime,
    title: "",
    location: "",
    mapUrl: "",
    notes: "",
    siteInduction: "",
    siteInductionUrl: "",
    capacity: type.capacity,
    needed: type.needed,
    publish: false,
    callout: true,
  };
}

function HarvestForm({ title, today, initial, types, shiftId, wasPublished }: { title: string; today: string; initial: HarvestInput; types: HarvestType[]; shiftId?: string; wasPublished: boolean }) {
  const t = useTheme();
  const [v, setV] = useState(initial);
  const [capacity, setCapacity] = useState(String(initial.capacity));
  const [needed, setNeeded] = useState(String(initial.needed));
  const save = useAction(adminActions.saveHarvest);
  const fields = save.error instanceof ApiError ? (save.error.fields as Partial<Record<HarvestField, string>>) : {};
  const set = <K extends keyof HarvestInput>(key: K) => (value: HarvestInput[K]) => setV((d) => ({ ...d, [key]: value }));
  const pickType = (type: HarvestType) => {
    const was = types.find((x) => x.id === v.templateId);
    // A new type brings its times and numbers, unless they were changed.
    setV((d) => ({
      ...d,
      templateId: type.id,
      startTime: !was || d.startTime === was.startTime ? type.startTime : d.startTime,
      endTime: !was || d.endTime === was.endTime ? type.endTime : d.endTime,
    }));
    if (!was || capacity === String(was.capacity)) setCapacity(String(type.capacity));
    if (!was || needed === String(was.needed)) setNeeded(String(type.needed));
  };
  const submit = async () => {
    const input = { ...v, capacity: Number.parseInt(capacity, 10) || 0, needed: Number.parseInt(needed, 10) || 0, callout: v.publish && !wasPublished && v.callout };
    try {
      const r = await save.mutateAsync({ ...input, shiftId });
      if (shiftId) router.back();
      else router.replace({ pathname: "/admin/shift/[id]", params: { id: r.id } });
    } catch {
      // Shown by useAction, and beside the field it is about.
    }
  };
  const label = !v.publish ? "Save as a draft" : wasPublished ? "Save changes" : v.callout ? "Publish and tell the pool" : "Publish";
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 24 }}>
      <Stack.Screen options={{ title }} />
      {types.length > 1 && (
        <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Harvest type">
          <Text variant="bodySemibold">Harvest type</Text>
          {types.map((type) => {
            const selected = v.templateId === type.id;
            return (
              <Pressable
                key={type.id}
                onPress={() => pickType(type)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 14, borderRadius: radius.lg, borderCurve: "continuous", borderWidth: selected ? 2 : 1, borderColor: selected ? t.primary : t.border, backgroundColor: selected ? t.tealTint : pressed ? t.muted : t.card })}
              >
                <Icon name={selected ? "checkCircle" : "circle"} size={20} color={selected ? t.tealDeep : t.mutedText} />
                <Text variant="bodySemibold" tone={selected ? "tealDeep" : "ink"} style={{ flex: 1 }}>{type.name}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <FieldGroup title="When and where">
        <Field label="Name" optional value={v.title} onChangeText={set("title")} maxLength={80} placeholder={types.find((x) => x.id === v.templateId)?.name ?? "e.g. Plum harvest"} hint="Volunteers see this. Leave it empty to use the harvest type's name." error={fields.title} />
        <View style={{ gap: 6 }}>
          <DateField label="Date" value={v.date} min={today} onChange={set("date")} />
          {fields.date && <FieldErrorText>{fields.date}</FieldErrorText>}
        </View>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
          <TimeField label="Starts" value={v.startTime} onChange={set("startTime")} />
          <TimeField label="Ends" value={v.endTime} onChange={set("endTime")} />
        </View>
        {(fields.startTime || fields.endTime) && <FieldErrorText>{fields.startTime ?? fields.endTime ?? ""}</FieldErrorText>}
        <Field label="Where" value={v.location} onChangeText={set("location")} maxLength={160} placeholder="e.g. Te Mata orchard, Havelock North" error={fields.location} />
        <Field label="Map link" optional value={v.mapUrl} onChangeText={set("mapUrl")} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://maps.app.goo.gl/..." hint="Paste a Google Maps share link. Volunteers get a Directions button." error={fields.mapUrl} />
      </FieldGroup>

      <FieldGroup title="Pickers">
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Field label="Needed" value={needed} onChangeText={setNeeded} keyboardType="number-pad" maxLength={2} error={fields.needed} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Places" value={capacity} onChangeText={setCapacity} keyboardType="number-pad" maxLength={2} error={fields.capacity} />
          </View>
        </View>
        <Text variant="caption" tone="mutedText">It shows as short until enough sign up, and closes when the places are full.</Text>
        <Field label="Details for volunteers" optional value={v.notes} onChangeText={set("notes")} multiline maxLength={1000} placeholder="What to bring, where to meet, who to ask for" error={fields.notes} />
      </FieldGroup>

      <FieldGroup title="Site induction">
        <Text variant="small" tone="mutedText">Volunteers read and accept it before they sign up. You can also fill in the site form on the visit and use it for this.</Text>
        <Field label="What volunteers need to know" optional value={v.siteInduction} onChangeText={set("siteInduction")} multiline maxLength={6000} style={{ minHeight: 140 }} error={fields.siteInduction} />
        <Field label="Link to a document" optional value={v.siteInductionUrl} onChangeText={set("siteInductionUrl")} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://" error={fields.siteInductionUrl} />
      </FieldGroup>

      {!wasPublished && (
        <View style={{ gap: 10 }}>
          <CheckRow checked={v.publish} onToggle={() => set("publish")(!v.publish)}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodySemibold">Publish it now</Text>
              <Text variant="small" tone="mutedText">The harvest pool can see it and sign up. Leave it as a draft while you work out the details.</Text>
            </View>
          </CheckRow>
          {v.publish && (
            <CheckRow checked={v.callout} onToggle={() => set("callout")(!v.callout)}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodySemibold">Tell the harvest pool</Text>
                <Text variant="small" tone="mutedText">An email, and a push notification for those with the app.</Text>
              </View>
            </CheckRow>
          )}
        </View>
      )}

      <Button label={label} icon={v.publish && !wasPublished ? "send" : "check"} block loading={save.isPending} onPress={submit} />
    </ScrollView>
  );
}
