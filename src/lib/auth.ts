import "server-only";
import { z } from "zod";
import type { AuthTokenPurpose, Volunteer } from "@/generated/prisma/client";
import { PASSWORD_MIN } from "./auth-shared";
import { db } from "./db";
import { harvestOnly } from "./domain";
import { accountInvite, passwordReset } from "./email-templates";
import { sendSignInLinkEmail } from "./emails";
import { absoluteUrl } from "./env";
import { hashPassword, hashToken, newToken } from "./session";

// Single-use sign-in links. An invite (sent when an admin creates an account,
// worded for the admin when it is a coordinator's) and a password reset
// (forgot password, or "first time here?" for someone whose account was
// imported) both let the holder set a password and sign in. Only the SHA-256
// of the token is stored.

type LinkPurpose = Extract<AuthTokenPurpose, "INVITE" | "PASSWORD_RESET">;

export const TOKEN_TTL_HOURS: Record<LinkPurpose, number> = {
  INVITE: 7 * 24,
  PASSWORD_RESET: 2,
};

/** Issues a fresh link (revoking any unused one of the same kind) and emails
 *  it. Returns whether the email was handed to the provider. */
export async function sendSignInLink(volunteer: Volunteer, purpose: LinkPurpose): Promise<boolean> {
  const raw = newToken();
  const hours = TOKEN_TTL_HOURS[purpose];
  await db.$transaction([
    db.authToken.deleteMany({ where: { volunteerId: volunteer.id, purpose, usedAt: null } }),
    db.authToken.create({
      data: { tokenHash: hashToken(raw), volunteerId: volunteer.id, purpose, expiresAt: new Date(Date.now() + hours * 3_600_000) },
    }),
  ]);
  const url = absoluteUrl(`/reset-password?token=${raw}`);
  const draft =
    purpose === "INVITE"
      ? accountInvite({ firstName: volunteer.firstName, expiresDays: hours / 24, coordinator: volunteer.role === "ADMIN", staff: volunteer.role === "STAFF", harvestOnly: harvestOnly(volunteer) })
      : passwordReset({ firstName: volunteer.firstName, expiresHours: hours, hasPassword: volunteer.passwordHash !== null });
  return sendSignInLinkEmail(volunteer, draft, url);
}

/** Looks a link up without using it (GET requests from link scanners must
 *  not burn it). Null when unknown, used, expired or the account is inactive.
 *  Only invite and reset links count: the native app's Google handoff code
 *  must never be able to set a password. */
export async function findUsableToken(raw: string) {
  if (!raw) return null;
  const token = await db.authToken.findUnique({ where: { tokenHash: hashToken(raw) }, include: { volunteer: true } });
  if (!token || (token.purpose !== "INVITE" && token.purpose !== "PASSWORD_RESET")) return null;
  if (token.usedAt || token.expiresAt <= new Date() || token.volunteer.status !== "ACTIVE") return null;
  return token;
}

/** The app's answer to a link that cannot be used. */
export const LINK_EXPIRED = "This link has expired or has already been used. Ask for a new one.";

/** The rule for a new password, on the website and in the native app. */
export const NEW_PASSWORD = z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`).max(200, "That is too long.");

/** Uses an invite or reset link to set the account's password, for the
 *  website and the native app alike. On success the link is spent, every
 *  session and other link of the account is gone, and the caller signs the
 *  holder in on its own client. Null when the link cannot be used. */
export async function setPasswordWithLink(raw: string, password: string): Promise<Volunteer | null> {
  const token = await findUsableToken(raw);
  if (!token) return null;
  const passwordHash = await hashPassword(password);
  const now = new Date();
  return db.$transaction(async (tx) => {
    // Claim the token first: a double submit gets exactly one winner.
    const claim = await tx.authToken.updateMany({ where: { id: token.id, usedAt: null }, data: { usedAt: now } });
    if (claim.count === 0) return null;
    const volunteer = await tx.volunteer.update({
      where: { id: token.volunteerId },
      // Receiving the link proves the inbox is theirs.
      data: { passwordHash, emailVerifiedAt: token.volunteer.emailVerifiedAt ?? now },
    });
    // A new password signs out every other device and kills any other links.
    await tx.session.deleteMany({ where: { volunteerId: token.volunteerId } });
    await tx.authToken.deleteMany({ where: { volunteerId: token.volunteerId, usedAt: null } });
    return volunteer;
  });
}
