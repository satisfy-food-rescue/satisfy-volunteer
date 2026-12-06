import { CONSENT_LOCKED, consentLabel } from "@satisfy/core/domain";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { actions, useAction } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

type Answer = boolean | null;

const QUESTIONS = [
  { key: "photo", label: "Are you happy to appear in photos?", hint: "Taken at the warehouse, on routes and at harvests, for our website, social media and newsletters." },
  { key: "video", label: "Are you happy to appear in videos?", hint: "Short clips for social media, and training videos we film ourselves." },
] as const;

/** The photo and video question, asked in the induction (or Me, if not
 *  answered yet) and read-only once answered, word for word as on the web. */
export function ConsentForm({ photo, video }: { photo: Answer; video: Answer }) {
  const t = useTheme();
  const [v, setV] = useState<{ photo: Answer; video: Answer }>({ photo, video });
  const save = useAction(actions.setConsent);
  const changed = v.photo !== photo || v.video !== video;
  // Answered once: from then on a coordinator makes any change.
  if (photo !== null && video !== null) {
    return (
      <View style={{ gap: 8 }}>
        <Text variant="body">Photos: {consentLabel(photo)}</Text>
        <Text variant="body">Videos: {consentLabel(video)}</Text>
        <Text variant="small" tone="mutedText">
          {CONSENT_LOCKED}
        </Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 16 }}>
      {QUESTIONS.map((q) => (
        <View key={q.key} style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={q.label}>
          <View style={{ gap: 2 }}>
            <Text variant="bodySemibold">{q.label}</Text>
            <Text variant="small" tone="mutedText">
              {q.hint}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {([true, false] as const).map((value) => {
              const on = v[q.key] === value;
              return (
                <Pressable
                  key={String(value)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={value ? "Yes" : "No"}
                  onPress={() => setV({ ...v, [q.key]: value })}
                  style={({ pressed }) => ({
                    minWidth: 96,
                    minHeight: 44,
                    paddingHorizontal: 16,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    borderRadius: radius.md,
                    borderCurve: "continuous",
                    borderWidth: 1,
                    borderColor: on ? t.primary : pressed ? t.tealText : t.border,
                    backgroundColor: on ? t.primary : t.card,
                  })}
                >
                  {on && <Icon name="check" size={16} color={t.white} />}
                  <Text variant="bodySemibold" tone={on ? "white" : "ink"}>
                    {value ? "Yes" : "No"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <Text variant="small" tone="mutedText">
        Either answer is fine. Once saved, a change goes through the volunteer coordinator.
      </Text>
      <Button
        label="Save my answers"
        icon="check"
        block
        disabled={v.photo === null || v.video === null || !changed}
        loading={save.isPending}
        onPress={() => v.photo !== null && v.video !== null && save.mutate({ photo: v.photo, video: v.video })}
      />
    </View>
  );
}
