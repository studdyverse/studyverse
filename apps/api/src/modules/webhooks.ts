import type { FastifyPluginAsync } from "fastify";
import type { Prisma } from "@studyverse/db";
import type { Ctx } from "../app";
import { badRequest, AppError } from "../lib/errors";
import { verifyWebhookSignature, webhookEventSchema } from "../lib/razorpay";
import { isUniqueViolation } from "./me";
import { activatePayment } from "./subscription-service";

const PAID_EVENTS = new Set(["payment.captured", "order.paid"]);

export const webhookRoutes = (ctx: Ctx): FastifyPluginAsync => async (app) => {
  const { prisma, env, now } = ctx;

  // Signature checks need the exact bytes, so this scope keeps the body unparsed.
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body));

  app.post("/api/webhooks/razorpay", { config: { rateLimit: false } }, async (request, reply) => {
    if (!env.RAZORPAY_WEBHOOK_SECRET) {
      throw new AppError(503, "payments_unavailable", "Webhook secret is not configured.");
    }
    const raw = request.body;
    const signature = request.headers["x-razorpay-signature"];
    const eventId = request.headers["x-razorpay-event-id"];
    if (!Buffer.isBuffer(raw) || typeof signature !== "string" || typeof eventId !== "string" || !eventId) {
      throw badRequest("invalid_webhook", "Invalid webhook.");
    }
    if (!verifyWebhookSignature(raw, signature, env.RAZORPAY_WEBHOOK_SECRET)) {
      throw badRequest("invalid_signature", "Invalid webhook.");
    }

    let json: unknown;
    try {
      json = JSON.parse(raw.toString("utf8"));
    } catch {
      throw badRequest("invalid_webhook", "Invalid webhook.");
    }
    const parsed = webhookEventSchema.safeParse(json);
    if (!parsed.success) throw badRequest("invalid_webhook", "Invalid webhook.");
    const event = parsed.data;

    // Record first. A repeated eventId means Razorpay is retrying.
    let recordId: string;
    try {
      const row = await prisma.webhookEvent.create({
        data: { provider: "RAZORPAY", eventId, eventType: event.event, payload: json as Prisma.InputJsonValue },
      });
      recordId = row.id;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await prisma.webhookEvent.findUniqueOrThrow({
        where: { provider_eventId: { provider: "RAZORPAY", eventId } },
      });
      if (existing.processedAt) return reply.status(200).send({ ok: true, duplicate: true });
      recordId = existing.id;
    }

    let problem: string | null = null;
    const payment = event.payload?.payment?.entity;
    if (PAID_EVENTS.has(event.event) && payment && payment.status === "captured" && payment.order_id) {
      const result = await activatePayment(
        prisma,
        {
          providerOrderId: payment.order_id,
          providerPaymentId: payment.id,
          amountPaise: payment.amount,
          currency: payment.currency,
        },
        now(),
      );
      if (result.kind === "unknown_order") problem = "unknown order";
      if (result.kind === "amount_mismatch") {
        problem = `amount mismatch: expected ${result.expected}, received ${result.received}`;
        request.log.error({ eventId, problem }, "razorpay amount mismatch");
      }
    }

    await prisma.webhookEvent.update({ where: { id: recordId }, data: { processedAt: now(), error: problem } });
    return reply.status(200).send({ ok: true });
  });
};
