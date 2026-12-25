import type { FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient, Subscription, User, UserStats } from "@studyverse/db";
import { forbidden, unauthorized } from "../lib/errors";
import { hashToken, newToken } from "../lib/tokens";

export const SESSION_COOKIE = "sv_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type UserWithRelations = User & { stats: UserStats | null; subscription: Subscription | null };

export interface AuthContext {
  user: UserWithRelations;
  sessionId: string;
}

export function makeAuth(prisma: PrismaClient, now: () => Date) {
  /** Resolves the signed-in student or throws 401/403. */
  async function requireUser(request: FastifyRequest): Promise<AuthContext> {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) throw unauthorized();
    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { include: { stats: true, subscription: true } } },
    });
    const at = now();
    if (!session || session.expiresAt <= at || session.user.deletedAt) throw unauthorized();
    if (session.user.bannedUntil && session.user.bannedUntil > at) {
      throw forbidden("banned", "This account is suspended.");
    }
    return { user: session.user, sessionId: session.id };
  }

  async function startSession(
    reply: FastifyReply,
    userId: string,
    userAgent: string | undefined,
    secure: boolean,
  ): Promise<void> {
    const token = newToken();
    const at = now();
    await prisma.session.deleteMany({ where: { userId, expiresAt: { lt: at } } });
    await prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        expiresAt: new Date(at.getTime() + SESSION_TTL_MS),
        userAgent: userAgent?.slice(0, 512) ?? null,
      },
    });
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: SESSION_TTL_MS / 1000,
    });
  }

  return { requireUser, startSession };
}
