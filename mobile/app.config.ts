import type { ExpoConfig } from "expo/config";
import { AndroidConfig, withAndroidStyles, type ConfigPlugin } from "expo/config-plugins";

// The Expo project (EAS builds, push tokens, OTA updates). Not a secret.
const projectId = "e8a98cba-bf1c-44a2-a796-7513d0de96b0";

const TEAL = "#106379";

// Saved passwords and passkeys are shared with the website, and the emailed
// sign-in links (/reset-password) open in the app, so the phone needs to know
// the app belongs to the site. The site serves the matching
// apple-app-site-association (it needs APPLE_TEAM_ID set) and assetlinks.json
// (ANDROID_CERT_FINGERPRINTS). Only for an HTTPS API: development against a
// local server has neither.
const apiUrl = process.env.EXPO_PUBLIC_API_URL;
const webHost = apiUrl?.startsWith("https://") ? new URL(apiUrl).host : null;

// Android 15 and later lay out a TextView by its glyphs' drawn bounds once an
// app targets SDK 35 (TextView#setUseBoundsForWidth), but React Native still
// measures text by advance width. Where a glyph draws past its advance, as
// Montserrat's often do, shrink-wrapped text no longer fits the box it was
// measured for: the last word wraps onto a second line the box clips ("All
// done" showed "All"). Drawing by advance width again matches the measurement.
// The style extends AppCompat's own TextView style, which AppTheme otherwise
// uses.
const TEXT_VIEW_STYLE = { name: "AppTextView", parent: "Widget.AppCompat.TextView" };

const withTextMeasuredByAdvance: ConfigPlugin = (config) =>
  withAndroidStyles(config, (config) => {
    let xml = AndroidConfig.Styles.assignStylesValue(config.modResults, {
      add: true,
      parent: TEXT_VIEW_STYLE,
      name: "android:useBoundsForWidth",
      value: "false",
      targetApi: "35",
    });
    xml = AndroidConfig.Styles.assignStylesValue(xml, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: "android:textViewStyle",
      value: `@style/${TEXT_VIEW_STYLE.name}`,
    });
    config.modResults = xml;
    return config;
  });

const config: ExpoConfig = {
  // The label under the icon on the home screen. The store listings carry the
  // full "Satisfy Volunteers" name; that is set in App Store Connect and Play.
  name: "Satisfy",
  slug: "satisfy-volunteers",
  owner: "malinmw",
  scheme: "satisfy",
  version: "1.0.12",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "./assets/images/icon.png",
  ios: {
    // Must match NATIVE_IOS_APP_ID in src/lib/native-app.ts.
    bundleIdentifier: "nz.org.satisfyfoodrescue.volunteers",
    icon: "./assets/satisfy.icon",
    supportsTablet: false,
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
    // Sign in with Apple, natively. EAS turns the capability on for the App
    // ID when it syncs capabilities. Android signs in with Apple in the
    // system browser instead.
    usesAppleSignIn: true,
    ...(webHost ? { associatedDomains: [`webcredentials:${webHost}`, `applinks:${webHost}`] } : {}),
  },
  android: {
    // Not the iOS bundle id: nz.org.satisfyfoodrescue.volunteers is taken on
    // Google Play by another developer account, and Satisfy's Play app is
    // registered as nz.org.satisfyfoodrescue. Must match
    // NATIVE_ANDROID_PACKAGE in src/lib/native-app.ts.
    package: "nz.org.satisfyfoodrescue",
    adaptiveIcon: {
      backgroundColor: TEAL,
      foregroundImage: "./assets/images/android-icon-foreground.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    // Emailed sign-in links open the app. Verified against the site's
    // assetlinks.json, which must list the certificate the installed app is
    // signed with, or Android opens them in the browser.
    ...(webHost
      ? {
          intentFilters: [
            {
              action: "VIEW",
              autoVerify: true,
              data: [{ scheme: "https", host: webHost, pathPrefix: "/reset-password" }],
              category: ["BROWSABLE", "DEFAULT"],
            },
          ],
        }
      : {}),
  },
  plugins: [
    "expo-router",
    [
      "expo-splash-screen",
      {
        backgroundColor: TEAL,
        image: "./assets/images/splash-icon.png",
        imageWidth: 180,
        dark: { backgroundColor: TEAL, image: "./assets/images/splash-icon.png" },
      },
    ],
    "expo-secure-store",
    "expo-apple-authentication",
    // Photos and maps for a harvest's site form. No video, so no microphone.
    [
      "expo-image-picker",
      {
        photosPermission: "Coordinators can add photos and maps to a harvest's site form.",
        cameraPermission: "Coordinators can take photos of a harvest site for its site form.",
        microphonePermission: false,
      },
    ],
    ["expo-notifications", { color: TEAL, defaultChannel: "default" }],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: { eas: { projectId } },
  runtimeVersion: { policy: "appVersion" },
  updates: { url: `https://u.expo.dev/${projectId}` },
};

export default withTextMeasuredByAdvance(config);
