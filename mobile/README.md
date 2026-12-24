# Satisfy Volunteers: native app

The volunteer app for iOS and Android, built with Expo SDK 58 and Expo Router. It covers everything a volunteer does on the web app (`/app`): Home, booking and cancelling shifts, covering gaps, training (online modules and in-person sessions), the regular slot and Mark me away, the harvest pool, harvest site inductions, Harvest attendance for a harvest's lead, and the profile.

Coordinators also get their day-to-day work: Today (who is on, gaps, applications), the roster week by week with drafts, a shift's crew (add, take off, call, mark attended or no-show), publishing and cancelling, harvest leads, volunteers with their profiles (roles, marking away, recording training, notes and a call log), applications, absences, training session attendance and announcements. A coordinator who does not volunteer gets Today, Roster, Volunteers and Me as tabs; one who also volunteers keeps the volunteer tabs, with Admin in place of Cover. Set-up (shift types, agreements, resources, email wording, settings), planning and editing shifts, and reports stay on the website, which each screen links to.

It talks to the Next.js app at the repo root through `/api/mobile/*`. The contract both sides compile against is `packages/core/src/api.ts`; see "Native app API" in the root README.

## Run it

Requires Node 26 and pnpm (Corepack picks the pinned version). Start the web app first, then the app:

```bash
pnpm dev
```

```bash
cd mobile && pnpm install && pnpm start
```

Press `i` for the iOS simulator or `a` for an Android emulator, or scan the QR code with Expo Go on a phone on the same network. In development the app finds the API on the machine running Metro, port 3000, so a simulator, an emulator and a real phone all work without configuration (`src/lib/config.ts`). On an Android emulator that cannot reach your LAN address, run `adb reverse tcp:8081 tcp:8081 && adb reverse tcp:3000 tcp:3000` and open `exp://localhost:8081`.

Sign in with a demo volunteer's email and the password `kai-rescue-demo` (see the root README), or start the web app with `DEMO_MODE=1` to get the persona picker instead. Sign in as Phillipa for the coordinator screens.

Volunteers sign in the same ways as on the website: a password, Google, Apple, or a passkey. The app asks the server which are on (`GET /api/mobile/auth/config`) and shows only those. Google opens the website's sign-in in the system browser, which hands back to `satisfy://auth`; in development that only works in a simulator on the machine running the web app, with `APP_URL` matching the address the app uses. Apple signs in natively on iOS (`expo-apple-authentication`, with the Sign in with Apple capability from `usesAppleSignIn`) and through the system browser on Android, like Google; on iOS it needs a development or release build, since in Expo Go Apple vouches for Expo Go rather than Satisfy, so the button is hidden there (see DEPLOY.md, step 5). Passkeys need a development or release build (`react-native-passkeys` is native, so Expo Go hides the button) and an HTTPS server that vouches for the app (see DEPLOY.md, step 4).

The sign-in links the website emails (`https://<site>/reset-password?token=...`, from "Forgot your password?" and invites) open the app's own "Choose a password" screen in a release build, through universal links and Android App Links verified against the same files. In development, open one with the app's scheme instead: `xcrun simctl openurl booted "satisfy://reset-password?token=<token>"`. Expo Go drops a link that starts it from closed, so test that in a development build.

Expo Go runs everything except push on Android, which Expo Go no longer supports; the Me tab says so. Push works on a real iPhone in Expo Go, and on both platforms in development and release builds.

## Checks

```bash
pnpm lint
```

```bash
pnpm typegen && pnpm typecheck
```

```bash
pnpm test
```

```bash
pnpm check:deps
```

`typegen` writes Expo Router's route types so `tsc` checks every link; `pnpm start` also writes them. `check:deps` confirms every package matches the Expo SDK. CI runs all of these plus an `expo export` for both platforms (`.github/workflows/ci.yaml`, job "Native app").

## How it is put together

```
app.config.ts            name, bundle ids, icons, splash, plugins
eas.json                 build profiles: development, preview, production
assets/satisfy.icon      iOS 26 Liquid Glass icon (Icon Composer bundle)
scripts/                 icon and store graphic generation, route type generation
store-screenshots/       App Store and Google Play listing graphics
src/app                  routes only (Expo Router)
  _layout.tsx            fonts, splash, auth gate, notification taps
  sign-in.tsx            password, Google, Apple and passkey sign-in; the persona picker on the demo
  (tabs)/_layout.tsx     native tab bar with badges
  (tabs)/(home,shifts,cover,training,me,harvest,admin,roster,people)/
                         one stack per tab, sharing shift/[id], module/[code], slot, harvest, induction,
                         agreements, resources, attendance and the coordinator screens under admin/.
                         Harvest is a tab only for harvest-only volunteers, in place of Shifts and Cover;
                         Admin, Roster and Volunteers are tabs only for coordinators
  mark-away.tsx, role-request.tsx           form sheets
  manage/                coordinator form sheets: away, roles, training, contact, notes, cancel-shift,
                         lead, decline
src/screens              screen bodies the routes render (coordinator screens in admin/)
src/components           UI primitives (ui/), shift cards and actions, brand graphics
src/lib                  API client, auth, queries, push, deep links, error reports
src/theme.ts             design tokens
```

- **Its own pnpm project.** `mobile/` has its own lockfile and `pnpm-workspace.yaml`. Expo SDK 58 pins React 19.3.0, which need not match the web app's React, and one shared `node_modules` would load two copies of React. Shared code comes from `packages/core` through a `link:` dependency, which Metro watches (`metro.config.js`).
- **Data.** TanStack Query over a small `fetch` client (`src/lib/api.ts`) with the session token from the Keychain or Keystore (`expo-secure-store`). Every screen handles loading, error, empty and content, keeps showing data when a refresh fails, and refreshes when it comes back into view. After any action the whole cache is refreshed, because a booking changes Home, Shifts, Cover and the tab badges at once; the button stays busy until the screen shows the result.
- **Rules stay on the server.** What a shift's button does (book, cover, cancel, blocked by training or a missing role, full, cancelled) arrives as `ShiftAction` from the API, so the app never re-implements the booking rules.
- **Native controls.** Native tabs (Liquid Glass on iOS 26, Material on Android), native stack headers, form sheets, the system date picker and SwiftUI and Compose switches through `@expo/ui`. Icons are SF Symbols on iOS and Material Symbols on Android, chosen by meaning in `src/components/ui/icon.tsx`.
- **Patched dependency.** `patches/` holds a pnpm patch to react-native-screens that stops iOS 26 tab labels from opening clipped and low on a signed-in cold start. Why it is needed is in `pnpm-workspace.yaml`. Check it still applies, and whether it is still needed, whenever react-native-screens changes.
- **Brand.** Colours, type and radii are the web theme's (`src/app/globals.css`), with a dark palette added. Montserrat throughout. The logo, food icons and waves are the web's vector paths drawn with `react-native-svg`. The app icon, Android adaptive icon and splash are rendered from the same paths: `node scripts/generate-icons.mjs` from the repo root.
- **Push.** After sign-in the app asks for notification permission and registers its Expo push token. Tapping a notification opens the screen its `url` points to; web paths such as `/app/shifts/abc` map to app screens in `src/lib/links.ts`.
- **Error reports.** `src/lib/error-reporting.ts` sends crashes in the JavaScript, promises nobody caught and screens that failed to draw to PostHog. The server the app talks to switches it on (`POSTHOG_KEY`, see DEPLOY.md), so there is nothing to set in EAS. Until something breaks, PostHog is not contacted. A crash in native code is not caught, and nothing is reported in development or for a request that failed.

## Releasing with EAS

The app is linked to the Expo project `@malinmw/satisfy-volunteers`; its id is in `app.config.ts`. Run the scripts below from `mobile/` with `pnpm`. They use the latest EAS CLI through `npx`, as Expo recommends; `eas.json` sets the minimum version. EAS uploads only `mobile/` and `packages/`, as set by the `.easignore` at the repo root; if the app starts using another folder of the repo, add it there.

Once, before the first preview or production build:

1. Set the API URL (the deployed web app) as an EAS environment variable for each environment you build, for example `npx eas-cli@latest env:create --name EXPO_PUBLIC_API_URL --value https://<host> --environment preview --visibility plaintext`. Builds and updates for `preview` or `production` refuse to run without it, because the app would otherwise talk to `localhost`.
2. `npx eas-cli@latest credentials` sets up signing and the APNs key for push. It asks for your Apple account. For passkeys, saved passwords and emailed links, give the server the Apple team id and the Android signing fingerprints it shows, plus Google Play's app signing fingerprint (DEPLOY.md, step 4).
3. For iPhone test builds, register each test phone with `pnpm devices` (it gives a link to open on the phone). Android test builds install on any phone.
4. Before the first App Store submission, and whenever Apple asks for information, follow `APP-REVIEW.md` (reviewer account, screen recording, the text for App Review Information).
5. Both stores need a privacy policy URL before the first submission: enter `https://volunteer.satisfyfoodrescue.org.nz/privacy` in App Store Connect (App Privacy) and in Google Play Console (App content, then Privacy policy). The app links the same page, and the terms of use, from the sign-in screen and Me.

| Script | What it does |
| --- | --- |
| `pnpm build:preview` | Test builds for both platforms, installable straight from the link EAS gives (an `.apk` on Android). |
| `pnpm build:production` | Store builds for both platforms. The build number goes up automatically. |
| `pnpm submit` | Sends the latest store builds to TestFlight and Google Play. The first run asks for the App Store Connect app and a Google Play service account key, and offers to save them. |
| `pnpm release` | `build:production` and `submit` in one go: builds, then submits when each build finishes. |
| `pnpm update:preview` | Publishes the current JavaScript to installed preview builds over the air, using the last commit message as the update message. It clears Metro's cache first: Metro caches `EXPO_PUBLIC_*` values, so a cache left by `pnpm start` would otherwise ship the development API URL. |
| `pnpm update:production` | The same for the store apps. |
| `pnpm devices` | Registers an iPhone for preview builds. |

The store listing graphics live in `store-screenshots/`:

- `ios/6.9-inch` (1320x2868) and `ios/6.3-inch` (1206x2622): the App Store screenshots. They frame the raw simulator captures in `ios/raw/<size>` (iPhone 17 Pro Max and iPhone 17 Pro, signed in as Margaret on a `DEMO_MODE=1` server, light mode, status bar overridden to 9:41 with `xcrun simctl status_bar`, Expo Go's tools button turned off).
- `android/icon-512.png` (512x512, 32-bit PNG): the Google Play app icon, rendered by `node mobile/scripts/generate-icons.mjs` from the repo root.
- `android/feature-graphic.png` (1024x500, 24-bit PNG): the Google Play feature graphic.
- `android/phone` (1440x2560, 9:16, 24-bit PNG): the Google Play phone screenshots. They frame the raw emulator captures in `android/raw` (1080x2400, a release build on the Medium Phone emulator, signed in as Margaret on a `DEMO_MODE=1` server, status bar in demo mode at 9:41).

`node mobile/scripts/generate-store-graphics.mjs` from the repo root redraws the feature graphic and the framed screenshots for both stores, then checks every graphic against Play's and the App Store's size and format rules. A new capture in `android/raw` or `ios/raw/<size>` (with a headline in the script) or a changed headline only needs a rerun.

Over-the-air updates only reach builds of the same app version (`version` in `app.config.ts`). Anything that changes native code (a new Expo package, a config plugin, the SDK) needs a new build, not an update. The iOS bundle id is `nz.org.satisfyfoodrescue.volunteers` and the Android package is `nz.org.satisfyfoodrescue` (the bundle id was already taken on Google Play by another developer account). Neither can change after the first store upload, and both are repeated for the server in `src/lib/native-app.ts`.
