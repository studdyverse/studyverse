import { expect, test } from "@playwright/test";

test("landing page shows the brand, rooms and both plans", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Study Together. Grow Together.");
  await expect(page.getByRole("heading", { name: "Quiet Library" })).toBeVisible();
  await expect(page.getByText("₹5").first()).toBeVisible();
  await expect(page.getByText("₹60").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("reconnecting pill appears offline and clears when back online", async ({ page, context }) => {
  await page.goto("/");
  await context.setOffline(true);
  await expect(page.getByRole("status")).toHaveText(/Reconnecting/);
  await context.setOffline(false);
  await expect(page.getByRole("status")).toBeHidden({ timeout: 15_000 });
});
