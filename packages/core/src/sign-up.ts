// The words of the sign-up form, shared so the website (/sign-up) and the
// native app say the same thing. The rules are the server's
// (src/lib/applications.ts at the repo root).
import { HARVEST_ROLE, REGULAR_ROLES, type VolunteerRole } from "./domain";

export const SIGN_UP_INTRO =
  "Help rescue good food for people across Waimakariri, Hurunui and Christchurch City. Tell us a bit about yourself and our volunteer coordinator will be in touch.";

/** The Harvest only form: no choice of roles, and worded so nobody takes it
 *  for a place at the warehouse. */
export const HARVEST_SIGN_UP_TITLE = "Harvest only sign-up";
export const HARVEST_SIGN_UP_INTRO =
  "Pick spare fruit and vegetables at local orchards, farms and gardens, when it suits you. This form is for harvests only: it does not give you a place at our warehouse or on our pickup routes.";

/** Between the two forms. Harvests have a form of their own, so someone
 *  who wants both fills in both. */
export const SIGN_UP_SWITCH = {
  toHarvest: { lead: "Want to help at harvests, instead or as well? They have a form of their own.", action: "Use the Harvest only form" },
  toStandard: { lead: "Want to help at the warehouse or on the road, instead or as well?", action: "Use the volunteer form" },
} as const;

/** The ways to help the standard form offers: the warehouse and the road.
 *  Harvests are the Harvest only form's. */
export const STANDARD_INTERESTS: readonly VolunteerRole[] = REGULAR_ROLES;

export const SIGN_UP_HINT = {
  email: "We will send your sign-in invite here.",
  streetAddress: "Number and street, with the RD number if you have one.",
  interests: "Choose as many as you like. You can change this later.",
  availability: "For example, Tuesday and Thursday mornings.",
  harvestAvailability: "For example, most weekends, or weekdays after 3pm.",
  emergency: "Someone we can call if anything happens while you are volunteering.",
  message: "How you heard about us, or anything we should know.",
} as const;

/** Around a link to the privacy policy. */
export const SIGN_UP_PRIVACY = { before: "I have read the", link: "privacy policy", after: "and am happy for Satisfy to keep these details to arrange my volunteering." } as const;

export type SignUpStep = { key: "read" | "invite" | "induction" | "visit" | "training" | "book"; title: string; body: string };

/** The fields on the Harvest only form follow the standard form's, with the
 *  one thing it is for already chosen. */
export const HARVEST_INTERESTS: VolunteerRole[] = [HARVEST_ROLE];

/** Harvests and nothing else: approved straight away into the harvest pool,
 *  with no initial visit (the server's startingRoles agrees). */
export function harvestOnlySignUp(interests: readonly string[]): boolean {
  return interests.includes("HARVEST") && interests.every((r) => r === "HARVEST");
}

const INDUCTION_STEP: SignUpStep = { key: "induction", title: "You do your online induction", body: "In the app: sign the agreements and complete the other induction steps." };

/** What happens after signing up, shown on the thank-you screen. No phone
 *  call: the induction is online, then the volunteer books their own
 *  initial visit. Harvest volunteers have no initial visit and no review. */
export function signUpSteps(email: string, harvestOnly = false): SignUpStep[] {
  if (harvestOnly) {
    return [
      { key: "invite", title: "You get your sign-in invite", body: `We email ${email} a link to set up your account in the Satisfy volunteer app.` },
      INDUCTION_STEP,
      { key: "training", title: "You do the harvest training", body: "It is online too, in the app." },
      { key: "book", title: "You sign up for a harvest", body: "We let you know about each harvest as it comes up, and you sign up in the app." },
    ];
  }
  return [
    { key: "read", title: "We read your application", body: `Our volunteer coordinator looks at every application. We have emailed a confirmation to ${email}.` },
    { key: "invite", title: "You get your sign-in invite", body: "Once you are approved, we email you a link to set up your account in the Satisfy volunteer app." },
    INDUCTION_STEP,
    { key: "visit", title: "You book your initial visit", body: "Choose a time in the app to visit the warehouse, meet the team and get shown around." },
    { key: "book", title: "You book your first shift", body: "Once your in-person training is done you can book shifts and choose a regular slot in the app." },
  ];
}

export const SIGN_UP_THANKS = "We have your application and will be in touch soon. Here is what happens next.";
export const SIGN_UP_THANKS_HARVEST = "You have signed up for harvests only. Here is what happens next.";
