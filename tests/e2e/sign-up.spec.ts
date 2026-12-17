import { expect, test, type Page } from "@playwright/test";
import { PEOPLE, signInAs } from "./support/auth";
import { latestEmailTo } from "./support/db";

async function fillSignUp(page: Page, email: string, harvestOnly = false) {
  await page.getByLabel("First name").fill("Tama");
  await page.getByLabel("Last name").fill("Rewi");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mobile", { exact: true }).fill("021 555 0199");
  await page.getByLabel("Street address").fill("12 Sample Street");
  await page.getByLabel("Suburb or town").fill("Woodend");
  await page.getByLabel("Postcode").fill("7610");
  if (harvestOnly) {
    await expect(page.getByText("Sorting", { exact: true })).toHaveCount(0);
  } else {
    // The checkboxes are drawn; their labels take the click.
    await page.getByText("Sorting", { exact: true }).click();
    await page.getByText("Distribution", { exact: true }).click();
    await expect(page.getByRole("checkbox", { name: /^Sorting/ })).toBeChecked();
    // Harvests have the Harvest only form instead.
    await expect(page.getByRole("checkbox", { name: /^Harvest/ })).toHaveCount(0);
  }
  await page.getByLabel("Usual availability").fill("Thursday mornings");
  await page.getByLabel("Their name").fill("Mere Rewi");
  await page.getByLabel("Their phone").fill("027 555 0198");
  await page.getByText("and am happy for Satisfy").click();
  await expect(page.getByRole("checkbox", { name: /I have read the privacy policy/ })).toBeChecked();
}

test("someone signs up, then the coordinator approves them", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Sign up to volunteer" }).click();
  await expect(page.getByRole("heading", { name: "Sign up to volunteer" })).toBeVisible();

  // Nothing filled in: every field to fix is named, and the first has focus.
  await page.getByRole("button", { name: "Send my application" }).click();
  await expect(page.getByText("Enter your first name.")).toBeVisible();
  await expect(page.getByText("Choose at least one way you would like to help.")).toBeVisible();
  await expect(page.getByText("Please confirm you have read the privacy policy.")).toBeVisible();
  await expect(page.getByLabel("First name")).toBeFocused();

  await fillSignUp(page, "tama.rewi@example.nz");
  await page.getByRole("button", { name: "Send my application" }).click();
  await expect(page.getByRole("heading", { name: "Thanks, Tama" })).toBeVisible();
  await expect(page.getByText("We have emailed a confirmation to tama.rewi@example.nz.")).toBeVisible();
  expect(await latestEmailTo("tama.rewi@example.nz")).toMatchObject({ kind: "APPLICATION_RECEIVED" });

  await signInAs(page, "phillipa");
  await page.goto("/admin/applications");
  const card = page.locator("article").filter({ hasText: "Tama Rewi" });
  await expect(card.getByText("Website sign-up")).toBeVisible();
  await expect(card.getByText("Mere Rewi")).toBeVisible();
  await expect(card.getByText("12 Sample Street, Woodend 7610")).toBeVisible();
  await card.getByRole("button", { name: "Approve Tama" }).click();
  await expect(page.getByText("Tama approved. Account created")).toBeVisible();
  expect(await latestEmailTo("tama.rewi@example.nz", "ACCOUNT_INVITE")).toMatchObject({ kind: "ACCOUNT_INVITE" });
});

test("signing up with an address that has an account says nothing different", async ({ page }) => {
  await page.goto("/sign-up");
  await fillSignUp(page, PEOPLE.margaret);
  await page.getByRole("button", { name: "Send my application" }).click();
  await expect(page.getByRole("heading", { name: "Thanks, Tama" })).toBeVisible();
  expect(await latestEmailTo(PEOPLE.margaret, "ALREADY_REGISTERED")).toMatchObject({ kind: "ALREADY_REGISTERED" });
});

test("a coordinator can open both forms to check them", async ({ page }) => {
  await signInAs(page, "phillipa");
  for (const [path, title] of [["/sign-up", "Sign up to volunteer"], ["/sign-up/harvest", "Harvest only sign-up"]]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await page.getByRole("link", { name: "Back to Applications" }).click();
    await expect(page.getByRole("heading", { name: "Applications", exact: true })).toBeVisible();
  }
});

test("someone signs up on the Harvest only form, and a coordinator deletes them for good", async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByRole("link", { name: "Use the Harvest only form" }).click();
  await expect(page).toHaveURL(/\/sign-up\/harvest$/);
  await expect(page.getByRole("heading", { name: "Harvest only sign-up" })).toBeVisible();
  await fillSignUp(page, "tama.picks@example.nz", true);
  await page.getByRole("button", { name: "Sign up for harvests" }).click();
  await expect(page.getByRole("heading", { name: "Thanks, Tama" })).toBeVisible();
  await expect(page.getByText("You have signed up for harvests only.")).toBeVisible();
  expect(await latestEmailTo("tama.picks@example.nz", "APPLICATION_APPROVED")).toMatchObject({ subject: "Harvest only: welcome to the Satisfy harvest pool" });
  expect(await latestEmailTo("tama.picks@example.nz", "ACCOUNT_INVITE")).toMatchObject({ subject: "Harvest only: set up your Satisfy account" });

  await signInAs(page, "phillipa");
  await page.goto("/admin/applications");
  await page.getByRole("listitem").filter({ hasText: "Tama Rewi" }).filter({ hasText: "harvests only" }).getByRole("link", { name: "Profile" }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Type Tama Rewi to confirm").fill("Tama");
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Type Tama Rewi to confirm.");
  await dialog.getByLabel("Type Tama Rewi to confirm").fill("Tama Rewi");
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByText("Tama Rewi has been deleted.")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/volunteers$/);
});
