import type { Prisma, PrismaClient } from "@studyverse/db";
import { nextPeriod, type PlanId } from "@studyverse/shared";
import { isUniqueViolation } from "./me";

export type ActivationResult =
  | { kind: "activated"; userId: string; periodEnd: Date }
  | { kind: "already_processed" }
  | { kind: "unknown_order" }
  | { kind: "amount_mismatch"; expected: number; received: number };

export interface PaymentFacts {
  providerOrderId: string;
  providerPaymentId: string;
  amountPaise: number;
  currency: string;
}

/**
 * Turns one captured payment into subscription time. Safe to call many times for the same
 * payment (webhook retries, checkout verify racing the webhook): the unique providerPaymentId
 * lets exactly one caller win, and the loser's whole transaction rolls back.
 * The paid amount must equal what we asked the gateway to charge.
 */
export async function activatePayment(
  prisma: PrismaClient,
  facts: PaymentFacts,
  now: Date,
): Promise<ActivationResult> {
  try {
    return await prisma.$transaction(async (tx: Prisma.TransactionClient): Promise<ActivationResult> => {
      const checkout = await tx.checkoutSession.findUnique({ where: { providerOrderId: facts.providerOrderId } });
      if (!checkout) return { kind: "unknown_order" };
      if (checkout.amountPaise !== facts.amountPaise || checkout.currency !== facts.currency) {
        return { kind: "amount_mismatch", expected: checkout.amountPaise, received: facts.amountPaise };
      }
      const already = await tx.payment.findUnique({ where: { providerPaymentId: facts.providerPaymentId } });
      if (already) return { kind: "already_processed" };

      const current = await tx.subscription.findUnique({ where: { userId: checkout.userId } });
      const period = nextPeriod(checkout.plan as PlanId, current, now);

      const subscription = await tx.subscription.upsert({
        where: { userId: checkout.userId },
        create: {
          userId: checkout.userId,
          plan: checkout.plan,
          status: "ACTIVE",
          provider: checkout.provider,
          amountPaise: checkout.amountPaise,
          currency: checkout.currency,
          currentPeriodStart: period.start,
          currentPeriodEnd: period.end,
        },
        update: {
          plan: checkout.plan,
          status: "ACTIVE",
          provider: checkout.provider,
          amountPaise: checkout.amountPaise,
          currency: checkout.currency,
          currentPeriodStart: period.start,
          currentPeriodEnd: period.end,
          cancelAtPeriodEnd: false,
        },
      });
      await tx.payment.create({
        data: {
          userId: checkout.userId,
          subscriptionId: subscription.id,
          provider: checkout.provider,
          providerPaymentId: facts.providerPaymentId,
          amountPaise: facts.amountPaise,
          currency: facts.currency,
          status: "CAPTURED",
        },
      });
      await tx.checkoutSession.update({ where: { id: checkout.id }, data: { status: "PAID" } });
      return { kind: "activated", userId: checkout.userId, periodEnd: period.end };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { kind: "already_processed" };
    throw error;
  }
}
