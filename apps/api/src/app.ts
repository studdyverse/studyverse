import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import type { PrismaClient } from "@studyverse/db";
import { readyResponseSchema } from "@studyverse/shared";
import { ZodError } from "zod";
import type { Env } from "./env";
import { AppError } from "./lib/errors";
import { makeAuth } from "./modules/auth-context";
import { authRoutes } from "./modules/auth";
import { profileRoutes } from "./modules/profile";
import { LocalStorage, createStorage, type Storage } from "./lib/storage";
import { localStorageRoutes } from "./modules/local-storage-routes";
import { materialRoutes } from "./modules/materials";
import { subscriptionRoutes } from "./modules/subscription";
import { webhookRoutes } from "./modules/webhooks";

export interface Deps {
  prisma: PrismaClient;
  env: Env;
  fetchImpl?: typeof fetch;
  storage?: Storage;
  now?: () => Date;
  onServerError?: (error: unknown) => void;
}

export interface Ctx {
  prisma: PrismaClient;
  env: Env;
  fetchImpl: typeof fetch;
  now: () => Date;
  storage: Storage;
  webOrigin: string;
  auth: ReturnType<typeof makeAuth>;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const { env } = deps;
  const app = Fastify({
    logger:
      env.NODE_ENV === "test"
        ? false
        : { level: "info", redact: ["req.headers.cookie", "req.headers.authorization"] },
    trustProxy: env.NODE_ENV === "production",
    bodyLimit: 64 * 1024,
  });

  const webOrigin = new URL(env.WEB_ORIGIN).origin;
  const now = deps.now ?? (() => new Date());
  const ctx: Ctx = {
    prisma: deps.prisma,
    env,
    fetchImpl: deps.fetchImpl ?? fetch,
    now,
    storage: deps.storage ?? createStorage(env),
    webOrigin,
    auth: makeAuth(deps.prisma, now),
  };

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cookie, { secret: env.COOKIE_SECRET });
  await app.register(rateLimit, { global: true, max: 300, timeWindow: "1 minute" });

  // CSRF defence in depth on top of SameSite=Lax: a browser sends Origin on cross-site writes.
  app.addHook("onRequest", async (request) => {
    if (SAFE_METHODS.has(request.method)) return;
    if (request.url.startsWith("/api/webhooks/")) return;
    const origin = request.headers.origin;
    if (origin !== undefined && origin !== webOrigin) {
      throw new AppError(403, "bad_origin", "This request came from an unexpected site.");
    }
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.status).send({ error: { code: error.code, message: error.message } });
    }
    if (error instanceof ZodError) {
      const first = error.issues[0];
      return reply.status(400).send({
        error: { code: "invalid_input", message: first ? first.message : "The request was not valid." },
      });
    }
    const status = typeof (error as { statusCode?: unknown }).statusCode === "number"
      ? (error as { statusCode: number }).statusCode
      : 500;
    if (status === 429) {
      return reply.status(429).send({ error: { code: "rate_limited", message: "Too many attempts. Try again in a minute." } });
    }
    if (status >= 400 && status < 500) {
      return reply.status(status).send({ error: { code: "bad_request", message: "The request was not valid." } });
    }
    request.log.error({ err: error }, "unhandled error");
    deps.onServerError?.(error);
    return reply.status(500).send({ error: { code: "internal", message: "Something went wrong on our side. Try again." } });
  });

  app.setNotFoundHandler((_req, reply) =>
    reply.status(404).send({ error: { code: "not_found", message: "Not found." } }),
  );

  app.get("/api/health", { config: { rateLimit: false } }, async () => ({ ok: true as const }));
  app.get("/api/ready", { config: { rateLimit: false } }, async (_req, reply) => {
    try {
      await deps.prisma.$queryRaw`SELECT 1`;
      return readyResponseSchema.parse({ ok: true, database: "up" });
    } catch {
      return reply.status(503).send(readyResponseSchema.parse({ ok: false, database: "down" }));
    }
  });

  await app.register(authRoutes(ctx));
  await app.register(profileRoutes(ctx));
  await app.register(subscriptionRoutes(ctx));
  await app.register(webhookRoutes(ctx));
  await app.register(materialRoutes(ctx));
  if (ctx.storage instanceof LocalStorage) await app.register(localStorageRoutes(ctx, ctx.storage));

  return app;
}
