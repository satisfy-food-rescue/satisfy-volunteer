import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import * as mailer from "@/lib/mailer";
import { findUsableToken, sendSignInLink, setPasswordWithLink } from "@/lib/auth";
import { verifyPassword } from "@/lib/passwords";
import { POST as lookUpLink } from "@/app/api/mobile/auth/reset-link/route";
import { POST as choosePassword } from "@/app/api/mobile/auth/reset-link/password/route";
import { makeVolunteer, resetDb } from "./helpers";

function tokenFrom(call: unknown[]) {
  const href = (call[0] as { ctaHref: string }).ctaHref;
  return new URL(href).searchParams.get("token")!;
}

describe("sign-in links", () => {
  beforeEach(resetDb);
  afterEach(() => vi.restoreAllMocks());

  it("email a usable link without storing it", async () => {
    const send = vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const v = await makeVolunteer({ firstName: "Jess" });
    expect(await sendSignInLink(v, "INVITE")).toBe(true);
    const raw = tokenFrom(send.mock.calls[0]);
    expect(send.mock.calls[0][0]).toMatchObject({ ctaHref: expect.stringMatching(/^https:\/\/volunteers\.example\.org\/reset-password\?token=/) });

    // Only the hash is kept, and the logged email has no link.
    const stored = await db.authToken.findFirstOrThrow({ where: { volunteerId: v.id } });
    expect(stored.tokenHash).not.toBe(raw);
    const logged = await db.email.findFirstOrThrow({ where: { volunteerId: v.id } });
    expect(logged).toMatchObject({ kind: "ACCOUNT_INVITE", ctaHref: null, status: "SENT" });
    expect(JSON.stringify(logged)).not.toContain(raw);

    expect((await findUsableToken(raw))?.volunteerId).toBe(v.id);
    expect(await findUsableToken("not-a-token")).toBeNull();
  });

  it("revoke the previous link of the same kind", async () => {
    const send = vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const v = await makeVolunteer();
    await sendSignInLink(v, "PASSWORD_RESET");
    await sendSignInLink(v, "PASSWORD_RESET");
    const [first, second] = send.mock.calls.map(tokenFrom);
    expect(await findUsableToken(first)).toBeNull();
    expect(await findUsableToken(second)).not.toBeNull();
  });

  it("stop working once expired, used, or the account is deactivated", async () => {
    const send = vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const v = await makeVolunteer();
    await sendSignInLink(v, "PASSWORD_RESET");
    const raw = tokenFrom(send.mock.calls[0]);

    await db.volunteer.update({ where: { id: v.id }, data: { status: "INACTIVE" } });
    expect(await findUsableToken(raw)).toBeNull();
    await db.volunteer.update({ where: { id: v.id }, data: { status: "ACTIVE" } });

    await db.authToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await findUsableToken(raw)).toBeNull();
    await db.authToken.updateMany({ data: { expiresAt: new Date(Date.now() + 60_000), usedAt: new Date() } });
    expect(await findUsableToken(raw)).toBeNull();
  });

  it("report a failed send so the coordinator can retry", async () => {
    vi.spyOn(mailer, "sendEmail").mockRejectedValue(new Error("Resend: invalid_from_address"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const v = await makeVolunteer();
    expect(await sendSignInLink(v, "INVITE")).toBe(false);
    expect(await db.email.findFirstOrThrow({ where: { volunteerId: v.id } })).toMatchObject({ status: "FAILED", lastError: expect.stringContaining("invalid_from_address") });
  });

  it("set a password once, signing out everywhere else", async () => {
    const send = vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const v = await makeVolunteer();
    await db.session.create({ data: { tokenHash: "old", volunteerId: v.id, expiresAt: new Date(Date.now() + 60_000) } });
    await sendSignInLink(v, "PASSWORD_RESET");
    await sendSignInLink(v, "INVITE");
    const [reset] = send.mock.calls.map(tokenFrom);

    const updated = await setPasswordWithLink(reset, "a long enough phrase");
    expect(updated?.id).toBe(v.id);
    expect(await verifyPassword("a long enough phrase", updated!.passwordHash!)).toBe(true);
    expect(updated!.emailVerifiedAt).not.toBeNull();
    expect(await db.session.count({ where: { volunteerId: v.id } })).toBe(0);
    // The other link goes too, and this one works once.
    expect(await db.authToken.count({ where: { volunteerId: v.id, usedAt: null } })).toBe(0);
    expect(await setPasswordWithLink(reset, "another long phrase")).toBeNull();
  });
});

describe("sign-in links opened in the app", () => {
  beforeEach(resetDb);
  afterEach(() => vi.restoreAllMocks());

  const post = (body: unknown) => new NextRequest("https://volunteers.example.org/api/mobile", { method: "POST", body: JSON.stringify(body), headers: { "user-agent": "Satisfy/1.0.10" } });
  const noParams = { params: Promise.resolve({}) };

  it("look the link up without using it, then set the password and sign this phone in", async () => {
    const send = vi.spyOn(mailer, "sendEmail").mockResolvedValue("re");
    const v = await makeVolunteer({ firstName: "Jess", email: "jess@example.org" });
    await sendSignInLink(v, "INVITE");
    const token = tokenFrom(send.mock.calls[0]);

    for (let i = 0; i < 2; i++) {
      const res = await lookUpLink(post({ token }), noParams);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ firstName: "Jess", email: "jess@example.org", invite: true, hasPassword: false });
    }

    const short = await choosePassword(post({ token, password: "short" }), noParams);
    expect(short.status).toBe(400);
    expect(await short.json()).toEqual({ error: "Use at least 8 characters." });

    const res = await choosePassword(post({ token, password: "a long enough phrase" }), noParams);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.token).toEqual(expect.any(String));
    expect(body.session.me).toMatchObject({ firstName: "Jess" });
    expect(await db.session.findFirstOrThrow({ where: { volunteerId: v.id } })).toMatchObject({ client: "APP", userAgent: "Satisfy/1.0.10" });

    // Spent now.
    expect((await lookUpLink(post({ token }), noParams)).status).toBe(410);
    expect((await choosePassword(post({ token, password: "another long phrase" }), noParams)).status).toBe(410);
  });

  it("refuse a missing or unknown link", async () => {
    expect((await lookUpLink(post({}), noParams)).status).toBe(410);
    expect((await lookUpLink(post({ token: "not-a-token" }), noParams)).status).toBe(410);
    expect((await choosePassword(post({ token: "not-a-token", password: "a long enough phrase" }), noParams)).status).toBe(410);
  });
});
