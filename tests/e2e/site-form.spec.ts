import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { signInAs } from "./support/auth";

// Photos and maps on a harvest's site form print with it and go into the
// site induction volunteers read.
test("a coordinator adds a map to the site form, and volunteers see it in the site induction", async ({ page }) => {
  const map = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#b7d38f" } }).png().toBuffer();

  await signInAs(page, "phillipa");
  await page.goto("/admin/harvests");
  await page.getByRole("link", { name: /Lemon and grapefruit picking/ }).first().click();
  await expect(page).toHaveURL(/\/admin\/roster\/[^/]+$/);
  const harvestUrl = page.url();
  await page.getByRole("link", { name: /Site scope and induction form/ }).click();

  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add images to Site layout" }).click();
  await (await chooser).setFiles({ name: "map.png", mimeType: "image/png", buffer: map });
  await page.getByLabel("Caption for Site layout, image 1").fill("The paddocks");
  await expect(page.getByRole("listitem").getByAltText("The paddocks")).toHaveJSProperty("naturalWidth", 1200);

  // A file that only claims to be an image is turned away.
  const second = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add images to Parking" }).click();
  await (await second).setFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
  await expect(page.getByText(/can't be read as an image/)).toBeVisible();

  await page.getByText("Use it for the harvest's site induction").click();
  await page.getByRole("button", { name: "Save form" }).click();
  await expect(page.getByText(/Site form saved and used for the site induction/)).toBeVisible();

  // Printed: the answers and the map, without the menu or the form's boxes.
  await page.reload();
  await page.emulateMedia({ media: "print" });
  const printed = page.locator("[data-site-form-print]");
  await expect(printed.getByAltText("The paddocks")).toBeVisible();
  await expect(printed.getByText("On the grass by the gate, nose in.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save form" })).toBeHidden();
  await expect(page.getByRole("link", { name: "Volunteers" })).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  await page.context().clearCookies();
  await signInAs(page, "emma");
  await page.goto(harvestUrl.replace("/admin/roster/", "/app/shifts/"));
  const shown = page.getByRole("list", { name: "Photos and maps of the site" }).getByAltText("The paddocks");
  await shown.scrollIntoViewIfNeeded();
  await expect(shown).toHaveJSProperty("naturalWidth", 1200);

  // Private to people who are signed in.
  const src = await shown.getAttribute("src");
  await page.context().clearCookies();
  expect((await page.request.get(src!)).status()).toBe(404);
});
