import { dateToISO } from "./dates";
import { firstAidCurrent } from "./domain";

type WithFirstAid = { firstAidOn: Date | null; firstAidExpiresOn: Date | null };

/** Holds a first aid certificate that has not run out. */
export function isFirstAider(v: WithFirstAid, today: string): boolean {
  return firstAidCurrent({ firstAidOn: v.firstAidOn ? dateToISO(v.firstAidOn) : null, firstAidExpiresOn: v.firstAidExpiresOn ? dateToISO(v.firstAidExpiresOn) : null }, today);
}

/** The certificate as recorded, for profiles and the app. */
export function firstAidRecord(v: WithFirstAid, today: string) {
  return { onISO: v.firstAidOn ? dateToISO(v.firstAidOn) : null, expiresISO: v.firstAidExpiresOn ? dateToISO(v.firstAidExpiresOn) : null, current: isFirstAider(v, today) };
}
