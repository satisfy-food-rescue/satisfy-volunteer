import { expect, test } from "@playwright/test";
import { signInAs } from "./support/auth";

test.describe("landing page", () => {
  test("welcomes visitors and leads to signing up or signing in", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Volunteer with Satisfy Food Rescue");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rescue good kai with us.");
    for (const role of ["Sorting", "Distribution", "Site support", "Volunteer driver", "Driver help", "Harvest"]) {
      await expect(page.getByRole("heading", { level: 3, name: role })).toBeVisible();
    }

    await page.getByRole("link", { name: "Sign up to volunteer" }).first().click();
    await expect(page).toHaveURL(/\/sign-up$/);
    await page.goto("/");
    await page.getByRole("link", { name: "I already volunteer" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    // The logo on every signed-out page leads back here.
    await page.getByRole("link", { name: "Satisfy Food Rescue volunteers: home" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("sends people who are signed in to their own area", async ({ page }) => {
    await signInAs(page, "margaret");
    await page.goto("/");
    await expect(page).toHaveURL(/\/app$/);
  });

  test("can only be framed by this site and Awhina Tech", async ({ request }) => {
    const res = await request.get("/");
    expect(res.headers()["x-frame-options"]).toBeUndefined();
    expect(res.headers()["content-security-policy"]).toBe("frame-ancestors 'self' https://awhinatech.nz https://*.awhinatech.nz");
  });
});
