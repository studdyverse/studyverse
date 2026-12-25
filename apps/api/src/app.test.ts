import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hmacHex, makeApp, ORIGIN, razorpayFetchStub, razorpayWebhook, SECRETS, signup } from "./test-helpers";

describe("basics and protections", () => {
  it("serves health and ready", async () => {
    const { app } = await makeApp();
    assert.equal((await app.inject("/api/health")).statusCode, 200);
    assert.deepEqual((await app.inject("/api/ready")).json(), { ok: true, database: "up" });
  });
  it("requires sign-in for private routes", async () => {
    const { app } = await makeApp();
    for (const url of ["/api/me", "/api/users/00000000-0000-4000-8000-000000000000"]) {
      const res = await app.inject(url);
      assert.equal(res.statusCode, 401);
      assert.equal(res.json().error.code, "unauthorized");
    }
    assert.equal((await app.inject({ method: "POST", url: "/api/subscription/checkout", headers: ORIGIN, payload: {} })).statusCode, 401);
  });
  it("rejects writes from another site", async () => {
    const { app } = await makeApp();
    const res = await app.inject({ method: "POST", url: "/api/auth/login", headers: { origin: "https://evil.example" }, payload: {} });
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().error.code, "bad_origin");
  });
  it("answers unknown routes with the JSON error shape", async () => {
    const { app } = await makeApp();
    const res = await app.inject("/api/nope");
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error.code, "not_found");
  });
  it("rate limits repeated login attempts", async () => {
    const { app } = await makeApp();
    let last = 0;
    for (let i = 0; i < 12; i++) {
      last = (await app.inject({ method: "POST", url: "/api/auth/login", headers: ORIGIN, payload: { email: "x@y.co", password: "pw" } })).statusCode;
    }
    assert.equal(last, 429);
  });
});

describe("google sign-in when not configured", () => {
  it("sends the student back to the form instead of showing raw JSON", async () => {
    const { app } = await makeApp();
    const res = await app.inject("/api/auth/google");
    assert.equal(res.statusCode, 302);
    assert.equal(res.headers.location, "http://localhost:3000/login?error=google_unavailable");
  });
});

describe("auth flow", () => {
  it("signs up, sets a secure-by-default cookie, and returns the profile", async () => {
    const { app, state } = await makeApp();
    const { res } = await signup(app);
    assert.equal(res.statusCode, 201);
    const cookie = res.cookies.find((c) => c.name === "sv_session")!;
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, "Lax");
    assert.equal(res.json().subscription.status, "NONE");
    assert.equal(res.json().subscription.hasAccess, false);
    // only the hash of the token is stored
    assert.ok(!state.sessions.has(cookie.value));
  });
  it("validates input and blocks duplicate emails", async () => {
    const { app } = await makeApp();
    const bad = await app.inject({ method: "POST", url: "/api/auth/signup", headers: ORIGIN, payload: { email: "nope", password: "x", displayName: "A" } });
    assert.equal(bad.statusCode, 400);
    assert.equal(bad.json().error.code, "invalid_input");
    await signup(app);
    assert.equal((await signup(app, "ASHA@example.com")).res.statusCode, 409);
  });
  it("logs in with the right password and gives the same error for wrong password and unknown email", async () => {
    const { app } = await makeApp();
    await signup(app);
    const login = (email: string, password: string) =>
      app.inject({ method: "POST", url: "/api/auth/login", headers: ORIGIN, payload: { email, password } });
    assert.equal((await login("asha@example.com", "correct horse battery")).statusCode, 200);
    const wrong = await login("asha@example.com", "nope nope nope");
    const unknown = await login("ghost@example.com", "nope nope nope");
    assert.equal(wrong.statusCode, 401);
    assert.deepEqual(wrong.json(), unknown.json());
  });
  it("reads the signed-in student and never exposes the email on public profiles", async () => {
    const { app } = await makeApp();
    const { cookies } = await signup(app);
    const me = await app.inject({ url: "/api/me", cookies });
    assert.equal(me.json().user.email, "asha@example.com");
    const pub = await app.inject({ url: `/api/users/${me.json().user.id}`, cookies });
    assert.equal(pub.statusCode, 200);
    assert.equal("email" in pub.json(), false);
  });
});

describe("subscription and payments", () => {
  async function setup() {
    const stub = razorpayFetchStub("order_TEST1");
    const ctx = await makeApp({ fetchImpl: stub.impl, now: () => new Date("2026-06-01T00:00:00Z") });
    const { cookies } = await signup(ctx.app);
    return { ...ctx, cookies, stub };
  }
  const checkout = (c: Awaited<ReturnType<typeof setup>>, extra: object = {}) =>
    c.app.inject({ method: "POST", url: "/api/subscription/checkout", headers: ORIGIN, cookies: c.cookies, payload: { planId: "YEARLY", provider: "RAZORPAY", ...extra } });

  it("charges the server price even if the client sends another amount", async () => {
    const c = await setup();
    const res = await checkout(c, { amountPaise: 1, amount: 1 });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().amountPaise, 6000);
    assert.equal(c.stub.calls[0]!.amount, 6000);
    assert.equal(c.stub.calls[0]!.currency, "INR");
    const month = await c.app.inject({ method: "POST", url: "/api/subscription/checkout", headers: ORIGIN, cookies: c.cookies, payload: { planId: "MONTHLY", provider: "RAZORPAY" } });
    assert.equal(month.json().amountPaise, 500);
  });
  it("refuses Cashfree until it is supported", async () => {
    const c = await setup();
    const res = await checkout(c, { provider: "CASHFREE" });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, "provider_unavailable");
  });
  it("activates via checkout verify, then ignores the same payment arriving again", async () => {
    const c = await setup();
    await checkout(c);
    const verify = (sig?: string) =>
      c.app.inject({
        method: "POST", url: "/api/subscription/verify", headers: ORIGIN, cookies: c.cookies,
        payload: { razorpay_order_id: "order_TEST1", razorpay_payment_id: "pay_1", razorpay_signature: sig ?? hmacHex(SECRETS.keySecret, "order_TEST1|pay_1") },
      });
    const forged = await verify("0".repeat(64));
    assert.equal(forged.statusCode, 400);
    assert.equal(c.state.subscriptions.size, 0);

    const ok = await verify();
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.json().subscription.hasAccess, true);
    assert.equal(ok.json().subscription.currentPeriodEnd, "2027-06-01T00:00:00.000Z");

    const again = await verify();
    assert.equal(again.json().subscription.currentPeriodEnd, "2027-06-01T00:00:00.000Z");
    assert.equal(c.state.payments.size, 1);
  });
  it("does not let one student verify another student's order", async () => {
    const c = await setup();
    await checkout(c);
    const other = await signup(c.app, "other@example.com");
    const res = await c.app.inject({
      method: "POST", url: "/api/subscription/verify", headers: ORIGIN, cookies: other.cookies,
      payload: { razorpay_order_id: "order_TEST1", razorpay_payment_id: "pay_9", razorpay_signature: hmacHex(SECRETS.keySecret, "order_TEST1|pay_9") },
    });
    assert.equal(res.statusCode, 404);
    assert.equal(c.state.payments.size, 0);
  });

  const hook = (c: Awaited<ReturnType<typeof setup>>, w: ReturnType<typeof razorpayWebhook>) =>
    c.app.inject({ method: "POST", url: "/api/webhooks/razorpay", headers: w.headers, payload: w.body });

  it("activates from a webhook with no browser involved, and survives retries and a duplicate payment event", async () => {
    const c = await setup();
    await checkout(c);
    const first = razorpayWebhook({ eventId: "evt_1", orderId: "order_TEST1", paymentId: "pay_1", amount: 6000 });
    assert.equal((await hook(c, first)).statusCode, 200);
    assert.equal(c.state.subscriptions.size, 1);
    const retry = await hook(c, first);
    assert.equal(retry.json().duplicate, true);
    // Razorpay also sends order.paid for the same payment under a new event id.
    const sameMoney = razorpayWebhook({ eventId: "evt_2", event: "order.paid", orderId: "order_TEST1", paymentId: "pay_1", amount: 6000 });
    assert.equal((await hook(c, sameMoney)).statusCode, 200);
    assert.equal(c.state.payments.size, 1);
    const sub = [...c.state.subscriptions.values()][0]!;
    assert.equal(sub.currentPeriodEnd.toISOString(), "2027-06-01T00:00:00.000Z");
  });
  it("extends from the current end when a second payment arrives early", async () => {
    const c = await setup();
    await checkout(c);
    await hook(c, razorpayWebhook({ eventId: "e1", orderId: "order_TEST1", paymentId: "pay_1", amount: 6000 }));
    // second order for the same student
    const stub2 = [...c.state.checkouts.values()][0]!;
    c.state.checkouts.set("second", { ...stub2, id: "second", providerOrderId: "order_TEST2", status: "CREATED", plan: "MONTHLY", amountPaise: 500 });
    await hook(c, razorpayWebhook({ eventId: "e2", orderId: "order_TEST2", paymentId: "pay_2", amount: 500 }));
    const sub = [...c.state.subscriptions.values()][0]!;
    assert.equal(sub.currentPeriodEnd.toISOString(), "2027-07-01T00:00:00.000Z");
  });
  it("refuses to grant access when the paid amount is wrong", async () => {
    const c = await setup();
    await checkout(c);
    const res = await hook(c, razorpayWebhook({ eventId: "evt_cheat", orderId: "order_TEST1", paymentId: "pay_cheat", amount: 100 }));
    assert.equal(res.statusCode, 200);
    assert.equal(c.state.subscriptions.size, 0);
    assert.equal(c.state.payments.size, 0);
    assert.match([...c.state.webhooks.values()][0]!.error, /amount mismatch/);
  });
  it("ignores uncaptured payments and unknown orders without granting anything", async () => {
    const c = await setup();
    await checkout(c);
    await hook(c, razorpayWebhook({ eventId: "a", orderId: "order_TEST1", paymentId: "pay_a", amount: 6000, status: "authorized" }));
    await hook(c, razorpayWebhook({ eventId: "b", orderId: "order_OTHER", paymentId: "pay_b", amount: 6000 }));
    assert.equal(c.state.subscriptions.size, 0);
  });
  it("rejects bad signatures and malformed bodies", async () => {
    const c = await setup();
    const good = razorpayWebhook({ eventId: "x", orderId: "order_TEST1", paymentId: "pay_x", amount: 6000 });
    const badSig = await c.app.inject({ method: "POST", url: "/api/webhooks/razorpay", headers: { ...good.headers, "x-razorpay-signature": "0".repeat(64) }, payload: good.body });
    assert.equal(badSig.statusCode, 400);
    const noId = await c.app.inject({ method: "POST", url: "/api/webhooks/razorpay", headers: { "content-type": "application/json", "x-razorpay-signature": good.headers["x-razorpay-signature"] }, payload: good.body });
    assert.equal(noId.statusCode, 400);
    assert.equal(c.state.webhooks.size, 0);
  });
});
