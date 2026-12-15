import "server-only";
// Every application as a spreadsheet, for adding sign-ups to the CRM
// (Salesforce) until the two are connected.
import { db } from "./db";
import { todayISO } from "./dates";
import { APPLICATION_STATUS_LABEL, ROLE_LABEL, applicationSourceLabel } from "./domain";
import { toCsv } from "./csv";

export async function applicationCsv(): Promise<string> {
  const apps = await db.application.findMany({ orderBy: { submittedAt: "desc" } });
  return toCsv([
    ["Submitted", "Status", "Reviewed", "First name", "Last name", "Email", "Phone", "Street address", "Suburb", "Postcode", "Birth year", "Interested in", "Availability", "Emergency contact", "Emergency phone", "Message", "Source", "Review note"],
    ...apps.map((a) => [
      todayISO(a.submittedAt),
      APPLICATION_STATUS_LABEL[a.status],
      a.reviewedAt ? todayISO(a.reviewedAt) : "",
      a.firstName,
      a.lastName,
      a.email,
      a.phone,
      a.streetAddress,
      a.suburb,
      a.postcode,
      a.birthYear,
      a.interests.map((r) => ROLE_LABEL[r]).join(", "),
      a.availability,
      a.emergencyName,
      a.emergencyPhone,
      a.message,
      applicationSourceLabel(a.source),
      a.reviewNote,
    ]),
  ]);
}
