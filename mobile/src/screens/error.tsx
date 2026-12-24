import type { ErrorBoundaryProps } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { View } from "react-native";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { reportError } from "@/lib/error-reporting";
import { useTheme } from "@/theme";

/** In place of the app when a screen fails to draw. It sits outside the app's
 *  providers, so it uses none of them. */
export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const t = useTheme();
  useEffect(() => {
    void reportError(error, "boundary");
    // The splash is still up when the app failed as it opened.
    SplashScreen.hideAsync().catch(() => {});
  }, [error]);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24, backgroundColor: t.background }}>
      <Icon name="alert" size={36} color={t.mutedText} />
      <Text variant="heading" center>
        Something went wrong
      </Text>
      <Text variant="body" tone="mutedText" center>
        This screen could not load. Please try again. If it keeps happening, tell your volunteer coordinator which screen it was.
      </Text>
      <Button label="Try again" variant="outline" onPress={() => void retry()} />
    </View>
  );
}
