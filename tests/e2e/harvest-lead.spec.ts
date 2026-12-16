import { expect, test } from "@playwright/test";
import { signInAs } from "./support/auth";

// Each harvest has its own site induction, ticked before signing up and kept
// to look back over. A harvest's lead marks attendance from their phone.
test("a coordinator changes a site induction and picks a lead; the lead re-accepts it and marks attendance", async ({ page }) => {
  await signInAs(page, "phillipa");
  await page.goto("/admin/harvests");
  await page.getByRole("link", { name: /Lemon and grapefruit picking/ }).first().click();
  await expect(page.getByText("Accepted by 2 of the 3 signed up.")).toBeVisible();
  await expect(page.getByText("Induction not accepted")).toBeVisible();
  const harvestUrl = page.url();

  await page.getByRole("link", { name: "Edit shift" }).click();
  const words = page.getByLabel("What volunteers read");
  await words.fill(`${await words.inputValue()}\n\nThe ram has moved to the bottom paddock.`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved. 3 people signed up have been asked to read the site induction again.")).toBeVisible();

  await page.getByLabel("Harvest lead").click();
  await page.getByRole("option", { name: "Emma Whitcombe" }).click();
  await expect(page.getByText("Emma is leading this harvest and has been told.")).toBeVisible();

  await page.context().clearCookies();
  await signInAs(page, "emma");
  await page.goto(harvestUrl.replace("/admin/roster/", "/app/shifts/"));
  await expect(page.getByText(/This has changed since you accepted it/)).toBeVisible();
  await expect(page.getByText(/The ram has moved to the bottom paddock\./)).toBeVisible();
  await expect(page.getByRole("link", { name: /You're leading this harvest/ })).toBeVisible();

  // The lead cannot drop out of their own harvest here: a coordinator finds
  // another lead. They accept the changed induction where they are.
  await expect(page.getByRole("button", { name: "Cancel my booking" })).toHaveCount(0);
  await expect(page.getByText(/Let a coordinator know, so they can find another lead/)).toBeVisible();
  await page.getByRole("button", { name: "I have read it and accept it" }).click();
  await expect(page.getByText(/You accepted this on/)).toBeVisible();

  // Today's harvest is hers to lead.
  await page.goto("/app");
  await page.getByRole("link", { name: /You're leading Orange picking today/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Orange picking" })).toBeVisible();
  await expect(page.getByText("Induction not accepted")).toBeVisible();
  const fiona = page.getByRole("group", { name: "Attendance for Fiona Grant" });
  const fionaRow = page.getByRole("listitem").filter({ has: fiona });
  await fiona.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Fiona signed in.")).toBeVisible();
  // Where she is shows as a status; the row offers only what comes next.
  await expect(fionaRow.getByText("On site")).toBeVisible();
  await expect(fiona.getByRole("button", { name: "Sign in" })).toHaveCount(0);
  await fiona.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Fiona signed out.")).toBeVisible();
  await expect(fionaRow.getByText("Signed out", { exact: true })).toBeVisible();
  await expect(page.getByText(/^In .+, out .+/)).toBeVisible();

  // Undoing clears a time, so it asks first.
  await fiona.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("alertdialog", { name: "Undo Fiona's sign-out?" })).toBeVisible();
  await page.getByRole("button", { name: "Undo sign-out" }).click();
  await expect(page.getByText("Fiona is back on site.")).toBeVisible();
  await expect(fiona.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(fionaRow.getByText("On site")).toBeVisible();
  await page.screenshot({ path: "test-results/attendance.png", fullPage: true });
});
