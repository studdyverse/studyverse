import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addMonthsUtc,
  hasAccess,
  loginInputSchema,
  nextPeriod,
  profileUpdateInputSchema,
  signupInputSchema,
} from "./index";

const d = (s: string) => new Date(s);

describe("addMonthsUtc", () => {
  it("adds calendar months", () => {
    assert.equal(addMonthsUtc(d("2026-03-10T08:00:00Z"), 1).toISOString(), "2026-04-10T08:00:00.000Z");
    assert.equal(addMonthsUtc(d("2026-03-10T08:00:00Z"), 12).toISOString(), "2027-03-10T08:00:00.000Z");
  });
  it("clamps to the last day of shorter months", () => {
    assert.equal(addMonthsUtc(d("2026-01-31T00:00:00Z"), 1).toISOString(), "2026-02-28T00:00:00.000Z");
    assert.equal(addMonthsUtc(d("2028-02-29T00:00:00Z"), 12).toISOString(), "2029-02-28T00:00:00.000Z");
  });
  it("rolls over the year", () => {
    assert.equal(addMonthsUtc(d("2026-12-15T00:00:00Z"), 1).toISOString(), "2027-01-15T00:00:00.000Z");
  });
});

describe("hasAccess", () => {
  const now = d("2026-06-01T00:00:00Z");
  it("is true only for a paid period that has not ended", () => {
    assert.equal(hasAccess({ status: "ACTIVE", currentPeriodEnd: d("2026-06-02T00:00:00Z") }, now), true);
    assert.equal(hasAccess({ status: "CANCELLED", currentPeriodEnd: d("2026-06-02T00:00:00Z") }, now), true);
    assert.equal(hasAccess({ status: "ACTIVE", currentPeriodEnd: d("2026-05-31T00:00:00Z") }, now), false);
    assert.equal(hasAccess({ status: "ACTIVE", currentPeriodEnd: now }, now), false);
    assert.equal(hasAccess({ status: "INCOMPLETE", currentPeriodEnd: d("2027-01-01T00:00:00Z") }, now), false);
    assert.equal(hasAccess({ status: "PAST_DUE", currentPeriodEnd: d("2027-01-01T00:00:00Z") }, now), false);
    assert.equal(hasAccess(null, now), false);
    assert.equal(hasAccess({ status: "ACTIVE", currentPeriodEnd: null }, now), false);
  });
});

describe("nextPeriod", () => {
  const now = d("2026-06-01T00:00:00Z");
  it("starts now for a new or lapsed subscriber", () => {
    assert.equal(nextPeriod("MONTHLY", null, now).end.toISOString(), "2026-07-01T00:00:00.000Z");
    const lapsed = { status: "EXPIRED" as const, currentPeriodEnd: d("2026-01-01T00:00:00Z") };
    assert.equal(nextPeriod("YEARLY", lapsed, now).start.toISOString(), now.toISOString());
  });
  it("extends from the current period end when paying early", () => {
    const active = { status: "ACTIVE" as const, currentPeriodEnd: d("2026-06-20T00:00:00Z") };
    const p = nextPeriod("MONTHLY", active, now);
    assert.equal(p.start.toISOString(), "2026-06-20T00:00:00.000Z");
    assert.equal(p.end.toISOString(), "2026-07-20T00:00:00.000Z");
  });
});

describe("auth schemas", () => {
  it("normalises email and rejects weak input", () => {
    const ok = signupInputSchema.parse({ email: "  Asha@Example.COM ", password: "longenough", displayName: " Asha " });
    assert.equal(ok.email, "asha@example.com");
    assert.equal(ok.displayName, "Asha");
    assert.equal(signupInputSchema.safeParse({ email: "nope", password: "longenough", displayName: "Asha" }).success, false);
    assert.equal(signupInputSchema.safeParse({ email: "a@b.co", password: "short", displayName: "Asha" }).success, false);
    assert.equal(loginInputSchema.safeParse({ email: "a@b.co", password: "" }).success, false);
  });
  it("requires at least one profile field", () => {
    assert.equal(profileUpdateInputSchema.safeParse({}).success, false);
    assert.equal(profileUpdateInputSchema.safeParse({ focusTag: null }).success, true);
  });
});
