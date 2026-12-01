import { expect, test } from "@playwright/test";
import { signInAs } from "./support/auth";

// Harvest-only volunteers see Home, Harvest, Training and Me, never warehouse
// or driver shifts, and nobody else's name on a harvest.
test("a harvest-only volunteer gets the harvest view, with the crew kept private", async ({ page }) => {
  await signInAs(page, "emma");
  // The sidebar, at this width; the phone's tab bar is built from the same list.
  const nav = page.getByRole("navigation", { name: "Main" });
  // Emma leads today's harvest, so Harvest attendance is listed too.
  for (const tab of ["Home", "Harvest", "Training", "My profile", "Harvest attendance"]) await expect(nav.getByRole("link", { name: new RegExp(`^${tab}(?! attendance)`) })).toBeVisible();
  for (const gone of [/^Shifts/, /^Cover/, /^Regular slot/]) await expect(nav.getByRole("link", { name: gone })).toHaveCount(0);
  await expect(page.getByText("Can't make one? Mark me away")).toHaveCount(0);

  await page.goto("/app/shifts");
  await expect(page).toHaveURL(/\/app\/harvest$/);
  await page.goto("/app/slot");
  await expect(page).toHaveURL(/\/app\/profile$/);

  await page.goto("/app");
  await page.getByRole("link", { name: /Lemon and grapefruit picking/ }).first().click();
  await expect(page.getByText("You and 2 other pickers.")).toBeVisible();
  await expect(page.getByText("Names are kept private on harvests.")).toBeVisible();
  await expect(page.getByText(/Te Aroha|Sione/)).toHaveCount(0);

  // Helping regularly is a request to the coordinator, not a role change.
  await page.goto("/app/profile");
  await page.getByRole("button", { name: "Ask to help regularly" }).click();
  await page.getByLabel("What would you like to help with?").fill("Warehouse sorting on Tuesday mornings");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText("Sent to the coordinator. They will be in touch.")).toBeVisible();
  await expect(page.getByText("In training")).toHaveCount(0);
});
