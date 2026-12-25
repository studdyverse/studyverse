import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hmacHex } from "../test-helpers";
import { loadEnv } from "../env";
import { parseGoogleIdToken } from "./google";
import { hashPassword, verifyPassword } from "./password";
import { verifyPaymentSignature, verifyWebhookSignature } from "./razorpay";
import { hashToken, newToken } from "./tokens";

describe("passwords", () => {
  it("round-trips and rejects wrong, malformed and tampered hashes", async () => {
    const hash = await hashPassword("correct horse battery");
    assert.match(hash, /^scrypt\$32768\$8\$3\$/);
    assert.equal(await verifyPassword("correct horse battery", hash), true);
    assert.equal(await verifyPassword("wrong", hash), false);
    assert.equal(await verifyPassword("x", "not-a-hash"), false);
    assert.equal(await verifyPassword("x", "scrypt$0$8$3$AAAA$AAAA"), false);
  });
  it("salts every hash", async () => {
    assert.notEqual(await hashPassword("same"), await hashPassword("same"));
  });
});

describe("tokens", () => {
  it("hashes to 64 hex chars and never equals the token", () => {
    const t = newToken();
    assert.match(hashToken(t), /^[0-9a-f]{64}$/);
    assert.notEqual(hashToken(t), t);
    assert.notEqual(newToken(), newToken());
  });
});

describe("razorpay signatures", () => {
  const body = Buffer.from('{"event":"payment.captured"}');
  it("accepts a correct webhook signature and rejects tampering", () => {
    const sig = hmacHex("whsec", body);
    assert.equal(verifyWebhookSignature(body, sig, "whsec"), true);
    assert.equal(verifyWebhookSignature(Buffer.from('{"event":"payment.captured" }'), sig, "whsec"), false);
    assert.equal(verifyWebhookSignature(body, sig, "other"), false);
    assert.equal(verifyWebhookSignature(body, "short", "whsec"), false);
  });
  it("checks the checkout signature over order_id|payment_id with the key secret", () => {
    const sig = hmacHex("keysec", "order_1|pay_1");
    assert.equal(verifyPaymentSignature("order_1", "pay_1", sig, "keysec"), true);
    assert.equal(verifyPaymentSignature("order_1", "pay_2", sig, "keysec"), false);
    assert.equal(verifyPaymentSignature("order_1", "pay_1", sig, "whsec"), false);
  });
});

describe("google id token", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const make = (claims: Record<string, unknown>) =>
    `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
  const good = { iss: "https://accounts.google.com", aud: "cid", exp: now.getTime() / 1000 + 600, sub: "123", email: "A@B.com", email_verified: true, name: "Asha" };
  it("accepts a valid token and lowercases the email", () => {
    assert.equal(parseGoogleIdToken(make(good), "cid", now).email, "a@b.com");
  });
  it("rejects wrong audience, issuer, expiry and unverified email", () => {
    assert.throws(() => parseGoogleIdToken(make({ ...good, aud: "other" }), "cid", now));
    assert.throws(() => parseGoogleIdToken(make({ ...good, iss: "https://evil.example" }), "cid", now));
    assert.throws(() => parseGoogleIdToken(make({ ...good, exp: now.getTime() / 1000 - 1 }), "cid", now));
    assert.throws(() => parseGoogleIdToken(make({ ...good, email_verified: false }), "cid", now));
    assert.throws(() => parseGoogleIdToken("garbage", "cid", now));
  });
});

describe("env", () => {
  it("fails fast on a short cookie secret", () => {
    assert.throws(() => loadEnv({ WEB_ORIGIN: "http://x.test", COOKIE_SECRET: "short" } as NodeJS.ProcessEnv), /COOKIE_SECRET/);
  });
});
