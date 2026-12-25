import { expect, test } from "@playwright/test";
import { json, meNoPlan } from "./helpers";

// These specs mock the API so they run without a database. A full-stack run comes with the CI database.

test("signing up sends a new student to choose a plan", async ({ page }) => {
  await page.route("**/api/auth/signup", (route) => route.fulfill(json(meNoPlan, 201)));
  await page.route("**/api/me", (route) => route.fulfill(json(meNoPlan)));
  await page.goto("/signup");
  await page.getByLabel("Name shown on your desk").fill("Asha");
  await page.getByLabel("Email").fill("asha@example.com");
  await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/subscribe$/);
  await expect(page.getByRole("heading", { name: "Choose your plan" })).toBeVisible();
});

test("a wrong password shows the server's message and keeps the form", async ({ page }) => {
  await page.route("**/api/auth/login", (route) =>
    route.fulfill(json({ error: { code: "unauthorized", message: "Email or password is incorrect." } }, 401)),
  );
  await page.goto("/login");
  await page.getByLabel("Email").fill("asha@example.com");
  await page.getByLabel("Password").fill("wrong wrong wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Email or password is incorrect.");
  await expect(page).toHaveURL(/\/login$/);
});

test("weak passwords are caught before any request is sent", async ({ page }) => {
  let called = false;
  await page.route("**/api/auth/signup", (route) => {
    called = true;
    return route.fulfill(json(meNoPlan, 201));
  });
  await page.goto("/signup");
  await page.getByLabel("Name shown on your desk").fill("Asha");
  await page.getByLabel("Email").fill("asha@example.com");
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toContainText("at least 8");
  expect(called).toBe(false);
});

test("the account page sends signed-out visitors to sign in", async ({ page }) => {
  await page.route("**/api/me", (route) =>
    route.fulfill(json({ error: { code: "unauthorized", message: "Sign in to continue." } }, 401)),
  );
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
});

test("a failed Google sign-in explains itself on the login page", async ({ page }) => {
  await page.goto("/login?error=google_failed");
  await expect(page.getByRole("alert")).toContainText("Google sign-in did not finish");
});
