import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assignRouting,
  checkoutInputSchema,
  createRoomInputSchema,
  planAmountPaise,
  reconnectDelayMs,
  RECONNECT_MAX_MS,
  videoCaptureConstraints,
  VIDEO_POLICY,
} from "./index";

describe("pricing", () => {
  it("charges ₹5 per month and ₹60 per year in paise", () => {
    assert.equal(planAmountPaise("MONTHLY"), 500);
    assert.equal(planAmountPaise("YEARLY"), 6000);
  });
});

describe("room routing", () => {
  it("uses P2P for 2–4 seats and SFU above", () => {
    assert.equal(assignRouting(2), "P2P");
    assert.equal(assignRouting(4), "P2P");
    assert.equal(assignRouting(5), "SFU");
    assert.equal(assignRouting(40), "SFU");
  });
  it("rejects sizes outside 2–40", () => {
    assert.throws(() => assignRouting(1));
    assert.throws(() => assignRouting(41));
    assert.throws(() => assignRouting(3.5));
  });
});

describe("schemas", () => {
  it("applies room defaults", () => {
    const room = createRoomInputSchema.parse({
      name: "  Night shift  ",
      category: "NIGHT_OWLS",
      maxParticipants: 8,
    });
    assert.equal(room.name, "Night shift");
    assert.equal(room.focusMinutes, 50);
    assert.equal(room.cameraOptional, true);
  });
  it("rejects unknown categories and oversized rooms", () => {
    assert.equal(
      createRoomInputSchema.safeParse({ name: "x1", category: "NOPE", maxParticipants: 4 }).success,
      false,
    );
    assert.equal(
      createRoomInputSchema.safeParse({ name: "Big", category: "UPSC", maxParticipants: 99 }).success,
      false,
    );
  });
  it("validates checkout input", () => {
    assert.equal(checkoutInputSchema.safeParse({ planId: "YEARLY", provider: "RAZORPAY" }).success, true);
    assert.equal(checkoutInputSchema.safeParse({ planId: "WEEKLY", provider: "RAZORPAY" }).success, false);
  });
});

describe("reconnect backoff", () => {
  it("doubles then caps", () => {
    assert.equal(reconnectDelayMs(0), 500);
    assert.equal(reconnectDelayMs(1), 1000);
    assert.equal(reconnectDelayMs(2), 2000);
    assert.equal(reconnectDelayMs(30), RECONNECT_MAX_MS);
  });
  it("rejects bad input", () => {
    assert.throws(() => reconnectDelayMs(-1));
    assert.throws(() => reconnectDelayMs(1.5));
    assert.throws(() => reconnectDelayMs(1, 1));
  });
});

describe("video policy", () => {
  it("caps capture at 360p / 15fps with the mic off on join", () => {
    const c = videoCaptureConstraints();
    assert.equal(c.height.max, 360);
    assert.equal(c.frameRate.max, 15);
    assert.equal(VIDEO_POLICY.microphoneEnabledOnJoin, false);
  });
});
