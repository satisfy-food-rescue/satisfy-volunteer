import { expect, test } from "@playwright/test";
import { signInAs } from "./support/auth";

// Every weekly shift type works the same way, a volunteer-driven route too:
// its days can change, and each has a usual person.
test("a coordinator adds a day to a volunteer-driven route and picks who drives it", async ({ page }) => {
  await signInAs(page, "phillipa");
  await page.goto("/admin/shift-types");
  const hurunui = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Driver help: Hurunui" }) });
  await hurunui.getByRole("button", { name: "Edit shift type" }).click();
  await hurunui.getByRole("checkbox", { name: "Fri" }).check({ force: true });
  await hurunui.getByRole("button", { name: "Save shift type" }).click();
  await expect(page.getByText("Shift type saved. Add the Fri shifts from the roster's bulk scheduler.")).toBeVisible();
  await expect(hurunui.getByText("Tue, Thu, Fri")).toBeVisible();

  await hurunui.getByRole("combobox", { name: "Usual driver on Driver help: Hurunui, Friday" }).click();
  await page.getByRole("option", { name: "Dave Hollis" }).click();
  await expect(page.getByText(/Dave is usually on Driver help: Hurunui on Fridays\./)).toBeVisible();
});

// Agreements are for volunteers.
test("an employee who does not volunteer has no agreements", async ({ page }) => {
  await signInAs(page, "dave");
  await page.goto("/app/profile");
  await expect(page.getByRole("link", { name: "Resources" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Agreements" })).toHaveCount(0);
  await page.goto("/app/agreements");
  await expect(page).toHaveURL(/\/app\/roster$/);
});
