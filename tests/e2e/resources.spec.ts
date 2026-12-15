import { expect, test } from "@playwright/test";
import { signInAs } from "./support/auth";

// Agreements stand alone; health and safety, policies (on a page of their
// own), guides, videos and more from Satisfy sit in Resources, never ticked.
// A new resource can tell volunteers.
test("a coordinator adds a video to Resources, and a volunteer is told and can watch it", async ({ page }) => {
  await signInAs(page, "phillipa");
  await page.goto("/admin/resources");
  await page.getByRole("button", { name: "Add a resource" }).click();
  await page.getByRole("radio", { name: /Guides and videos/ }).check();
  await page.getByLabel("Title").fill("How to swap a shift");
  await page.getByLabel("Summary").fill("A one-minute walk-through of the volunteer app.");
  await page.getByLabel("Link", { exact: true }).fill("https://youtu.be/Dcf9bT9DK94");
  await expect(page.getByText("The video plays inside the app.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Let people know/ })).toBeChecked();
  await page.getByRole("button", { name: "Add resource" }).click();
  await expect(page.getByText(/people can see it under Resources and have been told\./)).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "How to swap a shift" }).getByText("New", { exact: true })).toBeVisible();

  await page.goto("/admin/outbox");
  await expect(page.getByText("New in Resources: How to swap a shift").first()).toBeVisible();

  await page.context().clearCookies();
  await signInAs(page, "margaret");
  // Older emails link to the policies page, which is now Resources.
  await page.goto("/app/policies");
  await expect(page).toHaveURL(/\/app\/resources$/);
  await expect(page.getByRole("heading", { level: 1, name: "Resources" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Health and safety" }).getByRole("link", { name: /Health and Safety Policy/ })).toBeVisible();
  await expect(page.getByText("To read")).toHaveCount(0);
  await page.getByRole("region", { name: "Policies" }).getByRole("link", { name: /All policies/ }).click();
  await expect(page).toHaveURL(/\/app\/resources\/policies$/);
  await expect(page.getByRole("heading", { level: 1, name: "Policies" })).toBeVisible();
  await page.getByRole("link", { name: /Code of Conduct/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Code of Conduct" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Policies/ }).first()).toHaveAttribute("href", "/app/resources/policies");
  await page.goto("/app/resources");

  const guide = page.getByRole("region", { name: "Guides and videos" }).getByRole("link", { name: /How to swap a shift/ });
  await expect(guide.getByText("New", { exact: true })).toBeVisible();
  await guide.click();
  await expect(page.getByRole("heading", { level: 1, name: "How to swap a shift" })).toBeVisible();
  await expect(page.frameLocator('iframe[title="How to swap a shift"]').locator("body")).toBeAttached();
  await expect(page.locator('iframe[title="How to swap a shift"]')).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/Dcf9bT9DK94");
  await expect(page.getByRole("link", { name: /Watch on YouTube/ })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);

  // The agreements from her induction have a page of their own.
  await page.goto("/app/agreements");
  await expect(page.getByRole("heading", { level: 1, name: "Agreements" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Volunteer Agreement/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Health and Safety Policy/ })).toHaveCount(0);
});

test("a coordinator puts the policies in order, and volunteers see it", async ({ page }) => {
  await signInAs(page, "phillipa");
  await page.goto("/admin/resources");
  const policies = page.getByRole("region", { name: "Policies" });
  const before = await policies.getByRole("heading", { level: 3 }).allTextContents();
  await policies.getByRole("button", { name: "Change order of policies" }).click();
  const rows = policies.getByRole("list", { name: "Order of policies" }).getByRole("listitem");
  await expect(policies.getByRole("button", { name: "Save order" })).toBeDisabled();

  // Drag the first below the second.
  const [from, to] = [await rows.nth(0).getByRole("button").boundingBox(), await rows.nth(1).getByRole("button").boundingBox()];
  await page.mouse.move(from!.x + 20, from!.y + 20);
  await page.mouse.down();
  await page.mouse.move(to!.x + 20, to!.y + 24, { steps: 8 });
  await page.mouse.up();
  // For 50 ms after a drop dnd-kit swallows clicks, so that letting go is not
  // one. Nobody is that quick, but a test is.
  await page.waitForTimeout(100);
  const first = (await rows.nth(0).textContent())!;
  expect(before[1]).toContain(first);

  await policies.getByRole("button", { name: "Save order" }).click();
  await expect(page.getByText("Order saved. Volunteers see it straight away.")).toBeVisible();

  await page.context().clearCookies();
  await signInAs(page, "margaret");
  await page.goto("/app/resources/policies");
  await expect(page.getByRole("main").getByRole("listitem").first()).toContainText(first);
});

test("a coordinator downloads the how-to guides from Resources", async ({ page }) => {
  await signInAs(page, "phillipa");
  await page.goto("/admin/resources");
  const guides = page.getByRole("region", { name: "How-to guides" });
  await expect(guides.getByRole("heading", { level: 3 })).toHaveText(["Volunteer guide", "Training slides", "Coordinator guide"]);
  const download = page.waitForEvent("download");
  await guides.getByRole("link", { name: "Download the coordinator guide" }).click();
  expect((await download).suggestedFilename()).toBe("satisfy-coordinator-guide.pdf");

  // Only coordinators can download them, and only the guides in the list.
  expect((await page.request.get("/admin/guides/README.md")).status()).toBe(404);
  await page.context().clearCookies();
  await signInAs(page, "margaret");
  const asVolunteer = await page.request.get("/admin/guides/satisfy-volunteer-guide.pdf", { maxRedirects: 0 });
  expect(asVolunteer.headers()["content-type"] ?? "").not.toContain("application/pdf");
});
