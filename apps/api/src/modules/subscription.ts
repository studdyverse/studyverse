import type { FastifyPluginAsync } from "fastify";
import {
  CURRENCY,
  checkoutInputSchema,
  planAmountPaise,
  razorpayPaymentResultSchema,
  type CheckoutResponse,
} from "@studyverse/shared";
import type { Ctx } from "../app";
import { AppError, badRequest, notFound } from "../lib/errors";
import { createRazorpayOrder, verifyPaymentSignature } from "../lib/razorpay";
import { buildMe } from "./me";
import { activatePayment } from "./subscription-service";

const CHECKOUT_LIMIT = { rateLimit: { max: 10, timeWindow: "1 minute" } };
const CHECKOUT_TTL_MS = 30 * 60 * 1000;

export const subscriptionRoutes = (ctx: Ctx): FastifyPluginAsync => async (app) => {
  const { prisma, env, now, auth } = ctx;

  app.post("/api/subscription/checkout", { config: CHECKOUT_LIMIT }, async (request): Promise<CheckoutResponse> => {
    const { user } = await auth.requireUser(request);
    const input = checkoutInputSchema.parse(request.body);
    if (input.provider !== "RAZORPAY") {
      throw badRequest("provider_unavailable", "This payment method is not available yet. Choose Razorpay.");
    }
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      throw new AppError(503, "payments_unavailable", "Payments are not set up yet. Try again soon.");
    }

    // The price always comes from the server's plan table, never from the request.
    const amountPaise = planAmountPaise(input.planId);
    const checkout = await prisma.checkoutSession.create({
      data: {
        userId: user.id,
        plan: input.planId,
        provider: "RAZORPAY",
        amountPaise,
        currency: CURRENCY,
        expiresAt: new Date(now().getTime() + CHECKOUT_TTL_MS),
      },
    });

    let order;
    try {
      order = await createRazorpayOrder(
        { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET },
        {
          amountPaise,
          currency: CURRENCY,
          receipt: checkout.id,
          notes: { checkoutId: checkout.id, userId: user.id, plan: input.planId },
        },
        ctx.fetchImpl,
      );
    } catch (error) {
      request.log.error({ err: error }, "razorpay order creation failed");
      await prisma.checkoutSession.update({ where: { id: checkout.id }, data: { status: "FAILED" } });
      throw new AppError(502, "payment_provider_error", "We could not start the payment. Try again in a moment.");
    }

    await prisma.checkoutSession.update({ where: { id: checkout.id }, data: { providerOrderId: order.id } });
    return {
      keyId: env.RAZORPAY_KEY_ID,
      orderId: order.id,
      amountPaise,
      currency: CURRENCY,
      prefill: { name: user.displayName, email: user.email },
    };
  });

  /**
   * Called by the browser right after Razorpay Checkout succeeds so access appears instantly.
   * The webhook is the safety net if the browser closes first; both paths share activatePayment.
   */
  app.post("/api/subscription/verify", { config: CHECKOUT_LIMIT }, async (request) => {
    const { user } = await auth.requireUser(request);
    const input = razorpayPaymentResultSchema.parse(request.body);
    if (!env.RAZORPAY_KEY_SECRET) {
      throw new AppError(503, "payments_unavailable", "Payments are not set up yet. Try again soon.");
    }
    const valid = verifyPaymentSignature(
      input.razorpay_order_id,
      input.razorpay_payment_id,
      input.razorpay_signature,
      env.RAZORPAY_KEY_SECRET,
    );
    if (!valid) throw badRequest("invalid_signature", "We could not confirm this payment.");

    const checkout = await prisma.checkoutSession.findUnique({
      where: { providerOrderId: input.razorpay_order_id },
    });
    if (!checkout || checkout.userId !== user.id) throw notFound("Payment not found.");

    await activatePayment(
      prisma,
      {
        providerOrderId: checkout.providerOrderId ?? input.razorpay_order_id,
        providerPaymentId: input.razorpay_payment_id,
        amountPaise: checkout.amountPaise,
        currency: checkout.currency,
      },
      now(),
    );

    const fresh = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { stats: true, subscription: true },
    });
    return buildMe(fresh, fresh.stats, fresh.subscription, now());
  });
};
