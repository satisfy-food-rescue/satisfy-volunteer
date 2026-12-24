# Deploying on Coolify

Production runs as two Coolify resources on Satisfy's own server: a Postgres database and the app, built from this repository's `Dockerfile`. A third, optional resource runs the sales demo from the same image. The native app (`mobile/`) is built and shipped separately with EAS; see `mobile/README.md`.

The image has nothing environment-specific baked in. On start, the container applies pending migrations (`prisma migrate deploy`), then starts Next.js, which bootstraps the database and is ready to serve. The production domain is shown below as `volunteer.satisfyfoodrescue.org.nz`; substitute the real one once it is confirmed.

## 1. Database

New resource > Database > PostgreSQL 17. Keep it on the internal network (no public port). Turn on scheduled backups (daily, keep at least 14) to S3-compatible storage; Garage on the same server works but an off-server target is better. Copy the internal connection URL.

## 2. Email (Resend)

1. In Resend, add the sending domain (`satisfyfoodrescue.org.nz`) and add the DNS records it gives you (SPF, DKIM, and the return-path MX). Wait until it shows Verified.
2. Create an API key with "Sending access" for that domain only.
3. Decide the sender (`EMAIL_FROM`) and the coordinator inbox (`COORDINATOR_EMAIL`). Replies to any volunteer email go to the coordinator inbox. Coordinator alerts go to each coordinator's own address by their type (Admin > Coordinators), and to the coordinator inbox only when no active coordinator's type covers them.

## 3. Google sign-in (optional)

In Google Cloud Console > Google Auth Platform:

- **Branding**: app name "Satisfy Volunteers", support email, home page `https://volunteer.satisfyfoodrescue.org.nz`, privacy policy `https://volunteer.satisfyfoodrescue.org.nz/privacy`, terms of service `https://volunteer.satisfyfoodrescue.org.nz/terms`, authorised domain `satisfyfoodrescue.org.nz`. A logo makes Google verify the branding first, which takes a few days.
- **Audience**: External, then Publish app. While it is in testing only listed test users can sign in.
- **Data access**: nothing to add. The app asks only for `openid` and `email`, which need no review.
- **Clients** > Create client > Web application. Authorised redirect URI: `https://volunteer.satisfyfoodrescue.org.nz/auth/google/callback`. Copy the client id and secret straight away: Google shows the secret only once.

Without them the Google button is simply hidden, on the website and in the app. For local development, make a second web client with the redirect URI `http://localhost:3000/auth/google/callback` rather than adding localhost to the production one.

The native app uses this same web client: it opens the website's Google sign-in in the system browser, which hands back to the app. No iOS or Android OAuth clients are needed.

## 4. The native app and the website (optional)

Once each platform knows the app belongs to the site, passkeys and saved passwords made on the website work in the app and the other way round (Google Password Manager and iCloud Keychain), and the emailed sign-in links (`/reset-password`, from "Forgot your password?" and invites) open the app where it is installed, from app 1.0.11:

- **iOS**: set `APPLE_TEAM_ID` (Apple Developer > Membership). The site then serves `/.well-known/apple-app-site-association`, and an iOS build made with `EXPO_PUBLIC_API_URL=https://volunteer.satisfyfoodrescue.org.nz` declares `webcredentials:` and `applinks:volunteer.satisfyfoodrescue.org.nz`. The App ID needs the Associated Domains capability (EAS turns it on when it syncs capabilities). Apple caches the file, so a change can take a day to reach phones.
- **Android**: set `ANDROID_CERT_FINGERPRINTS` to the SHA-256 fingerprints of the upload key (`eas credentials`) and of Google Play's app signing key, comma-separated. Play Console moves the app signing page now and then: search the console for "App signing" and copy the SHA-256 under "App signing key certificate". Or read it from the app as Play delivers it: install it from Play on an Android phone, then `adb shell pm path nz.org.satisfyfoodrescue`, `adb pull` the `base.apk` it names, and `keytool -printcert -jarfile base.apk`. Both are needed: an app installed from Play is signed with Google's key, so without it Play installs get neither the saved passwords nor the links. The site then serves `/.well-known/assetlinks.json` for the package `nz.org.satisfyfoodrescue` (the Android package differs from the iOS bundle id), and the server accepts passkey responses from the app. Android checks the file when the app is installed or updated.

Without them the app hides its passkey button, volunteers sign in with a password or Google, and the emailed links open the website.

## 5. Sign in with Apple (optional)

The App Store requires it alongside Google sign-in in the iOS app. It works on the website, natively in the iOS app, and in the Android app through the system browser, with the same rules as Google: it matches the volunteer by the email Apple shares and never creates an account. People who choose Hide My Email sign in another way once and connect Apple in Sign-in and security (on the website, or under Me in the iOS app); from then on Apple sign-in works on its own.

In Apple Developer > Certificates, Identifiers & Profiles:

- **Identifiers > App IDs** > `nz.org.satisfyfoodrescue.volunteers`: turn on **Sign in with Apple** as a primary App ID (EAS also turns it on when it syncs capabilities, since the app sets `usesAppleSignIn`). Under its Sign in with Apple settings, set the **server-to-server notification endpoint** to `https://volunteer.satisfyfoodrescue.org.nz/api/apple/notifications`, so someone who stops using Apple with Satisfy, or deletes their Apple Account, is disconnected.
- **Identifiers > Services IDs** > register one, e.g. `nz.org.satisfyfoodrescue.volunteers.web`, described as "Satisfy Volunteers" (people see this name). Turn on Sign in with Apple, choose the App ID above as primary, and add the domain `volunteer.satisfyfoodrescue.org.nz` with the return URL `https://volunteer.satisfyfoodrescue.org.nz/auth/apple/callback`.
- **Keys** > create a key with Sign in with Apple, configured for the App ID above. Download the `.p8` file straight away: Apple lets you download it only once.

Then set `APPLE_TEAM_ID` (step 4), `APPLE_SERVICES_ID`, `APPLE_KEY_ID` (shown with the key) and `APPLE_PRIVATE_KEY` (the `.p8` file's contents; line breaks may be written as `\n`). Without all four the Apple button is hidden on the website and in the app.

Apple only accepts HTTPS return URLs, so the website flow cannot be tried against `localhost`; use a staging copy with its own Services ID and return URL. The iOS app's native sign-in needs a development or release build (in Expo Go, Apple vouches for Expo Go instead, so the app hides the button).

## 6. The app

New resource > Application > from this GitHub repository, branch `main`, build pack **Dockerfile**. Port 3000. Set the domain to `https://volunteer.satisfyfoodrescue.org.nz` (Coolify issues the TLS certificate).

Environment variables (runtime, not build arguments):

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Internal URL from step 1 |
| `APP_URL` | `https://volunteer.satisfyfoodrescue.org.nz` (must match the domain: passkeys and links depend on it) |
| `RESEND_API_KEY` | From step 2 |
| `EMAIL_FROM` | e.g. `Satisfy Food Rescue <volunteering@satisfyfoodrescue.org.nz>` |
| `COORDINATOR_EMAIL` | e.g. `volunteering@satisfyfoodrescue.org.nz` |
| `CRON_SECRET` | `openssl rand -hex 32` |
| `BOOTSTRAP_ADMIN_EMAIL` | The coordinator's email (Phillipa). Only used while there is no active admin, so it is safe to leave set |
| `BOOTSTRAP_ADMIN_NAME` | e.g. `Phillipa` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From step 3, optional |
| `APPLE_TEAM_ID`, `ANDROID_CERT_FINGERPRINTS` | From step 4, optional |
| `APPLE_SERVICES_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | From step 5, optional |
| `POSTHOG_KEY`, `POSTHOG_HOST` | From "Error reporting" below, optional |
| `EXPO_ACCESS_TOKEN` | Only if the Expo project has enhanced push security turned on |

The app refuses to start in production without `APP_URL`, `RESEND_API_KEY` and `CRON_SECRET`, and says which one is missing in the deployment log.

Leave Coolify's health check on: the image's `HEALTHCHECK` calls `/api/health`. For uptime monitoring use `/api/health/ready`, which also checks the database.

Deploy. The log should end with `[bootstrap] created the starting routes, shift types and training modules` and `[bootstrap] created admin …` on the first boot.

## 7. Hourly jobs

In the app resource: Scheduled Tasks > Add.

- Name: `tick`
- Command: `node scripts/cron-tick.mjs`
- Frequency: `0 * * * *` (hourly)

It runs inside the app container, so it reaches the server on localhost with the same `CRON_SECRET`. A successful run logs `200 {"ok":true,…}` with what each job did. The jobs are idempotent, so running one by hand (Coolify's "Execute now") is always safe.

## 8. First sign-in

The bootstrap admin has no password. They open the site, choose "Set up your password" (on the front page, or under Sign in), enter their email and follow the link. Or they use "Continue with Google" if Google is set up and the email is their Google account. From Sign-in and security (their name at the bottom of the sidebar) they can add a passkey.

They then add volunteers from Volunteers > Add volunteer, which emails each one an invite. Volunteers who were added without an invite can use "First time here?" themselves. Other coordinators are added from Coordinators (under Set-up in the sidebar), which emails them an invite too; nobody needs to edit the database.

## Error reporting (optional)

Unexpected errors in the server, in browsers and in the native app can go to [PostHog](https://posthog.com) as well as the log. It is off until `POSTHOG_KEY` is set, and that one key switches on all three: browsers and the app ask the server where to send a report when they have one.

1. Create a PostHog project for Satisfy. A report from a browser or phone arrives from that person's internet (IP) address, and PostHog keeps it unless **Discard client IP data** is on in the project's settings. Satisfy leaves it off, and the privacy policy says the address is kept, so change the policy ("Error reports" in `src/app/privacy/page.tsx`) and `mobile/APP-REVIEW.md` whenever you change the setting.
2. The privacy policy (`/privacy`) already lists PostHog. If you turn this on, the policy says volunteers are emailed about significant changes. Update the app's privacy answers in App Store Connect and Google Play Console too: crash data, collected to keep the app working and not used for tracking. Each report is kept with an IP address, which can point to a person, so while the setting above is off do not tell Apple the crash data is "not linked" to them.
3. Copy the **project API key** (`phc_...`) into `POSTHOG_KEY`. It is made to be public. Never use a personal API key (`phx_...`): the server refuses to start with one, because browsers are handed this value.
4. Set `POSTHOG_HOST` only if the project is not on PostHog's US Cloud, e.g. `https://eu.i.posthog.com`.
5. Redeploy. The website reports from then on. The native app does once people have a version with the reporting in it (`mobile/README.md`).

What a report holds is decided in one place, `packages/core/src/error-report.ts`: the error's name, message and stack trace, the route (`/admin/volunteers/[id]`, never the id), and the kind of browser or phone. The IP address is not decided there: it comes with the connection, not in the report. A report never holds a volunteer's id, cookies, form contents or page address, and email addresses, phone numbers, ids and tokens are taken out of messages. A name in a message cannot be recognised, so the code must not put one there. Browser and app stack traces are of the minified code, because source maps are not uploaded.

To turn it off, clear `POSTHOG_KEY` and redeploy.

## Demo deployment (optional)

A second application from the same repository with:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | A separate database (never production's) |
| `APP_URL` | The demo domain, e.g. `https://demo.volunteer.satisfyfoodrescue.org.nz` |
| `DEMO_MODE` | `1` |
| `CRON_SECRET` | Any random value |

No email or Google settings are needed: the demo never sends email. Push notifications do reach phones signed in to the demo in the native app, which is how it is shown to people. It regenerates its data on every start, and the same hourly scheduled task regenerates it when the New Zealand date changes. The seed only replaces a database that holds nothing but demo data (one it seeded before, or one with no volunteers or applications yet), so pointing the demo at production data by mistake stops the demo from starting rather than wiping it. Without `DEMO_MODE`, production never runs the seed at all.

## Operations

- **Deploys** apply migrations before the new server starts. A migration that fails stops the deploy and the previous container keeps serving.
- **Rollback**: redeploy the previous commit in Coolify. Migrations are forward-only, so a rollback across a schema change needs the down step written by hand. Keep migrations additive (add, backfill, then remove in a later release) to avoid this.
- **Undelivered email and push** shows in Admin > Outbox under "Not delivered", with the provider's error. The hourly job retries for two days. A sign-in link that failed cannot be retried (links are never stored), so send a new one from the volunteer's profile.
- **Signing someone out everywhere**: deactivate them (Volunteers > profile > Account). Reactivating restores their account but not their regular slots.
- **Logs**: Coolify > the app > Logs. Email problems log as `[email]`, job failures as `[tick]`, sign-in problems as `[google]`, `[apple]` or `[passkey]`, error reports that could not be sent as `[posthog]`. With error reporting on, unexpected errors are in PostHog too.
