# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

Scope: the Next.js website in this repo (public front page, `/app` volunteer web app, `/admin` coordinator admin) and the native Expo app in `mobile/`, which talks to the same server. The web app is `web`; the native app adapts its design language per OS (see `mobile/AGENTS.md`).

## Users

**Primary: volunteers** of Satisfy Food Rescue (Rangiora, North Canterbury). They book and cover shifts, keep training current, mark themselves away and read announcements, mostly from a phone. Roles include regular warehouse, driver and harvest volunteers; harvest-only volunteers get a reduced app (Home, Harvest, Training, Me). Some coordinators also volunteer.

**Secondary: coordinators** (Global, Harvest and Volunteer coordinator types, for example Phillipa and Kylie). They run the roster, training, harvests, applications, absences and communication, mainly on desktop in `/admin`, with day-to-day work also in the native app.

**Also: prospective volunteers** who land on the public front page (`/`), read about the roles and apply. Signing up sends an application, not an account.

## Product Purpose

Volunteer management for Satisfy Food Rescue, built by Awhina Tech. Volunteers get shifts covered, stay compliant with training and induction, and hear what they need to. Coordinators see gaps, overdue training and applications in one place and act on them. Success is full shifts, current training, and nobody surprised by a booking rule or a missing message.

## Positioning

Built for Satisfy's own rules rather than generic scheduling: induction (Ministry of Justice check, agreements) before training and shifts, a training gate on every shift kind, harvests modelled as ad hoc shifts with leads, site inductions and attendance, last-minute cover offered to opted-in volunteers, and three coordinator types who hear only what concerns them. A generic roster tool could not copy that without Satisfy's operation behind it.

## Operating Context

- Volunteers use it from a phone in a warehouse, a vehicle or at home; coordinators at a desk.
- One codebase serves production and a sales demo (`DEMO_MODE=1`: persona picker, daily regenerated data, no email). Production UI must never claim anything that only happens in the demo.
- Deployed on Coolify in a standalone Docker image; settings are read at runtime, none are `NEXT_PUBLIC_`.
- Email goes through one logged outbox with coordinator-editable templates; push goes to the volunteer's phones or falls back to email.
- Calendar days and "today" are Pacific/Auckland.
- Documents (agreements, resources, site inductions) are Google Drive or Docs links, videos or web pages shown in-app.

## Capabilities and Constraints

- Sign-in by password, Google, Apple or passkey, with the same rules on web and in the app (`src/lib/sign-in.ts`).
- Server owns booking rules; clients render the action they are given. The native contract is `packages/core/src/api.ts`.
- Volunteer pool lists use `IN_POOL` / `ACTIVE_POOL`, never `role: "VOLUNTEER"`.
- Admin layout responds to its container (`@container/admin`), the volunteer layout to `@container/app`; phone layout is the base.
- Status is always icon plus label, never colour alone.
- Terminology: coordinator (admin), volunteer pool, induction, training module, harvest, regular slot, gap, cover, agreement versus resource.
- Infoodle is a one-off import; the sign-up form is the only source of applications.
- Admin set-up, shift planning and reports stay on the web; day-to-day coordinator work is also in the app.
- Undecided: Salesforce onboarding.

## Brand Commitments

- 2026 Satisfy Food Rescue brand refresh: Satisfy Green `#00A651`, Blue/Teal `#106379`, Orange `#E08C3C`, Light Blue `#4395A2`, plus the printed tints. Montserrat (the logo font) throughout. These values and the font are fixed; only layout may change.
- Colour roles: blue/teal is the working colour, green marks brand and all-good, orange flags shifts needing cover, light blue marks driver shifts and info.
- Logo, food icons and footer ribbons are traced SVG from the brand artwork (`src/components/brand/logo.tsx`, `public/logo.svg`).
- Voice: plain New Zealand English, no em dashes. Te reo greetings (Kia ora, Mōrena, Ka pai, Ngā mihi nui) in volunteer messages are intentional.

## Evidence on Hand

- Demo personas and seeded data (`src/lib/personas.ts`, `src/lib/demo/seed.ts`) and the walkthrough in `DEMO.md`; these are demo data, not real volunteers.
- Native app store screenshots in `mobile/store-screenshots`.
- No real testimonials, volunteer counts or impact figures are recorded in the repo; do not fabricate them.

## Product Principles

1. **Say why, never just no.** When a rule blocks a booking, name the missing induction step or training module and what to do next.
2. **One set of rules, every surface.** Web, admin and the native app share server logic and wording, so they never disagree.
3. **Phone first for volunteers, desk first for coordinators.** Volunteer screens start from the phone layout; admin screens use the room a desk gives.
4. **Privacy by default.** Volunteers see counts, not who else is on a harvest; absence reasons such as sick stay private to coordinators.
5. **Calm, kind and plain.** Warm, short and honest copy; no hype and no claims the real system does not back.

## Accessibility & Inclusion

Body text 16px minimum, tap targets 44px, status as icon plus label, white-on-teal for white text and dark ink on orange fills (contrast checked numerically per README). No further product-specific standard has been confirmed.
