import type { Page } from "@playwright/test";

export const meNoPlan = {
  user: { id: "u1", email: "asha@example.com", displayName: "Asha", institution: null, focusTag: null, role: "STUDENT" },
  stats: { totalVerifiedSeconds: 0, currentStreak: 0, longestStreak: 0 },
  subscription: { plan: null, status: "NONE", currentPeriodEnd: null, hasAccess: false },
};

export const meWithPlan = {
  ...meNoPlan,
  subscription: { plan: "YEARLY", status: "ACTIVE", currentPeriodEnd: "2027-06-01T00:00:00.000Z", hasAccess: true },
};

export const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

export async function mockSignedIn(page: Page, me: unknown = meNoPlan) {
  await page.route("**/api/me", (route) => route.fulfill(json(me)));
}
