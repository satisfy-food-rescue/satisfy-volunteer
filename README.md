# Satisfy Volunteers

Volunteer management for Satisfy Food Rescue (Rangiora, North Canterbury), built by Awhina Tech. Three surfaces: a volunteer web app (`/app`) that works from a phone to a desktop, a desktop coordinator admin (`/admin`), and the native volunteer app in `mobile/` (Expo), which talks to the same server. Signed-out visitors land on a public front page (`/`) that explains the volunteer roles and leads to signing up or signing in. Volunteers book shifts and cover gaps, keep their training current and mark themselves away; coordinators run the roster, training, harvests, applications and communication.

The same code runs production and the sales demo. `DEMO_MODE=1` turns on the persona picker, regenerates demo data every day and sends no email. See [DEMO.md](DEMO.md) for the walkthrough and [DEPLOY.md](DEPLOY.md) for running it on Coolify.

## Run it locally

Requires Node 26, pnpm (Corepack picks the pinned version: `corepack enable`) and Docker.

```bash
docker compose up -d db      # Postgres 17 on localhost:5435
cp .env.example .env         # the defaults work for local development
pnpm install
pnpm db:deploy               # apply migrations
pnpm db:seed                 # fill the database with the demo data
pnpm dev                     # http://localhost:3000
```

Sign in as one of the demo people with the password `kai-rescue-demo` (`DEMO_PASSWORD` in `src/lib/personas.ts`; demo data only):

| Email | Who |
| --- | --- |
| `phillipa@satisfyfoodrescue.org.nz` | Coordinator (admin): gaps, overdue training, applications, the Outbox |
| `margaret.fairweather@example.nz` | Regular warehouse volunteer, Tuesday and Thursday, one refresher due soon |
| `tony.ratana@example.nz` | Driver help, Manual Handling overdue so route shifts are blocked |
| `jess.moorhouse@example.nz` | Approved two days ago, no training yet, needs an initial visit |
| `emma.whitcombe@example.nz` | Harvest pool only, leading today's harvest |
| `dave.hollis@example.nz` | Employee: staff driver on the Rangiora / Kaiapoi route, read-only roster |

Or set `DEMO_MODE=1` in `.env` for the one-click persona picker. Without `RESEND_API_KEY`, emails are printed to the dev server console, so sign-in links can be copied from there. The demo data is relative to today; `pnpm db:seed` regenerates it.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Dev server on port 3000 |
| `pnpm build` / `pnpm start` | Production build (`output: "standalone"`) and the standalone server, as the Docker image runs it |
| `pnpm lint` / `pnpm typecheck` | ESLint and TypeScript |
| `pnpm test` | Unit tests (Vitest, `tests/unit`), no database |
| `pnpm test:integration` | Outbox, push, sign-in links, the app's sign-in handoff and jobs against Postgres (`satisfy_test`, created automatically) |
| `pnpm test:e2e` | Playwright against a production build with real sign-in (`satisfy_e2e`, recreated each run) on port 3200; set `E2E_PORT` to run beside another checkout |
| `pnpm test:smoke` | Every page as every persona and every native app endpoint, against a running demo server (see CI) |
| `pnpm db:migrate` | Create and apply a migration after editing `prisma/schema.prisma` |
| `pnpm db:deploy` | Apply pending migrations (what the container does on start) |
| `pnpm db:seed` | Replace the local database with the demo data. Refuses to run against production, or to replace people it did not create (`pnpm db:reset` starts from scratch). |
| `pnpm db:reset` | Drop, migrate and seed |

## CI

`.github/workflows/ci.yaml` runs on every pull request and on pushes to `main`:

- **Lint, types and schema**: lint with no warnings, types, `prisma validate` and `format --check`, unit tests.
- **Integration tests** against a Postgres service, and a check that the migrations produce exactly the schema.
- **Build and smoke test**: builds once, runs Playwright with real sign-in, then boots a demo server and runs `pnpm test:smoke`, which renders every page as every persona (pages are found from `src/app`; a new dynamic segment needs a resolver in `scripts/smoke.ts`) and calls every native app endpoint (a new read endpoint needs a line in `mobileApiChecks`).
- **Docker image**: builds the production image and boots it against an empty Postgres the way a first deploy does: migrations, reference data, the bootstrap admin, then an hourly tick.
- **Native app**: in `mobile/`, lint, types (with Expo's typed routes), unit tests, `expo install --check` and an `expo export` for iOS and Android.

Dependabot opens weekly npm and monthly Actions and Docker base image updates.

## How it works

**Stack.** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, shadcn/ui on Base UI, Prisma 7 on Postgres (`@prisma/adapter-pg`), Zod, react-email and Resend. Conventions follow the Fair Food volunteer portal.

**Configuration** is validated at startup by `src/lib/env.ts`. Nothing is `NEXT_PUBLIC_`, so every setting is read at runtime and one Docker image serves every environment. See `.env.example`.

**Error reporting** is off until `POSTHOG_KEY` is set (DEPLOY.md, "Error reporting"). The server then sends what pages, actions and route handlers throw (`onRequestError` in `src/instrumentation.ts`) and what jobs and sign-in catch (`reportError()` in `src/lib/error-reporting.ts`, called next to the `console.error`). Browsers (`src/lib/browser-errors.ts`) and the native app load nothing and contact nobody until something breaks, then ask `/api/error-reporting` where to send it. PostHog is outside Satisfy, so `packages/core/src/error-report.ts` decides what may leave: an allow-list of properties, and messages scrubbed of personal details. Do not put a volunteer's name in an error message.

**Sign-in** offers a password, Google, Apple, or a passkey, on the website and in the native app alike. The rules live once in `src/lib/sign-in.ts`; the website keeps an httpOnly cookie session (`src/lib/session.ts`) and the app a bearer token (`src/lib/mobile-auth.ts`), both stored only as their SHA-256 in `Session`. Anyone can sign up to volunteer, on the website (`/sign-up`, or `/sign-up/harvest` for harvests only) or in the app, but signing up sends an application, not an account: people get an account when a coordinator approves their application (Admin > Applications) or adds them, or straight away for harvests only, and are emailed an invite to set a password. The sign-up rules live once in `src/lib/applications.ts`; the reply never says whether an address already has an account (that person is emailed to sign in instead). Anyone whose account was imported can use "Set up your password" on the sign-in page to get a link. Web sessions slide for 30 days of inactivity, up to 180 days. Invite and reset links are single-use, hashed, never stored in the email log, and only used when the form is submitted, so mail scanners cannot burn them. Password attempts and link requests are rate limited. Deactivating a volunteer signs them out everywhere. Google sign-in is the authorization code flow with PKCE, with the ID token checked against Google's keys (`src/lib/oauth.ts`). Sign in with Apple is the same flow with a nonce, answered by a cross-site form POST that the callback turns into a GET so the SameSite=Lax cookies come along (`src/lib/apple.ts`). Both match a volunteer by a verified email and never create an account; someone who hides their email from Apple connects Apple once, signed in, from Sign-in and security. Apple's server-to-server notifications (`/api/apple/notifications`) disconnect anyone who stops using Apple with Satisfy. `src/proxy.ts` sends signed-out visitors to sign-in with the page they wanted, and every page and action still checks with `requireVolunteer()` or `requireAdmin()`.

**Email and push** go through one outbox (`src/lib/emails.ts`). Every message is written to the `Email` table first, which drives the Outbox page, each volunteer's communication history and the reminder de-duplication refs. It is then delivered after the response (`after()`): emails through Resend with an idempotency key, push notifications through Expo to every phone the volunteer is signed in on. Someone with no phone signed in to the app gets a push as an email with the same words, except where the push only repeats an email sent alongside it (`queueEmailAndPush()`), so nobody gets the same news twice. Failures are retried by the hourly job for two days. Templates live in `src/lib/email-templates.ts`: each is default wording with `{placeholders}` and a builder that works out the values, rendered by one react-email layout (`src/emails/message-email.tsx`). Coordinators can rewrite any automatic message from Admin > Emails and import (an `EmailTemplate` row per template key); `queueEmail()` swaps their wording in at send time with the values the builder recorded, and a paragraph whose placeholder is empty is left out. Announcements are the coordinator's own words and are not templates. Coordinator alerts (`queueCoordinatorEmail()`) go to each coordinator by type, at their own address: harvest coordinators hear about harvests and harvest volunteers, supervisor coordinators about the regular roles and training, global coordinators about everything. The same page can narrow any automatic message except account ones to some volunteer roles or coordinator types (`EmailAudience`); anything no active coordinator covers goes to `COORDINATOR_EMAIL`.

**Scheduled work** runs from one idempotent endpoint, `POST /api/cron/tick`, called hourly by `scripts/cron-tick.mjs` (a Coolify scheduled task). It sends training reminders (30 days before expiry, on the day, weekly while overdue, with the coordinator told once at three weeks), Ministry of Justice check renewals (60 days before the three years are up and when they are, to the volunteer and the coordinator), shift reminders from 4pm the day before, last-minute cover notifications and uncovered-shift alerts. It also retries undelivered messages, clears expired sessions, links and passkey challenges, and reads Satisfy's impact figures (kai rescued, meals, CO₂e) from the home page of satisfyfoodrescue.org.nz for the volunteer home page and the app (`src/lib/impact.ts`). The last figures it could read are kept, so a website outage or redesign shows those (and logs a `[tick]` error) rather than wrong ones. Every message carries a de-duplication ref, so a missed or repeated tick is harmless.

**Startup.** The container applies migrations, then `src/instrumentation.ts` runs `src/lib/bootstrap.ts`. On an empty production database that creates Satisfy's routes, shift types and training modules (`src/lib/reference-data.ts`), and while there is no active admin it makes `BOOTSTRAP_ADMIN_EMAIL` one. In demo mode it regenerates the demo data instead (`src/lib/demo/seed.ts`).

**Vocabulary.** Enum values (roles, statuses, message kinds) are Postgres enums, written once more as string unions in `packages/core/src/domain.ts`, which the native app shares and which holds every display label. `src/lib/domain.ts` fails the build if the two drift apart.

## The theme file

Colours, logo and type follow the 2026 Satisfy Food Rescue brand refresh: primary Satisfy Green `#00A651` and Blue/Teal `#106379`, secondary Orange `#E08C3C` and Light Blue `#4395A2`, plus the printed tints (green 50% and 75%, blue/teal 90%, orange 50%). Montserrat, the logo font, is used throughout. Blue/teal is the working colour (buttons, links, selection, the admin sidebar and the volunteer app header), green marks the brand and anything that is all good, orange flags shifts that need cover, and light blue marks driver shifts and info. The logo, food icons and footer ribbons are inline SVG traced from the brand artwork (`src/components/brand/logo.tsx`). Every colour, radius and font is a token in one place: `src/app/globals.css`. The font is loaded in `src/app/layout.tsx`. Change the values in the `:root` block and the whole app, including chips, charts and email previews, follows. No component contains a raw hex value.

Contrast was checked numerically. White on blue/teal is 6.8:1, so it carries buttons and white text. Satisfy Green and Orange are too light for white labels, so green text uses a darker shade (5.6:1) and orange fills carry dark ink text (5.3:1). Each colour has a pale tint for backgrounds and a darkened text shade. Body text is 16px minimum, tap targets 44px, and status is always icon plus label, never colour alone.

## Native app API

The Expo app in `mobile/` talks to `/api/mobile/*`: every volunteer feature, and the coordinator's day-to-day work under `/api/mobile/admin/*` (Today, roster, shifts, harvest leads, volunteers, applications, absences, training sessions, announcements). Set-up, planning and editing shifts, and reports stay on the website.

- **The contract** is `packages/core/src/api.ts`: every path, request body and response type, imported by both sides as `@satisfy/core/api`, so a mismatch fails `pnpm typecheck`. Reads return the payload type; mutations return `{ message }`. Failures are `{ error }`, written for the volunteer: 400 for a malformed request, 401 for a missing or expired token (the app signs out), 403 when sign-in is refused, 404 for an unknown id, 422 when the rule says no (shift full, training overdue), 500 for anything unexpected.
- **Auth**: `Authorization: Bearer <token>`. The app signs in the same ways as the website, with the same rules (`src/lib/sign-in.ts`): `POST /api/mobile/auth/password`; Google in the system browser (`/auth/google?app=<PKCE challenge>`, which hands back `satisfy://auth?code=...`, redeemed with the verifier at `POST /api/mobile/auth/google`, so a code caught by another app is useless); Apple natively on iOS (`POST /api/mobile/auth/apple` with Apple's identity token, whose audience is the bundle id and whose nonce is the S256 hash of one the app sends along) and on Android the same way as Google (`/auth/apple?app=...`); and passkeys (`/api/mobile/auth/passkey`), which share the website's relying party, so one passkey works in both. `GET /api/mobile/auth/config` says which methods to show. In the demo, `POST /api/mobile/auth/demo` signs in as a persona instead, the coordinator included. Tokens are 32 random bytes; only their SHA-256 is stored, in the `Session` table as `client: APP`. A session lasts 180 days from last use. The daily demo reseed keeps persona sessions and push tokens, so a demo phone stays signed in. `src/lib/mobile-auth.ts`.
- **Passkeys, saved passwords and emailed links in the app** need the site to vouch for it: `/.well-known/apple-app-site-association` (set `APPLE_TEAM_ID`) and `/.well-known/assetlinks.json` (set `ANDROID_CERT_FINGERPRINTS`). For an HTTPS `EXPO_PUBLIC_API_URL` the iOS build adds `webcredentials:<host>` and `applinks:<host>`, and the Android build a verified intent filter, so `/reset-password` links open the app's own screen (`POST /api/mobile/auth/reset-link` to look the link up, `/reset-link/password` to choose the password and sign in, with the same rules as the website: `setPasswordWithLink` in `src/lib/auth.ts`).
- **Coordinators**: `MobileSession.coordinator` says the signed-in volunteer is one, and the routes under `/api/mobile/admin` use `adminHandler`, a 403 for anyone else. Their mutations are the admin's own (`src/lib/admin-actions.ts`, which the server actions in `src/app/admin/actions.ts` wrap), and the reads are built from the admin pages' queries (`src/lib/mobile-api/admin.ts`).
- **Rules live once**: route handlers call the same functions as the web server actions (`src/lib/volunteer-actions.ts`, `src/lib/admin-actions.ts`), and what each shift's button does (`ShiftAction`), the home alert and the tab badges are worked out on the server with the same code the web uses.
- **Push**: the app registers its Expo push token (`POST /api/mobile/push-tokens`). A `PUSH` message for a volunteer with a registered phone is delivered through Expo's push service by the outbox (see Email and push below); tokens Expo reports as `DeviceNotRegistered` are removed. Set `EXPO_ACCESS_TOKEN` (optional) if the Expo project has enhanced push security turned on.
- **Adding an endpoint**: add the types and path to `api.ts`, put any new rule in `src/lib` (a mutation in `volunteer-actions.ts`, or `admin-actions.ts` for coordinators, with its Zod schema), then add `src/app/api/mobile/<path>/route.ts` wrapping the handler in `mobileHandler` (`adminHandler` for coordinators) and returning `json<YourType>(...)` or `mutation(result)`. Add the read to `scripts/smoke.ts`.

## Domain rules worth knowing

- A shift has a `capacity` (maximum) and a `needed` (minimum crew). Confirmed below needed is a gap. An absence releases the volunteer's regular assignments; released assignments are what the gap explains: coordinators see "Brian away (holiday)", volunteers only "Brian away", since a reason such as sick is private.
- The volunteer pool is everyone with a volunteer account plus coordinators who also volunteer (`alsoVolunteers`; `IN_POOL` and `ACTIVE_POOL` in `src/lib/pool.ts`). The roster, the Volunteers, Training and Induction lists, announcements, callouts and reports all read it. A volunteer made a coordinator keeps volunteering; a coordinator who books a shift or does training in the volunteer app joins the pool; "Also volunteers" on Admin > Coordinators turns it off, after saying which slots and shifts that releases.
- Induction comes before training and shifts (`src/lib/induction.ts`). A current Ministry of Justice check for the roles chosen in Admin > Induction (the volunteer requests their own online; a coordinator records the date on it once they have seen it; it renews every three years), and the agreements for the volunteer's roles, signed together with a tick box each on `/app/induction`. Until then online modules, session bookings and shift bookings say what is missing. A check due for renewal still counts; an expired one blocks new bookings.
- Agreements and resources are `Document`s: a Google Drive or Docs link shown in the app with Google's viewer (`documentEmbedUrl` in `packages/core/src/documents.ts`; the file must be shared as anyone with the link), a YouTube, Vimeo or Loom video (`videoEmbedUrl`), or any https page, plus optional words. Agreements (Admin > Agreements) are signed, or read and understood, during induction; editing one changes nothing for volunteers, and publishing a new version asks everyone it is for to accept it again before their next booking, optionally by email and push. Every signature is kept per version. Resources (Admin > Resources: policies, guides and videos, more from Satisfy) are never ticked and have no versions: edits show straight away, and adding one can tell everyone it is for, by push or, without the app, by email. A resource can be aimed at some volunteer roles; employees see all of them (`resourceIsFor`).
- The training gate: to book a shift kind, a volunteer must hold the matching role, have finished their induction for it, and every module required for that role must be Complete or Due soon. Overdue or Not started blocks booking with a message naming the module. Regular slots already on the roster are not affected.
- Modules can come after another ("Comes after" in the module editor): T2 cannot be started, booked or recorded until T1 is done. A module can be marked as still in development: volunteers see it as coming soon, it is never required and cannot be completed. Expiry is optional ("Never expires" is the default for a new module).
- Due soon is 30 days before expiry. Online modules are completed in-app: the confirmation stays locked until the volunteer has scrolled to the end of the content and opened every video or link (`completionGate` in `packages/core/src/training.ts`, shared with the native app). It is a nudge, not proof, since nobody can see a video being watched. Confirming lifts the gate immediately. Coordinators edit the content and links, and add modules, from Admin > Training.
- Harvests are shifts of an ad hoc kind (`HARVEST`): created one at a time, never cover gaps, no last-minute pushes. The harvest pool is the `HARVEST` role, which volunteers join and leave themselves; harvest shifts stay locked until every module required for that role is current. The Initial Visit is not required, since the induction happens at the first harvest.
- One-off shifts (any kind) can be saved as drafts, which only coordinators see. Publishing can send a callout: an email and push to every active volunteer with the role.
- Announcements go to everyone, chosen roles, one shift's crew, or everyone on a shift type's upcoming shifts and its regulars, by email and optionally push, and land on each volunteer's communication history. Coordinators add their own shift types (Admin > Shift types), for example a harvest for schools and corporates, so a group can be planned and messaged on its own; a shift type with no regulars can be retired. Adding someone to a shift emails and pushes them too.
- Bulk scheduling always previews first, skips shifts that already exist, and can roster regulars onto their weekday automatically.
- Last-minute cover: when a cancellation or absence opens a gap inside the shift type's last-minute window (48 hours by default, 72 for route shifts), eligible volunteers who opted in to last-minute cover and are free that day get a push notification, once per shift. If it is still uncovered inside the shift type's alert threshold (24 hours by default), the coordinators get an email to step in. Both thresholds are set per shift type in Admin > Shift types. Harvests are never offered as cover, but a harvest short of pickers alerts the harvest coordinators when someone drops out and again at the harvest type's threshold.
- Harvest-only volunteers (the HARVEST role and nothing else) get Home, Harvest, Training and Me, on the website and in the app (`navFor` in `src/components/app/nav.ts`, the tabs layout in `mobile/`); Shifts, Cover and the regular slot redirect. Who else is on a harvest is never shown to volunteers (`crewNamesHidden`), only how many. Role changes, and a harvest-only volunteer asking to help regularly, are requests to the coordinators; roles only change when a coordinator changes them.
- Training added later (a module that a role newly needs) gives current volunteers two months, unless the coordinator unticks it, before it stops new bookings (`graceUntil` on the module). Bookings already made are never removed.
- Reports has a harvest section for the last twelve months, with a CSV of who was at each harvest and when.
- Each harvest can have a lead and its own site induction. A coordinator picks the lead (anyone in the harvest pool, or a coordinator) on the harvest's admin page; the lead is told, and under Harvest attendance (`src/lib/attendance.ts`, on the website and in the app) sees the crew with phone numbers and marks who turned up from the day of the harvest until `ATTENDANCE_DAYS_AFTER` days later. On the day, marking is signing in and out, and the times are kept so everyone can be accounted for in an emergency. Pickers signed up see who their lead is. Coordinators see every harvest there, and can always change attendance in the admin. The site induction (words, a document link, or both, on the shift) is read and ticked before signing up and stays on the harvest's page to look back over (`src/lib/site-induction.ts`, `SiteInductionAcceptance`). Changing it asks everyone signed up to accept it again; they stay on. App builds up to 1.0.4 cannot show it, so signing up there says to update the app or use the website.
- Regular slots are set by a coordinator on the volunteer's profile, every week, every second week (counted from a chosen day) or once a month (first to fourth, or last, weekday of the month); `slotOccurs` in `packages/core/src/slots.ts` decides which days, for the server and the app. A published weekly shift puts its slot holders on it, from the bulk scheduler or added by hand (`src/lib/regulars.ts`), unless they are away, on another shift that day, or it is full; a new slot joins the shifts already on the roster and an ended one comes off them.
- Photo and video consent are two yes/no questions in the induction, answered once and then changed only by a coordinator; unanswered counts as an induction step but blocks nothing. Reports counts the answers and the volunteer CSV has a column for each.
- Training sessions sit on the roster beside shifts: every session on the coordinator's week, month and today's roster, and on a volunteer's Home and Shifts week only the ones they booked into. A volunteer is offered only sessions for modules their roles need and have not done (a refresher due soon or overdue counts), and booking anything else is refused. Coordinators can change or cancel a session until it starts; anyone booked is emailed. A coordinator can add a comment when marking training complete, or later from the volunteer's profile or the session page, which only coordinators see.
- New volunteers start with an Initial Visit, an in-person stage the coordinator usually books during the welcome call (Book initial visit on the volunteer's profile). In-person stages are marked complete with the date they happened, and expiry runs from that date.
- Coordinators (admins) are managed in Admin > Coordinators: add someone new, who is emailed an invite, or an existing volunteer by their email, who keeps volunteering. Removing access makes them a volunteer again. Nobody removes their own access, so there is always an active coordinator, and every change is on the person's communication history. The rules are in `src/lib/admin-access.ts`.
- Role changes are made by an admin from the volunteer's profile and email the volunteer coordinator, listing any training the new roles bring in. Volunteers can ask for a change from the Me tab.
- Sign-ups follow Satisfy's onboarding flow (`src/lib/applications.ts`). There are two forms: the standard one (`/sign-up`), with every way to help including harvests, and Harvest only (`/sign-up/harvest`), whose page and emails say Harvest only throughout. Both ask for a full address (street, suburb or town, postcode), which Satisfy's CRM needs. Someone who only wants harvests, on either form, is approved straight away: an account in the harvest pool, an invite, and a note to the harvest coordinators. The Harvest only form from someone whose standard application is still waiting adds harvests to that application. Anyone wanting a regular role waits for review, where a coordinator approves, declines (telling the applicant only if they choose to) or puts them on the waiting list, which tells them and keeps them until there is room.
- Employees (role `STAFF`, Admin > Employees, `src/lib/staff.ts`) are paid staff. They hold the Employee role, so training can be aimed at them, and they are not in the volunteer pool. Agreements are for volunteers, so an employee only sees them when they volunteer too. On the website and in the app they get a read-only roster of the week (who is on, their own days, sessions they run) plus training, resources and their profile; every other volunteer page redirects. Each weekly shift type can have a usual person per weekday on Admin > Shift types, which new shifts start with. Driver help on a staffed route (a driver) and the warehouse (a supervisor) are flagged without one; on a volunteer-driven route it is optional. A coordinator changes one day's on the shift (sickness, swaps), and the crew are told who they are with. Marking an employee or coordinator away, or deactivating an employee, takes them off those days and sessions so they show as needing someone.
- Deactivating someone keeps their record and lets them come back. Deleting permanently (`src/lib/delete-person.ts`, on a volunteer's or employee's profile, the name typed to confirm) removes the account and everything recorded about them, and a declined application can be deleted from Admin > Applications. Nobody can delete themselves this way, a coordinator's access has to be removed first, and the demo refuses it.
- Each in-person training session can have a trainer, an employee or a coordinator, who is told and sees it on their roster. Volunteers see who is running it.
- First aid certificates are recorded on a profile (gained, and an expiry if there is one). It is a record only, gating nothing; while current, a green "+" shows beside the person on rosters, crews and attendance lists.
- Each harvest has a site form (Satisfy's site induction template, `packages/core/src/site-form.ts`), filled in on a phone on site or at a desk and kept with the harvest. Each question is Pending, Completed or N/A; it can start from an earlier harvest at the same place, and its volunteer-facing parts can become the harvest's site induction. Harvests also take a map link for places an address does not pin down.
- Site form images: coordinators add pictures (map snips, accessways, paddocks) to a question, up to 30 a form, by choosing, dropping or pasting them on the website, or from the photo library or camera in the app. They print and save as PDF with the form (Print or save as PDF), and those on volunteer-facing questions go into the site induction with it. The server (`src/lib/site-images.ts`) resizes each one, strips its location data and keeps it in the database (`SiteImage`), so there is no file storage to run and database backups include them. An image never changes, copied forms share it, and the scheduled jobs delete it once nothing has used it for a week. Volunteers can only open the images on a published harvest's induction. Adding images in the app needs 1.0.12; older builds leave a form's images as they are.
- Every volunteer profile has a communication history: emails, push notifications, absences, calls and notes the coordinator logs, and changes made on the volunteer's behalf (`ContactLog`).

See `DEMO.md` for the ten-minute walkthrough.

## Layout

```
packages/core                shared with the native app: dates, domain labels, the API contract, what an error report may hold
prisma/schema.prisma         data model; migrations in prisma/migrations
src/proxy.ts                 signed-out redirect for /app and /admin
src/instrumentation.ts       startup bootstrap
src/app/sign-in, forgot-password, reset-password, auth/google, auth/apple   sign-in
src/app/sign-up              signing up to volunteer (an application); harvest/ is the Harvest only form
src/app/.well-known          passkey association for the native app
src/app/app/*                volunteer app (tab bar on a phone, sidebar from 1024px)
src/app/admin/*              coordinator admin (sidebar)
src/app/api/mobile/*         native app API (route handlers)
src/app/api/cron/tick        hourly jobs; api/health (+ /ready) for probes
src/app/*/actions.ts         server actions, Zod-validated
src/lib/env.ts               runtime configuration
src/lib/sign-in.ts, session.ts, mobile-auth.ts, auth.ts, oauth.ts, oauth-callback.ts, apple.ts, webauthn.ts   sign-in
src/lib/emails.ts, mailer.ts, push.ts, email-templates.ts                         outbox, delivery, wording
src/lib/jobs.ts, reminders.ts, cover.ts                                           scheduled work
src/lib/error-reporting.ts, browser-errors.ts                                     error reports to PostHog
src/lib/training.ts, roster.ts                                                    the booking gate and gaps
src/lib/pool.ts                                                                   who counts as a volunteer
src/lib/induction.ts, induction-data.ts, induction-admin.ts                       MOJ checks and agreements
src/lib/documents.ts, document-admin.ts                                           agreements and resources
src/lib/volunteer-actions.ts what a volunteer can change, shared by web and API
src/lib/bootstrap.ts, reference-data.ts, demo/   startup data and the demo
src/components/ui            shadcn primitives (owned source)
tests/unit, integration, e2e
mobile/                      Expo app, see mobile/README.md
```

## Not built yet

- **Bulk import** of the existing volunteer list. Coordinators can add volunteers one at a time, and anyone added can get a link from "Set up your password" on the sign-in page.
- **Password and Google settings in the native app.** The app adds and removes passkeys, and connects Apple on iOS, itself and links to Sign-in and security on the website for the rest.
