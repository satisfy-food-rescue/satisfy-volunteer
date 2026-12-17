import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { addDays, addMonths, formatDate, isoToDate, todayISO } from "@/lib/dates";
import { endGoLiveGrace, recordMojCheck, saveMojRoles, startGoLiveGrace } from "@/lib/induction-admin";
import { publishVersion, saveDocument } from "@/lib/document-admin";
import { inductionFor } from "@/lib/induction-data";
import { agreementsFor, resourcesFor } from "@/lib/documents";
import * as expoPush from "@/lib/expo-push";
import { bookShift, completeOnlineModule, signAgreements } from "@/lib/volunteer-actions";
import { runMojReminders } from "@/lib/reminders";
import { queueEmail } from "@/lib/emails";
import * as T from "@/lib/email-templates";
import { makeVolunteer, resetDb } from "./helpers";

// Volunteer actions refresh the pages they change, which needs a request.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const today = todayISO();

async function agreement(title = "Volunteer Agreement") {
  return db.document.create({ data: { kind: "AGREEMENT", title, summary: "s", body: "Words", roles: ["WAREHOUSE", "HARVEST"] } });
}

async function warehouseShift() {
  const t = await db.shiftTemplate.create({ data: { kind: "WAREHOUSE", name: "Warehouse sorting (AM)", startTime: "09:00", endTime: "12:00", capacity: 4, needed: 1, weekdays: [1, 2, 3, 4, 5] } });
  return db.shift.create({ data: { templateId: t.id, date: isoToDate(addDays(today, 3)), startTime: "09:00", endTime: "12:00", capacity: 4, needed: 1, publishedAt: new Date() } });
}

describe("induction", () => {
  beforeEach(async () => {
    await resetDb();
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
  });
  afterEach(() => vi.restoreAllMocks());

  it("records a sighted Ministry of Justice check and tells the volunteer", async () => {
    const phillipa = await makeVolunteer({ firstName: "Phillipa", role: "ADMIN" });
    const jess = await makeVolunteer({ firstName: "Jess" });
    await saveMojRoles({ roles: ["WAREHOUSE"] });
    expect((await inductionFor(jess)).moj.status).toBe("NEEDED");

    expect(await recordMojCheck(phillipa, { volunteerId: jess.id, checkedISO: addDays(today, 1), note: "" })).toMatchObject({ ok: false, error: "The date on the check cannot be in the future." });
    const stale = addDays(addMonths(today, -36), -1);
    expect(await recordMojCheck(phillipa, { volunteerId: jess.id, checkedISO: stale, note: "" })).toMatchObject({ ok: false, error: expect.stringContaining("Jess needs a new one") });

    const checked = addDays(today, -10);
    expect(await recordMojCheck(phillipa, { volunteerId: jess.id, checkedISO: checked, note: "Emailed copy" })).toMatchObject({ ok: true });
    expect(await inductionFor(jess)).toMatchObject({ complete: true, moj: { status: "CURRENT", checkedISO: checked, renewsISO: addMonths(checked, 36) } });
    expect(await db.contactLog.findFirst({ where: { volunteerId: jess.id } })).toMatchObject({ kind: "MOJ_CHECK", authorId: phillipa.id, summary: expect.stringContaining("Emailed copy") });
    expect(await db.email.findFirst({ where: { volunteerId: jess.id } })).toMatchObject({ kind: "MOJ_CHECK_RECORDED", body: expect.stringContaining("Your induction is complete") });
  });

  it("keeps training and booking closed until the agreements are signed, at the version read", async () => {
    const jess = await makeVolunteer({ firstName: "Jess" });
    const doc = await agreement();
    const shift = await warehouseShift();
    const online = await db.trainingModule.create({ data: { code: "MH", name: "Manual Handling", description: "", validityMonths: 12, requiredRoles: ["WAREHOUSE"], delivery: "ONLINE_CONFIRM", content: "Lift with your legs." } });

    expect(await completeOnlineModule(jess, online.id)).toMatchObject({ ok: false, error: "Finish your induction before training: sign the Volunteer Agreement first." });
    expect(await bookShift(jess, shift.id)).toMatchObject({ ok: false, error: "Sign the Volunteer Agreement first" });

    // A new version published since the page loaded is not signed unseen.
    await db.document.update({ where: { id: doc.id }, data: { version: 2 } });
    expect(await signAgreements(jess, { agreements: [{ id: doc.id, version: 1 }] })).toMatchObject({ ok: false, error: expect.stringContaining("has just been updated") });
    expect(await signAgreements(jess, { agreements: [{ id: doc.id, version: 2 }] })).toMatchObject({ ok: true, message: "Volunteer Agreement signed. Thank you." });
    expect(await db.contactLog.findFirst({ where: { volunteerId: jess.id, kind: "AGREEMENT_SIGNED" } })).toMatchObject({ summary: "Signed the Volunteer Agreement (version 2)." });

    expect(await completeOnlineModule(jess, online.id)).toMatchObject({ ok: true });
    expect(await bookShift(jess, shift.id)).toMatchObject({ ok: true });
  });

  it("lets everyone already here train and book for two months at go-live, without a check or new training", async () => {
    const jess = await makeVolunteer({ firstName: "Jess" });
    await saveMojRoles({ roles: ["WAREHOUSE"] });
    const shift = await warehouseShift();
    const online = await db.trainingModule.create({ data: { code: "MH", name: "Manual Handling", description: "", requiredRoles: ["WAREHOUSE"], delivery: "ONLINE_CONFIRM", content: "Lift with your legs." } });
    expect(await bookShift(jess, shift.id)).toMatchObject({ ok: false, error: "We need to see your Ministry of Justice check first" });

    const until = addMonths(today, 2);
    expect(await startGoLiveGrace()).toEqual({ ok: true, message: `Started. Everyone already here has until ${formatDate(until)} for their Ministry of Justice check and training.` });
    expect((await inductionFor(jess)).moj).toMatchObject({ status: "NEEDED", dueISO: until });
    expect(await db.trainingModule.findUniqueOrThrow({ where: { id: online.id } })).toMatchObject({ graceFrom: isoToDate(today), graceUntil: isoToDate(until), graceRoles: ["WAREHOUSE"] });
    expect(await completeOnlineModule(jess, online.id)).toMatchObject({ ok: true });
    await db.trainingRecord.deleteMany();
    expect(await bookShift(jess, shift.id)).toMatchObject({ ok: true });

    // Someone who joins afterwards is not covered.
    const later = await db.volunteer.create({ data: { firstName: "Later", email: "later@example.org", roles: ["WAREHOUSE"], joinedAt: isoToDate(addDays(today, 1)) } });
    expect((await inductionFor(later)).moj.dueISO).toBeNull();

    expect(await endGoLiveGrace()).toMatchObject({ ok: true });
    expect((await inductionFor(jess)).moj.dueISO).toBeNull();
    expect(await db.trainingModule.findUniqueOrThrow({ where: { id: online.id } })).toMatchObject({ graceFrom: null, graceUntil: null });
  });

  it("runs training stages in order", async () => {
    const jess = await makeVolunteer({ firstName: "Jess" });
    const t1 = await db.trainingModule.create({ data: { code: "T1", name: "Sorting T1", description: "", requiredRoles: ["WAREHOUSE"], delivery: "ONLINE_CONFIRM", content: "One." } });
    const t2 = await db.trainingModule.create({ data: { code: "T2", name: "Sorting T2", description: "", requiredRoles: ["WAREHOUSE"], delivery: "ONLINE_CONFIRM", content: "Two.", prerequisiteId: t1.id } });
    expect(await completeOnlineModule(jess, t2.id)).toMatchObject({ ok: false, error: "Complete Sorting T1 first." });
    expect(await completeOnlineModule(jess, t1.id)).toMatchObject({ ok: true });
    expect(await completeOnlineModule(jess, t2.id)).toMatchObject({ ok: true });
  });
});

describe("agreements and resources", () => {
  beforeEach(async () => {
    await resetDb();
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    vi.spyOn(expoPush, "sendExpoPush").mockResolvedValue({ delivered: [], ticketIds: [], unregistered: [] });
  });
  afterEach(() => vi.restoreAllMocks());

  it("tells everyone a new resource is for, once each: a push with the app, else an email", async () => {
    const margaret = await makeVolunteer({ firstName: "Margaret" });
    const emma = await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] });
    const coordinator = await makeVolunteer({ firstName: "Phillipa", role: "ADMIN" });
    await db.pushToken.create({ data: { token: "ExponentPushToken[margaret]", volunteerId: margaret.id, platform: "ios" } });
    expect(await saveDocument({ id: null, kind: "GUIDE", title: "How to book shifts", summary: "A two-minute walk-through", url: "https://youtu.be/abc123", body: "", roles: [], notify: true })).toMatchObject({ ok: true, message: "Added. 2 people can see it under Resources and have been told." });
    const doc = await db.document.findFirstOrThrow();

    const sent = await db.email.findMany({ where: { kind: "RESOURCE_ADDED" } });
    expect(sent.map((e) => [e.volunteerId, e.channel]).sort()).toEqual([[emma.id, "EMAIL"], [margaret.id, "PUSH"]].sort());
    expect(sent.some((e) => e.volunteerId === coordinator.id)).toBe(false);
    expect(sent.find((e) => e.channel === "EMAIL")).toMatchObject({ subject: "New in Resources: How to book shifts", body: expect.stringContaining("A two-minute walk-through."), ctaHref: `/app/resources/${doc.id}` });

    // Only for the roles it names, and nothing to tick or publish again.
    expect(await saveDocument({ id: null, kind: "POLICY", title: "Harvest safety", summary: "Ladders and sun", url: "https://drive.google.com/file/d/abc/view", body: "", roles: ["HARVEST"], notify: true })).toMatchObject({ ok: true, message: "Added. 1 person can see it under Resources and has been told." });
    expect(await publishVersion({ id: doc.id, note: "New", notify: true, graceUntil: null })).toMatchObject({ ok: false, error: expect.stringContaining("Only agreements have versions") });
    expect((await resourcesFor(margaret)).map((r) => [r.document.title, r.isNew])).toEqual([["How to book shifts", true]]);
    expect((await resourcesFor(emma)).map((r) => r.document.title)).toEqual(["Harvest safety", "How to book shifts"]);
  });

  it("shows employees every resource, whichever volunteers it is for, and tells them too", async () => {
    const dave = await db.volunteer.create({ data: { firstName: "Dave", lastName: "Hollis", email: "dave@example.org", role: "STAFF", roles: ["STAFF"] } });
    expect(await saveDocument({ id: null, kind: "POLICY", title: "Privacy policy", summary: "Whose details we hold", url: "https://drive.google.com/file/d/abc/view", body: "", roles: ["TRAINING", "WAREHOUSE", "HARVEST"], notify: true })).toMatchObject({ ok: true, message: "Added. 1 person can see it under Resources and has been told." });
    expect((await resourcesFor(dave)).map((r) => r.document.title)).toEqual(["Privacy policy"]);
    expect(await db.email.count({ where: { volunteerId: dave.id, kind: "RESOURCE_ADDED" } })).toBe(1);
    expect(await resourcesFor({ roles: ["DISTRIBUTION"] })).toEqual([]);
  });

  it("asks everyone an agreement is for to sign a new version, once each", async () => {
    const margaret = await makeVolunteer({ firstName: "Margaret" });
    await makeVolunteer({ firstName: "Emma", roles: ["HARVEST"] });
    expect(await saveDocument({ id: null, kind: "AGREEMENT", title: "Confidentiality Agreement", summary: "Keeping things private", url: "", body: "Words", roles: ["WAREHOUSE"], notify: false })).toMatchObject({ ok: true });
    const doc = await db.document.findFirstOrThrow();
    expect(await publishVersion({ id: doc.id, note: "Now covers photos", notify: true, graceUntil: null })).toMatchObject({ ok: true, message: "Version 2 published. Volunteers sign it again before their next booking; 1 volunteer has been emailed." });
    expect(await publishVersion({ id: doc.id, note: "", notify: false })).toMatchObject({ ok: true });
    const sent = await db.email.findMany({ where: { kind: "DOCUMENT_UPDATED" } });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ volunteerId: margaret.id, subject: "Please sign: Confidentiality Agreement", body: expect.stringContaining("Now covers photos."), ctaHref: "/app/induction" });
  });

  it("gives volunteers who read an earlier job description until a date to read the new one", async () => {
    const margaret = await makeVolunteer({ firstName: "Margaret" });
    const jess = await makeVolunteer({ firstName: "Jess" });
    expect(await saveDocument({ id: null, kind: "AGREEMENT", acceptance: "READ", title: "Volunteer Job Description", summary: "What volunteering involves", url: "", body: "Words", roles: ["WAREHOUSE"], notify: false })).toMatchObject({ ok: true });
    const doc = await db.document.findFirstOrThrow();
    await db.documentAcknowledgement.create({ data: { documentId: doc.id, volunteerId: margaret.id, version: 1 } });
    const until = addMonths(todayISO(), 2);

    expect(await publishVersion({ id: doc.id, note: "", notify: true, graceUntil: todayISO() })).toMatchObject({ ok: false, error: "The grace period needs to end after today." });
    expect(await publishVersion({ id: doc.id, note: "", notify: true, graceUntil: addMonths(todayISO(), 13) })).toMatchObject({ ok: false, error: "Keep the grace period to 12 months or less." });
    expect(await publishVersion({ id: doc.id, note: "Driver help added", notify: true, graceUntil: until })).toMatchObject({
      ok: true,
      message: `Version 2 published. Volunteers who accepted an earlier version have until ${formatDate(until)} to read it, and keep booking until then; anyone new reads it before their first booking; 2 volunteers have been emailed.`,
    });

    const [mine, theirs] = await Promise.all([agreementsFor(margaret), agreementsFor(jess)]);
    expect(mine[0]).toMatchObject({ needsAction: true, dueISO: until });
    expect(theirs[0]).toMatchObject({ needsAction: true, dueISO: null });
    const emails = await db.email.findMany({ where: { kind: "DOCUMENT_UPDATED" } });
    expect(emails.find((e) => e.volunteerId === margaret.id)?.body).toContain(`by ${formatDate(until)}. Your bookings and regular slot carry on as normal until then.`);
    expect(emails.find((e) => e.volunteerId === jess.id)?.body).toContain("before your next booking. Until you do, you will not be able to book new shifts.");
  });

  it("keeps agreements and resources apart", async () => {
    expect(await saveDocument({ id: null, kind: "OTHER", title: "Annual report", summary: "Our year", url: "https://www.satisfyfoodrescue.org.nz/annual-report", body: "", roles: [], notify: false })).toMatchObject({ ok: true, message: "Added. 0 people can see it under Resources." });
    const report = await db.document.findFirstOrThrow();
    expect(await saveDocument({ id: report.id, kind: "AGREEMENT", title: "Annual report", summary: "Our year", url: report.url!, body: "", roles: ["WAREHOUSE"], notify: false })).toMatchObject({ ok: false, error: "A resource cannot become an agreement. Add a new one instead." });
    // Moving between sections of Resources is fine.
    expect(await saveDocument({ id: report.id, kind: "GUIDE", title: "Annual report", summary: "Our year", url: report.url!, body: "", roles: [], notify: false })).toMatchObject({ ok: true });
    expect(await db.email.count()).toBe(0);
  });

  it("refuses an agreement nobody signs, or one with nothing to read", async () => {
    expect(await saveDocument({ id: null, kind: "AGREEMENT", title: "Volunteer Agreement", summary: "Signed by everyone", url: "", body: "Words", roles: [], notify: false })).toMatchObject({ ok: false, error: "Pick the roles that sign it." });
    expect(await saveDocument({ id: null, kind: "POLICY", title: "Policy", summary: "Read me", url: "", body: "", roles: [], notify: false })).toMatchObject({ ok: false, error: "Add the link, or the words volunteers read." });
    expect(await saveDocument({ id: null, kind: "POLICY", title: "Policy", summary: "Read me", url: "http://example.org", body: "", roles: [], notify: false })).toMatchObject({ ok: false, error: "The link must start with https://" });
  });
});

describe("Ministry of Justice renewals", () => {
  beforeEach(async () => {
    await resetDb();
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
  });
  afterEach(() => vi.restoreAllMocks());

  it("remind the volunteer and the coordinator once when due, and again when it runs out", async () => {
    const [due, lastDay, gone, fresh, harvester] = [await makeVolunteer({ firstName: "Due" }), await makeVolunteer({ firstName: "Lastday" }), await makeVolunteer({ firstName: "Gone" }), await makeVolunteer({ firstName: "Fresh" }), await makeVolunteer({ firstName: "Picker", roles: ["HARVEST"] })];
    await saveMojRoles({ roles: ["WAREHOUSE"] });
    const at = (yearsAndDays: number) => isoToDate(addDays(addMonths(today, -36), yearsAndDays));
    await db.mojCheck.createMany({
      data: [
        { volunteerId: due.id, checkedOn: at(30) },
        // Renews today: still current, so it is due, not run out.
        { volunteerId: lastDay.id, checkedOn: at(0) },
        { volunteerId: gone.id, checkedOn: at(-2) },
        { volunteerId: fresh.id, checkedOn: isoToDate(addDays(today, -100)) },
        { volunteerId: harvester.id, checkedOn: at(-2) },
      ],
    });

    expect(await runMojReminders(today)).toEqual({ due: 2, expired: 1, checked: 4 });
    expect(await runMojReminders(today)).toEqual({ due: 0, expired: 0, checked: 4 });
    const emails = await db.email.findMany({ orderBy: { createdAt: "asc" } });
    expect(emails.filter((e) => e.volunteerId === due.id)).toMatchObject([{ kind: "MOJ_CHECK_RENEWAL", subject: "Time to renew your Ministry of Justice check" }]);
    expect(emails.filter((e) => e.volunteerId === lastDay.id)).toMatchObject([{ subject: "Time to renew your Ministry of Justice check" }]);
    expect(await inductionFor(lastDay)).toMatchObject({ moj: { status: "RENEWAL_DUE" } });
    expect(emails.filter((e) => e.volunteerId === gone.id)).toMatchObject([{ kind: "MOJ_CHECK_RENEWAL", subject: "Action needed: your Ministry of Justice check has run out" }]);
    expect(emails.filter((e) => e.volunteerId === null).map((e) => e.kind)).toEqual(["MOJ_CHECK_RENEWAL_COORDINATOR", "MOJ_CHECK_RENEWAL_COORDINATOR", "MOJ_CHECK_RENEWAL_COORDINATOR"]);
  });
});

describe("coordinators' wording", () => {
  beforeEach(async () => {
    await resetDb();
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
  });
  afterEach(() => vi.restoreAllMocks());

  it("is used in place of the standard wording when a message is sent", async () => {
    const v = await makeVolunteer({ firstName: "Margaret" });
    const draft = T.shiftReminder({ firstName: "Margaret", shiftName: "Warehouse sorting (AM)", dateISO: "2026-11-10", start: "09:00", end: "12:00", shiftId: "s1", where: "the warehouse" });
    await db.emailTemplate.create({ data: { key: "shift-reminder", subject: "Tomorrow: {shiftName}", preview: "{time}", body: "Hi {firstName}.\n\nNote: {missing}\n\nSee you at {place}.", ctaLabel: "Open it" } });
    const row = await queueEmail(v, draft);
    expect(row).toMatchObject({ subject: "Tomorrow: Warehouse sorting (AM)", preview: "9am - 12pm", body: "Hi Margaret.\n\nNote: {missing}\n\nSee you at the warehouse.", ctaLabel: "Open it", ctaHref: "/app/shifts/s1" });

    await db.emailTemplate.deleteMany();
    expect(await queueEmail(v, draft)).toMatchObject({ subject: draft.subject, body: draft.body, ctaLabel: "View shift" });
  });
});
