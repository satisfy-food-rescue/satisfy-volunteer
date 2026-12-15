# How-to guides

Printable guides for Satisfy's volunteers and coordinators, made from the real screens. The PDFs are in `pdf/`:

| File | What it is |
| --- | --- |
| `satisfy-volunteer-guide.pdf` | The volunteer guide (A4): signing in, induction, training, shifts, cover, time away, harvests, resources and profile. One task to a page. |
| `satisfy-volunteer-training-slides.pdf` | The same guide as 16:9 slides for in-person training. Pages only worth reading at home are left out. |
| `satisfy-coordinator-guide.pdf` | The shorter coordinator guide (A4): Today, the roster, volunteers, induction and training, harvests, messages, set-up, warehouse supervisors and the phone app. |

The words are in `content/` (`volunteer.ts`, `coordinator.ts`, and `settings.ts` for the website address, the contact email and the App Store and Google Play links behind the QR codes). The screenshots are in `screenshots/`, taken by `capture.ts` from the steps in `shots.ts`. `build.ts` turns the words and screenshots into the PDFs with Satisfy's fonts, colours and logo.

## Sharing a guide with volunteers

The guides reach Satisfy as Google Docs and Slides links (see below), not through the admin. To put one in the app, share it in Google Drive as **Anyone with the link** and **Viewer**, then add the link in **Admin > Resources > Add a resource** under **Guides and videos**. The coordinator guide shows how, with a picture. A PDF for printing comes from Google's **File > Download > PDF**, or from `pdf/` here.

## Editable copies in Google Docs and Slides

So Satisfy can keep the guides up to date themselves, each one also comes as a Google Doc or Google Slides deck. Every word is text they can change, the steps are real numbered lists, and the screenshots (with their orange numbers drawn in) are pictures they can replace.

Once Satisfy start editing their Google copies, those copies are the master. Building again from this folder starts from these words and does not include Satisfy's changes, so only do it for a fresh start, and say so.

To make them:

1. Build the Word and PowerPoint files (after step 5 below, so the screenshots are current):

   ```bash
   pnpm exec tsx docs/guides/build-editable.ts
   ```

   This writes `editable/satisfy-volunteer-guide.docx`, `editable/satisfy-coordinator-guide.docx` and `editable/satisfy-volunteer-training-slides.pptx`. They are not committed.

2. In Google Drive, turn on **Settings > Convert uploads to Google Docs editor format**, then upload the three files. Each becomes a Google Doc or a Google Slides deck.
3. Look through every page. The contents page numbers are right while each task fits on one page; if Satisfy add pages, they can swap it for **Insert > Table of contents**.

The slides need two fixes to what pptxgenjs writes, both in `build-editable.ts`: one set of paragraph properties per paragraph (or Google Slides drops the step numbers), and bold step numbers. Leave the zip's folder entries in: Drive refused to convert the deck when they were taken out.

## Changing the words

Edit `content/volunteer.ts` or `content/coordinator.ts`, then build (step 6 below). Each page's numbered steps match the orange numbers drawn on its screenshot, so if you add, remove or reorder steps, change the page's markers in `shots.ts` too and recapture. Write plain New Zealand English with no em dashes, and put the words on a button or screen in `**bold**`.

## Regenerating everything

Do this after the screens change. The screenshots come from a local server with made-up demo people, never from production.

1. Start the database: `docker compose up -d db`.
2. Make a separate database for the guides (once):

   ```bash
   docker compose exec db createdb -U postgres satisfy_guide
   ```

3. Give the server its settings in `.env` at the repository root:

   ```bash
   DATABASE_URL=postgresql://postgres:postgres@localhost:5435/satisfy_guide
   APP_URL=http://localhost:3150
   PORT=3150
   DEMO_MODE=
   EMAIL_DELIVERY=log
   EMAIL_FROM=Satisfy Food Rescue <volunteering@satisfyfoodrescue.org.nz>
   COORDINATOR_EMAIL=volunteering@satisfyfoodrescue.org.nz
   CRON_SECRET=any-long-random-string
   # Placeholders, so the Google and Apple buttons show as they do in production.
   GOOGLE_CLIENT_ID=guide-placeholder.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=guide-placeholder
   APPLE_TEAM_ID=GUIDETEAM1
   APPLE_SERVICES_ID=nz.org.satisfyfoodrescue.volunteers.guide
   APPLE_KEY_ID=GUIDEKEY01
   APPLE_PRIVATE_KEY="<any throwaway P-256 key in PEM form>"
   ```

   `DEMO_MODE` is deliberately off. The data is still the made-up demo data (the capture seeds it), but the screens look exactly as they will in production: a password sign-in with Google and Apple, no persona picker and no demo notices. A throwaway Apple key can be made with `openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt`.

4. Set up the database and build the website:

   ```bash
   pnpm db:deploy && pnpm build
   ```

5. Start the server (`pnpm start`) and leave it running. Then take the screenshots:

   ```bash
   pnpm exec tsx docs/guides/capture.ts
   ```

   This reseeds `satisfy_guide` with the demo people, takes out the demo-only wording, gives the people the guides sign in as the demo password, and saves every screenshot. It refuses to run against anything but a local server and a local database. To retake some, pass the start of their names, for example `capture.ts v-shift c-roster`; the database is reseeded each time, so take a group that depends on earlier steps together (the volunteer shots book and cancel shifts in order).

6. Make the PDFs:

   ```bash
   pnpm exec tsx docs/guides/build.ts
   ```

7. Look through every page of each PDF before sharing it, especially pages whose screens changed.

The dates in the screenshots follow the day you run the capture, since the demo is seeded relative to today. The cover says the month the PDFs were built.
