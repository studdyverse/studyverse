import type { FastifyPluginAsync } from "fastify";
import { loginInputSchema, signupInputSchema } from "@studyverse/shared";
import type { Ctx } from "../app";
import { buildGoogleAuthUrl, exchangeGoogleCode } from "../lib/google";
import { conflict, forbidden, unauthorized, AppError } from "../lib/errors";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "../lib/password";
import { hashToken, newToken } from "../lib/tokens";
import { SESSION_COOKIE } from "./auth-context";
import { buildMe, isUniqueViolation } from "./me";

const AUTH_LIMIT = { rateLimit: { max: 10, timeWindow: "1 minute" } };
const OAUTH_COOKIE = "sv_oauth";

export const authRoutes = (ctx: Ctx): FastifyPluginAsync => async (app) => {
  const { prisma, env, now, auth, webOrigin } = ctx;
  const secure = env.NODE_ENV === "production";

  app.post("/api/auth/signup", { config: AUTH_LIMIT }, async (request, reply) => {
    const input = signupInputSchema.parse(request.body);
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await prisma.user.create({
        data: {
          email: input.email,
          displayName: input.displayName,
          accounts: { create: { provider: "CREDENTIALS", providerAccountId: input.email, passwordHash } },
          stats: { create: {} },
        },
        include: { stats: true, subscription: true },
      });
      await auth.startSession(reply, user.id, request.headers["user-agent"], secure);
      return reply.status(201).send(buildMe(user, user.stats, user.subscription, now()));
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict("email_taken", "An account with this email already exists. Sign in instead.");
      }
      throw error;
    }
  });

  app.post("/api/auth/login", { config: AUTH_LIMIT }, async (request, reply) => {
    const input = loginInputSchema.parse(request.body);
    const account = await prisma.account.findUnique({
      where: { provider_providerAccountId: { provider: "CREDENTIALS", providerAccountId: input.email } },
      include: { user: { include: { stats: true, subscription: true } } },
    });
    const valid =
      account?.passwordHash && !account.user.deletedAt
        ? await verifyPassword(input.password, account.passwordHash)
        : (await verifyAgainstDummy(input.password), false);
    if (!account || !valid) throw unauthorized("Email or password is incorrect.");

    const { user } = account;
    if (user.bannedUntil && user.bannedUntil > now()) {
      throw forbidden("banned", "This account is suspended.");
    }
    await auth.startSession(reply, user.id, request.headers["user-agent"], secure);
    return buildMe(user, user.stats, user.subscription, now());
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.status(204).send();
  });

  // ---- Google OAuth (authorization code + PKCE) ----
  const redirectUri = `${webOrigin}/api/auth/google/callback`;
  const fail = (reason: string) => `${webOrigin}/login?error=${reason}`;

  app.get("/api/auth/google", { config: AUTH_LIMIT }, async (_request, reply) => {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      return reply.redirect(fail("google_unavailable"));
    }
    const state = newToken(16);
    const codeVerifier = newToken(32);
    reply.setCookie(OAUTH_COOKIE, `${state}.${codeVerifier}`, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/api/auth/google",
      maxAge: 600,
      signed: true,
    });
    return reply.redirect(
      buildGoogleAuthUrl({ clientId: env.GOOGLE_CLIENT_ID, redirectUri, state, codeVerifier }),
    );
  });

  app.get("/api/auth/google/callback", { config: AUTH_LIMIT }, async (request, reply) => {
    const { clientId, clientSecret } = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
    const query = request.query as { code?: string; state?: string; error?: string };
    const raw = request.cookies[OAUTH_COOKIE];
    reply.clearCookie(OAUTH_COOKIE, { path: "/api/auth/google" });

    if (!clientId || !clientSecret) return reply.redirect(fail("google_unavailable"));
    const unsigned = raw ? request.unsignCookie(raw) : null;
    const [state, codeVerifier] = unsigned?.valid && unsigned.value ? unsigned.value.split(".") : [];
    if (query.error || !query.code || !state || !codeVerifier || query.state !== state) {
      return reply.redirect(fail("google_failed"));
    }

    let profile;
    try {
      profile = await exchangeGoogleCode(
        { clientId, clientSecret, redirectUri, code: query.code, codeVerifier },
        now(),
        ctx.fetchImpl,
      );
    } catch (error) {
      request.log.warn({ err: error }, "google sign-in failed");
      return reply.redirect(fail("google_failed"));
    }

    const linked = await prisma.account.findUnique({
      where: { provider_providerAccountId: { provider: "GOOGLE", providerAccountId: profile.sub } },
      include: { user: true },
    });
    let user = linked?.user ?? null;
    if (!user) {
      // Google verified this email, so it is safe to attach to an existing account with the same email.
      user = await prisma.user.findUnique({ where: { email: profile.email } });
      if (user) {
        await prisma.account.create({
          data: { userId: user.id, provider: "GOOGLE", providerAccountId: profile.sub },
        });
      } else {
        user = await prisma.user.create({
          data: {
            email: profile.email,
            emailVerified: now(),
            displayName: profile.name,
            avatarUrl: profile.picture,
            accounts: { create: { provider: "GOOGLE", providerAccountId: profile.sub } },
            stats: { create: {} },
          },
        });
      }
    }
    if (user.deletedAt) return reply.redirect(fail("google_failed"));
    if (user.bannedUntil && user.bannedUntil > now()) return reply.redirect(fail("banned"));

    await auth.startSession(reply, user.id, request.headers["user-agent"], secure);
    return reply.redirect(`${webOrigin}/account`);
  });
};
