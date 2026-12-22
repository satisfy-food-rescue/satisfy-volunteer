import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Alert, Linking, View } from "react-native";

import type { UploadedSiteImage } from "@satisfy/core/api";
import { MAX_IMAGE_CAPTION, MAX_SITE_FORM_IMAGES, type SiteFormImage } from "@satisfy/core/site-form";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { uploadSiteImage } from "@/lib/queries";
import { radius, useTheme } from "@/theme";

import { SiteImage } from "./site-image";

// Compatible turns an iPhone's HEIC into a JPEG, which the server reads.
const OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  quality: 0.7,
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

/** Takes or picks photos, uploads them one by one and hands each to its
 *  question. They join the form when it is saved. */
export function useImageUploads(count: number, onAdded: (field: string, image: UploadedSiteImage) => void) {
  const toast = useToast();
  const [waiting, setWaiting] = useState<{ field: string; left: number } | null>(null);

  const upload = async (field: string, assets: ImagePicker.ImagePickerAsset[]) => {
    try {
      for (const [i, asset] of assets.entries()) {
        setWaiting({ field, left: assets.length - i });
        onAdded(field, await uploadSiteImage(asset.uri));
      }
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "That image did not upload. Try again.", "error");
    } finally {
      setWaiting(null);
    }
  };

  const room = MAX_SITE_FORM_IMAGES - count;
  const full = () => {
    if (room > 0) return false;
    toast.show(`A form can have up to ${MAX_SITE_FORM_IMAGES} images.`, "error");
    return true;
  };

  return {
    busy: waiting !== null,
    waitingFor: (field: string) => (waiting?.field === field ? waiting.left : 0),
    take: async (field: string) => {
      if (full()) return;
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("The camera is turned off for this app", "Turn it on in Settings to take photos of the site.", [
          { text: "Not now", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings() },
        ]);
        return;
      }
      try {
        const r = await ImagePicker.launchCameraAsync(OPTIONS);
        if (!r.canceled) await upload(field, r.assets);
      } catch {
        // A simulator, or a phone whose camera is in use.
        toast.show("The camera isn't available. Choose a photo instead.", "error");
      }
    },
    // The system's own picker, which needs no permission.
    choose: async (field: string) => {
      if (full()) return;
      try {
        const r = await ImagePicker.launchImageLibraryAsync({ ...OPTIONS, allowsMultipleSelection: true, selectionLimit: room, orderedSelection: true });
        if (!r.canceled) await upload(field, r.assets.slice(0, room));
      } catch {
        toast.show("That photo could not be opened. Try another.", "error");
      }
    },
  };
}

/** The photos and maps under one question, each with a caption. */
export function SiteFormImages({
  field,
  label,
  images,
  onChange,
  uploads,
  disabled,
}: {
  field: string;
  label: string;
  images: SiteFormImage[];
  onChange: (change: (images: SiteFormImage[]) => SiteFormImage[]) => void;
  uploads: ReturnType<typeof useImageUploads>;
  disabled: boolean;
}) {
  const t = useTheme();
  const waiting = uploads.waitingFor(field);
  return (
    <View style={{ gap: 12 }}>
      {images.map((image, i) => (
        <View key={image.id} style={{ gap: 10, padding: 10, borderRadius: radius.lg, borderCurve: "continuous", borderWidth: 1, borderColor: t.border }}>
          <SiteImage image={image} label={image.caption || `${label}, image ${i + 1}`} />
          <Field label="Caption" optional value={image.caption} onChangeText={(caption) => onChange((all) => all.map((x) => (x.id === image.id ? { ...x, caption } : x)))} maxLength={MAX_IMAGE_CAPTION} />
          <View style={{ flexDirection: "row" }}>
            <Button label="Remove" icon="trash" variant="ghost" size="md" onPress={() => onChange((all) => all.filter((x) => x.id !== image.id))} accessibilityHint={`Removes image ${i + 1} from ${label}`} />
          </View>
        </View>
      ))}
      {!disabled && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button label={waiting > 1 ? `Adding ${waiting} images` : waiting === 1 ? "Adding image" : "Add images"} icon="image" variant="outline" size="md" loading={waiting > 0} disabled={uploads.busy} onPress={() => uploads.choose(field)} accessibilityHint={`Chooses photos or maps for ${label}`} />
          <Button label="Take photo" icon="camera" variant="outline" size="md" disabled={uploads.busy} onPress={() => uploads.take(field)} accessibilityHint={`Opens the camera for ${label}`} />
        </View>
      )}
    </View>
  );
}
