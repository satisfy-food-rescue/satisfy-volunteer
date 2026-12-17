import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SignUpInput } from "@satisfy/core/api";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { submitSignUp } from "@/lib/applications";
import { makeVolunteer, resetDb } from "./helpers";

let n = 0;
/** A valid sign-up from a fresh address, so the rate limits never trip. */
function form(over: Partial<SignUpInput> = {}): SignUpInput {
  n++;
  return {
    firstName: "Aroha",
    lastName: "Ngata",
    email: `Aroha.Ngata${n}@Example.NZ`,
    phone: "021 555 0101",
    streetAddress: "12 Sample Street",
    suburb: "Kaiapoi",
    postcode: "7630",
    interests: ["WAREHOUSE"],
    availability: "Monday and Wednesday mornings",
    emergencyName: "Hemi Ngata",
    emergencyPhone: "027 555 0102",
    message: "Keen to help.",
    privacy: true,
    ...over,
  };
}
const ip = () => `10.0.0.${n}`;

describe("signing up", () => {
  beforeEach(resetDb);
  afterEach(() => vi.restoreAllMocks());

  it("records an application and emails the applicant and the coordinator", async () => {
    const send = vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const input = form();
    const r = await submitSignUp(input, "APP", ip());
    expect(r).toEqual({ ok: true, message: "Thanks, Aroha. We have your application and will be in touch soon." });

    const app = await db.application.findFirstOrThrow();
    expect(app).toMatchObject({
      email: input.email.toLowerCase(),
      source: "APP",
      status: "PENDING",
      streetAddress: "12 Sample Street",
      postcode: "7630",
      interests: ["WAREHOUSE"],
      emergencyName: "Hemi Ngata",
      message: "Keen to help.",
    });
    expect(await db.volunteer.count()).toBe(0);

    const emails = await db.email.findMany({ orderBy: { kind: "asc" } });
    expect(emails.map((e) => [e.kind, e.toEmail, e.applicationId, e.ref])).toEqual([
      ["APPLICATION_RECEIVED", app.email, app.id, `application-received:${app.id}`],
      ["APPLICATION_NEW", "coordinator@example.org", null, `application-new:${app.id}`],
    ]);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    const audiences = send.mock.calls.map((c) => [c[0].to, c[0].audience]);
    expect(audiences).toContainEqual([app.email, "applicant"]);
    expect(audiences).toContainEqual(["coordinator@example.org", "coordinator"]);
  });

  it("emails an existing volunteer to sign in instead, with the same reply", async () => {
    const send = vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const v = await makeVolunteer({ firstName: "Margaret", email: "margaret@example.org" });
    const r = await submitSignUp(form({ email: "Margaret@Example.org" }), "WEBSITE", ip());
    expect(r.ok).toBe(true);
    expect(await db.application.count()).toBe(0);
    const emails = await db.email.findMany();
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ kind: "ALREADY_REGISTERED", volunteerId: v.id, ctaHref: "/sign-in" });
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  });

  it("treats a former volunteer as a new application", async () => {
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const v = await makeVolunteer({ email: "back@example.org" });
    await db.volunteer.update({ where: { id: v.id }, data: { status: "INACTIVE" } });
    expect((await submitSignUp(form({ email: "back@example.org" }), "WEBSITE", ip())).ok).toBe(true);
    expect(await db.application.count({ where: { email: "back@example.org", status: "PENDING" } })).toBe(1);
  });

  it("updates a waiting application instead of adding another, without telling anyone twice", async () => {
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const first = form();
    await submitSignUp(first, "WEBSITE", ip());
    const before = await db.application.findFirstOrThrow();
    await submitSignUp({ ...first, availability: "Fridays", interests: ["VOLUNTEER_DRIVER"] }, "APP", `${ip()}1`);

    const apps = await db.application.findMany();
    expect(apps).toHaveLength(1);
    expect(apps[0]).toMatchObject({ id: before.id, availability: "Fridays", interests: ["VOLUNTEER_DRIVER"], submittedAt: before.submittedAt, source: "WEBSITE" });
    expect(await db.email.count()).toBe(2);
  });

  it("names every field that needs fixing, in form order", async () => {
    const r = await submitSignUp({ ...form(), firstName: " ", email: "nope", phone: "12", interests: [], privacy: false }, "WEBSITE", ip());
    expect(r).toEqual({
      ok: false,
      status: 400,
      error: "Enter your first name.",
      fields: {
        firstName: "Enter your first name.",
        email: "Enter a valid email address.",
        phone: "Enter a phone number with at least 7 digits.",
        interests: "Choose at least one way you would like to help.",
        privacy: "Please confirm you have read the privacy policy.",
      },
    });
    expect(await db.application.count()).toBe(0);
  });

  it("answers a missing or malformed body in words, not types", async () => {
    const r = await submitSignUp({ firstName: "Tama" }, "APP", ip());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.fields?.email).toBe("Enter your email address.");
    expect(r.fields?.interests).toBe("Choose at least one way you would like to help.");
    expect(r.fields).not.toHaveProperty("message");
    expect((await submitSignUp(null, "APP", ip())).ok).toBe(false);
  });

  it("needs a street address and a four-digit postcode, except from an app build that does not ask", async () => {
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const r = await submitSignUp(form({ streetAddress: " ", postcode: "740" }), "WEBSITE", ip());
    expect(r).toMatchObject({ ok: false, fields: { streetAddress: "Enter your street address.", postcode: "Enter a postcode with 4 digits, like 7400." } });
    const old = form();
    delete old.streetAddress;
    delete old.postcode;
    expect((await submitSignUp(old, "APP", ip())).ok).toBe(true);
    expect(await db.application.findFirstOrThrow()).toMatchObject({ streetAddress: null, suburb: "Kaiapoi", postcode: null });
  });

  describe("on the Harvest only form", () => {
    const harvest = (over: Partial<SignUpInput> = {}) => form({ form: "HARVEST", interests: [], availability: "Most weekends", message: "", ...over });
    const subjects = async (email: string) => (await db.email.findMany({ where: { toEmail: email.toLowerCase() }, orderBy: { createdAt: "asc" } })).map((e) => e.subject);

    it("joins the harvest pool straight away, with emails that say Harvest only", async () => {
      vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
      // Whatever it sends as interests, it is for harvests alone.
      const input = harvest({ interests: ["WAREHOUSE"] });
      expect((await submitSignUp(input, "WEBSITE", ip())).ok).toBe(true);
      const v = await db.volunteer.findUniqueOrThrow({ where: { email: input.email.toLowerCase() } });
      expect(v).toMatchObject({ roles: ["HARVEST"], streetAddress: "12 Sample Street", postcode: "7630" });
      expect(await subjects(input.email)).toEqual(["Harvest only: welcome to the Satisfy harvest pool", "Harvest only: set up your Satisfy account"]);
    });

    it("joins the harvest pool while a volunteer application waits, which stays as it was", async () => {
      vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
      const first = form({ interests: ["WAREHOUSE"] });
      await submitSignUp(first, "WEBSITE", ip());
      const again = harvest({ email: first.email, phone: "021 555 0999" });
      expect((await submitSignUp(again, "WEBSITE", `${ip()}2`)).ok).toBe(true);

      const apps = await db.application.findMany({ orderBy: { submittedAt: "asc" } });
      expect(apps).toMatchObject([
        { status: "PENDING", interests: ["WAREHOUSE"], availability: "Monday and Wednesday mornings", message: "Keen to help." },
        { status: "APPROVED", interests: ["HARVEST"], availability: "Most weekends", phone: "021 555 0999" },
      ]);
      expect(await db.volunteer.findUniqueOrThrow({ where: { email: first.email.toLowerCase() } })).toMatchObject({ roles: ["HARVEST"] });
      expect(await subjects(first.email)).toEqual(["We have your volunteer application", "Harvest only: welcome to the Satisfy harvest pool", "Harvest only: set up your Satisfy account"]);
      const welcome = await db.email.findFirstOrThrow({ where: { subject: { startsWith: "Harvest only: welcome" } } });
      expect(welcome.body).toContain("Your application to help with Sorting is separate from this, and still with our volunteer coordinator.");
      expect((await db.email.findMany({ where: { applicationId: null, volunteerId: null } })).map((e) => e.kind).sort()).toEqual(["APPLICATION_NEW", "HARVEST_SIGNUP"]);
    });

    it("splits a sign-up for harvests and more from an older app build, so harvests do not wait", async () => {
      vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
      const input = form({ interests: ["HARVEST", "DISTRIBUTION"], birthYear: 1969 } as Partial<SignUpInput>);
      expect((await submitSignUp(input, "APP", ip())).ok).toBe(true);
      const apps = await db.application.findMany({ orderBy: { submittedAt: "asc" } });
      expect(apps.map((a) => [a.interests, a.status, a.birthYear])).toEqual([
        [["DISTRIBUTION"], "PENDING", null],
        [["HARVEST"], "APPROVED", null],
      ]);
      expect(await db.volunteer.findUniqueOrThrow({ where: { email: input.email.toLowerCase() } })).toMatchObject({ roles: ["HARVEST"], birthYear: null });
    });

    it("keeps a former volunteer's harvest sign-up waiting, once, beside their volunteer application", async () => {
      vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
      const v = await makeVolunteer({ email: "back@example.org" });
      await db.volunteer.update({ where: { id: v.id }, data: { status: "INACTIVE" } });
      await submitSignUp(form({ email: v.email }), "WEBSITE", ip());
      for (let i = 0; i < 2; i++) await submitSignUp(harvest({ email: v.email }), "WEBSITE", `${ip()}3`);
      const apps = await db.application.findMany({ orderBy: { submittedAt: "asc" } });
      expect(apps.map((a) => [a.interests, a.status])).toEqual([
        [["WAREHOUSE"], "PENDING"],
        [["HARVEST"], "PENDING"],
      ]);
      expect(await subjects(v.email)).toEqual(["We have your volunteer application", "Harvest only: we have your sign-up"]);
    });

    it("tells a volunteer with an account how to join the pool, and a harvest only one how to help regularly", async () => {
      vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
      const margaret = await makeVolunteer({ email: "margaret@example.org" });
      const emma = await makeVolunteer({ email: "emma@example.org", roles: ["HARVEST"] });
      await submitSignUp(harvest({ email: margaret.email }), "WEBSITE", ip());
      await submitSignUp(form({ email: emma.email, interests: ["WAREHOUSE"] }), "WEBSITE", ip());
      expect((await db.email.findFirstOrThrow({ where: { volunteerId: margaret.id } })).body).toContain("Count me in for harvests");
      expect((await db.email.findFirstOrThrow({ where: { volunteerId: emma.id } })).body).toContain("Ask to help regularly");
      expect((await db.volunteer.findUniqueOrThrow({ where: { id: emma.id } })).roles).toEqual(["HARVEST"]);
      expect(await db.application.count()).toBe(0);
    });
  });

  it("limits sign-ups from one address", async () => {
    vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const from = "10.9.9.9";
    const results = [];
    for (let i = 0; i < 11; i++) results.push(await submitSignUp(form(), "WEBSITE", from));
    expect(results.slice(0, 10).every((r) => r.ok)).toBe(true);
    expect(results[10]).toMatchObject({ ok: false, status: 429 });
  });
});
