import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Webhook signature: HMAC-SHA256 of the raw body with the webhook secret, hex. */
export function verifyWebhookSignature(rawBody: Buffer, signature: string, webhookSecret: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  return safeEqualHex(expected, signature.toLowerCase());
}

/** Checkout success signature: HMAC-SHA256 of "order_id|payment_id" with the API key secret, hex. */
export function verifyPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string,
): boolean {
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqualHex(expected, signature.toLowerCase());
}

const orderResponseSchema = z.object({ id: z.string(), amount: z.number().int(), currency: z.string() });

export interface RazorpayCredentials {
  keyId: string;
  keySecret: string;
}

export async function createRazorpayOrder(
  creds: RazorpayCredentials,
  input: { amountPaise: number; currency: string; receipt: string; notes: Record<string, string> },
  fetchImpl: typeof fetch = fetch,
): Promise<z.infer<typeof orderResponseSchema>> {
  const res = await fetchImpl("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString("base64")}`,
    },
    body: JSON.stringify({
      amount: input.amountPaise,
      currency: input.currency,
      receipt: input.receipt,
      notes: input.notes,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Razorpay order creation failed with status ${res.status}`);
  return orderResponseSchema.parse(await res.json());
}

/** The only webhook shape we act on. Both payment.captured and order.paid carry payment.entity. */
export const webhookEventSchema = z.object({
  event: z.string(),
  payload: z
    .object({
      payment: z
        .object({
          entity: z.object({
            id: z.string(),
            order_id: z.string().nullable().optional(),
            amount: z.number().int(),
            currency: z.string(),
            status: z.string(),
          }),
        })
        .optional(),
    })
    .optional(),
});
