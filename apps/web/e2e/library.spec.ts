import { expect, test } from "@playwright/test";
import { json, meNoPlan, meWithPlan, mockSignedIn } from "./helpers";

const list = {
  materials: [
    { id: "m1", title: "Optics notes", description: "Lenses and mirrors", subject: "Physics", kind: "PDF", status: "READY", published: true, fileName: "optics.pdf", mimeType: "application/pdf", sizeBytes: 2_000_000, createdAt: "2026-06-01T00:00:00.000Z" },
    { id: "m2", title: "Organic lesson 1", description: null, subject: "Chemistry", kind: "VIDEO", status: "READY", published: true, fileName: "l1.mp4", mimeType: "video/mp4", sizeBytes: 90_000_000, createdAt: "2026-06-02T00:00:00.000Z" },
  ],
  subjects: ["Chemistry", "Physics"],
};

test("subscribers see notes and videos with the right actions", async ({ page }) => {
  await mockSignedIn(page, meWithPlan);
  await page.route("**/api/materials?**", (route) => route.fulfill(json(list)));
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Optics notes" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Watch" })).toHaveAttribute("href", "/library/m2");
  await expect(page.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/api/materials/m1/file");
  await expect(page.getByRole("button", { name: "Physics" })).toBeVisible();
});

test("students without a plan are shown how to subscribe", async ({ page }) => {
  await mockSignedIn(page, meNoPlan);
  await page.route("**/api/materials?**", (route) =>
    route.fulfill(json({ error: { code: "subscription_required", message: "Subscribe to open the study library." } }, 402)),
  );
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "The library is part of your plan" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Choose a plan" })).toBeVisible();
});

test("only admins can open the upload page", async ({ page }) => {
  await mockSignedIn(page, meWithPlan);
  await page.goto("/admin/library");
  await expect(page.getByRole("heading", { name: "Only the library admin can open this page" })).toBeVisible();
});

test("the upload form blocks unsupported files before sending anything", async ({ page }) => {
  await mockSignedIn(page, { ...meWithPlan, user: { ...meWithPlan.user, role: "ADMIN" } });
  await page.route("**/api/admin/materials", (route) => route.fulfill(json({ materials: [], subjects: [] })));
  await page.goto("/admin/library");
  await page.getByLabel("Title").fill("Bad file");
  await page.getByLabel("Subject").fill("Physics");
  await page.getByLabel("File").setInputFiles({ name: "virus.exe", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByRole("alert").first()).toContainText("not supported");
});
