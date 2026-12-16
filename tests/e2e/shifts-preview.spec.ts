import { expect, test } from "@playwright/test";
import { bookSessionThisWeek, createVolunteer, issueSignInLink } from "./support/db";

// Someone who cannot book any of the week sees why, with the week folded
// away as a preview; a training session they are going to keeps it open.
// Training says once that the induction comes first.
test("a new volunteer's week folds into a preview until they book a session", async ({ page }) => {
  const email = "nova.preview@example.nz";
  await createVolunteer("Nova", email);
  await page.goto(await issueSignInLink(email, "INVITE"));
  await page.getByLabel("New password").fill("a-preview-phrase");
  await page.getByLabel("Type it again").fill("a-preview-phrase");
  await page.getByRole("button", { name: "Set password and sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);

  // Training says once, in the banner, that the modules wait for the induction.
  await page.goto("/app/training");
  await expect(page.getByText("Your modules open once it is done.")).toBeVisible();
  await expect(page.getByText("Opens once your induction is done.")).toHaveCount(0);
  await expect(page.getByText("Not yet completed.")).toHaveCount(0);

  await page.goto("/app/shifts");
  await expect(page.getByText("None of these shifts are open to you yet")).toBeVisible();
  await expect(page.getByText("Preview this week's shifts")).toBeVisible();

  const sessionName = await bookSessionThisWeek(email);
  await page.reload();
  await expect(page.getByText("Preview this week's shifts")).toHaveCount(0);
  await expect(page.getByText(sessionName).first()).toBeVisible();
});
