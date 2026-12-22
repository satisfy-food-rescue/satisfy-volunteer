import { Image } from "expo-image";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { authHeaders } from "@/lib/api";
import { API_URL } from "@/lib/config";
import { radius, TAP, useTheme } from "@/theme";

import { Icon } from "./ui/icon";

type Stored = { id: string; width: number; height: number };

/** The picture never changes, so it stays in the cache by its id. */
const sourceOf = (id: string) => ({ uri: `${API_URL}/api/mobile/site-images/${encodeURIComponent(id)}`, headers: authHeaders(), cacheKey: `site-image-${id}` });

/** A site form's photo or map, whole. Tapping it opens it full screen, to
 *  zoom in on a map. */
export function SiteImage({ image, label }: { image: Stored; label: string }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel={label} accessibilityHint="Opens it full screen" style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
        <Image
          source={sourceOf(image.id)}
          contentFit="contain"
          transition={150}
          accessibilityIgnoresInvertColors
          // A tall photo stops short of filling the screen.
          style={{ width: "100%", aspectRatio: Math.max(image.width / image.height, 0.8), borderRadius: radius.lg, borderCurve: "continuous", backgroundColor: t.muted }}
        />
      </Pressable>
      <Modal visible={open} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        <Viewer image={image} label={label} onClose={() => setOpen(false)} />
      </Modal>
    </>
  );
}

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

/** Pinch or double tap to zoom, drag to look around. */
function Viewer({ image, label, onClose }: { image: Stored; label: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // The picture's size on screen before zooming, so a drag stops at its edge.
  const fit = Math.min(width / image.width, height / image.height);
  const shown = { width: image.width * fit, height: image.height * fit };

  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const start = useSharedValue({ scale: 1, x: 0, y: 0 });

  const clamp = (value: number, size: number, room: number, s: number) => {
    "worklet";
    const most = Math.max(0, (size * s - room) / 2);
    return Math.min(most, Math.max(-most, value));
  };
  const remember = () => {
    "worklet";
    start.set({ scale: scale.get(), x: x.get(), y: y.get() });
  };
  const pinch = Gesture.Pinch()
    .onStart(remember)
    .onUpdate((e) => {
      const next = Math.min(MAX_SCALE, Math.max(1, start.get().scale * e.scale));
      scale.set(next);
      x.set(clamp((start.get().x * next) / start.get().scale, shown.width, width, next));
      y.set(clamp((start.get().y * next) / start.get().scale, shown.height, height, next));
    });
  const pan = Gesture.Pan()
    .onStart(remember)
    .onUpdate((e) => {
      x.set(clamp(start.get().x + e.translationX, shown.width, width, scale.get()));
      y.set(clamp(start.get().y + e.translationY, shown.height, height, scale.get()));
    });
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      scale.set(withTiming(scale.get() > 1 ? 1 : DOUBLE_TAP_SCALE, { duration: 200 }));
      x.set(withTiming(0, { duration: 200 }));
      y.set(withTiming(0, { duration: 200 }));
    });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }] }));

  return (
    // A modal is its own window, so gestures need a root of their own.
    <GestureHandlerRootView style={styles.viewer}>
      <GestureDetector gesture={Gesture.Race(doubleTap, Gesture.Simultaneous(pinch, pan))}>
        <Animated.View style={[StyleSheet.absoluteFill, style]}>
          <Image source={sourceOf(image.id)} contentFit="contain" accessible accessibilityLabel={label} accessibilityIgnoresInvertColors style={StyleSheet.absoluteFill} />
        </Animated.View>
      </GestureDetector>
      <View style={{ position: "absolute", top: insets.top + 8, right: 16 }}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={({ pressed }) => [styles.close, { opacity: pressed ? 0.7 : 1 }]}>
          <Icon name="close" size={18} color={styles.closeIcon.color} />
        </Pressable>
      </View>
    </GestureHandlerRootView>
  );
}

// Black behind a full-screen photo in light and dark mode alike, as in the
// phone's own photo viewer.
const styles = StyleSheet.create({
  viewer: { flex: 1, backgroundColor: "black" },
  close: { width: TAP, height: TAP, borderRadius: TAP / 2, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(60,60,60,0.75)" },
  closeIcon: { color: "white" },
});
