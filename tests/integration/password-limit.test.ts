import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/passwords";
import { LIMITS } from "@/lib/rate-limit";
import { checkPassword } from "@/lib/sign-in";
import { makeVolunteer, resetDb } from "./helpers";

const PASSWORD = "a-long-test-phrase";

describe("the password limit per address", { timeout: 60_000 }, () => {
  beforeEach(resetDb);

  async function volunteerWithPassword() {
    const v = await makeVolunteer();
    await db.volunteer.update({ where: { id: v.id }, data: { passwordHash: await hashPassword(PASSWORD) } });
    return v;
  }

  // A warehouse of volunteers on one connection must not lock each other out.
  it("does not count sign-ins that succeed", async () => {
    const ip = `10.0.0.${Math.floor(Math.random() * 250)}`;
    const people = [await volunteerWithPassword(), await volunteerWithPassword()];
    for (let i = 0; i < LIMITS.passwordPerIp.limit + 5; i++) {
      expect(await checkPassword(people[i % 2]!.email, PASSWORD, ip)).toMatchObject({ ok: true });
    }
  });

  it("still stops guessing across accounts, even between good sign-ins", async () => {
    const ip = `10.0.1.${Math.floor(Math.random() * 250)}`;
    const me = await volunteerWithPassword();
    const strangers = Array.from({ length: LIMITS.passwordPerIp.limit }, (_, i) => `nobody${i}@example.org`);
    for (const [i, email] of strangers.entries()) {
      expect(await checkPassword(email, "a-wrong-guess", ip)).toMatchObject({ ok: false, mismatch: true });
      if (i % 5 === 0) expect(await checkPassword(me.email, PASSWORD, ip)).toMatchObject({ ok: true });
    }
    expect(await checkPassword(me.email, PASSWORD, ip)).toMatchObject({ ok: false, error: expect.stringContaining("Too many attempts") });
  });
});
