import { expect, test } from "@playwright/test";
import { json, meNoPlan, meWithPlan, mockSignedIn } from "./helpers";

// Razorpay's script is replaced with a stub that "pays" as soon as the window opens.
const razorpayStub = `
  window.Razorpay = function (opts) {
    this.on = function () {};
    this.open = function () {
      setTimeout(function () {
        opts.handler({ razorpay_order_id: opts.order_id, razorpay_payment_id: "pay_e2e", razorpay_signature: "a".repeat(64) });
      }, 50);
    };
  };
`;

test("yearly is preselected and paying activates access", async ({ page }) => {
  let checkoutBody: unknown;
  await mockSignedIn(page, meNoPlan);
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) =>
    route.fulfill({ contentType: "application/javascript", body: razorpayStub }),
  );
  await page.route("**/api/subscription/checkout", (route) => {
    checkoutBody = route.request().postDataJSON();
    return route.fulfill(
      json({ keyId: "rzp_test", orderId: "order_e2e", amountPaise: 6000, currency: "INR", prefill: { name: "Asha", email: "asha@example.com" } }),
    );
  });
  await page.route("**/api/subscription/verify", (route) => route.fulfill(json(meWithPlan)));

  await page.goto("/subscribe");
  await expect(page.getByRole("radio", { name: /Yearly/ })).toBeChecked();
  await page.getByRole("button", { name: "Pay ₹60" }).click();

  await expect(page.getByRole("heading", { name: "You are in" })).toBeVisible();
  expect(checkoutBody).toEqual({ planId: "YEARLY", provider: "RAZORPAY" });
});

test("closing the payment window returns to the plan choice", async ({ page }) => {
  await mockSignedIn(page, meNoPlan);
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.Razorpay = function (o) { this.on = function () {}; this.open = function () { setTimeout(o.modal.ondismiss, 50); }; };`,
    }),
  );
  await page.route("**/api/subscription/checkout", (route) =>
    route.fulfill(json({ keyId: "k", orderId: "order_x", amountPaise: 500, currency: "INR", prefill: { name: "A", email: "a@b.co" } })),
  );
  await page.goto("/subscribe");
  await page.getByRole("radio", { name: /Monthly/ }).check({ force: true });
  await page.getByRole("button", { name: "Pay ₹5" }).click();
  await expect(page.getByRole("button", { name: "Pay ₹5" })).toBeEnabled();
});

test("a provider error is shown and the student can retry", async ({ page }) => {
  await mockSignedIn(page, meNoPlan);
  await page.route("**/api/subscription/checkout", (route) =>
    route.fulfill(json({ error: { code: "payment_provider_error", message: "We could not start the payment. Try again in a moment." } }, 502)),
  );
  await page.goto("/subscribe");
  await page.getByRole("button", { name: "Pay ₹60" }).click();
  await expect(page.getByRole("alert")).toContainText("could not start the payment");
  await expect(page.getByRole("button", { name: "Pay ₹60" })).toBeEnabled();
});

test("existing subscribers are told when their time ends", async ({ page }) => {
  await mockSignedIn(page, meWithPlan);
  await page.goto("/subscribe");
  await expect(page.getByRole("heading", { name: "Add more time" })).toBeVisible();
  await expect(page.getByText(/until 1 June 2027/)).toBeVisible();
});
