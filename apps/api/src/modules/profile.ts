import type { FastifyPluginAsync } from "fastify";
import { profileUpdateInputSchema } from "@studyverse/shared";
import { z } from "zod";
import type { Ctx } from "../app";
import { notFound } from "../lib/errors";
import { SESSION_COOKIE } from "./auth-context";
import { buildMe } from "./me";

export const profileRoutes = (ctx: Ctx): FastifyPluginAsync => async (app) => {
  const { prisma, now, auth } = ctx;

  app.get("/api/me", async (request) => {
    const { user } = await auth.requireUser(request);
    return buildMe(user, user.stats, user.subscription, now());
  });

  app.patch("/api/me/profile", async (request) => {
    const { user } = await auth.requireUser(request);
    const input = profileUpdateInputSchema.parse(request.body);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
        ...(input.institution !== undefined ? { institution: input.institution || null } : {}),
        ...(input.focusTag !== undefined ? { focusTag: input.focusTag || null } : {}),
      },
      include: { stats: true, subscription: true },
    });
    return buildMe(updated, updated.stats, updated.subscription, now());
  });

  /** What other students see: name, school, focus, hours and streak. Never the email. */
  app.get("/api/users/:id", async (request) => {
    await auth.requireUser(request);
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    const found = await prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: { stats: true },
    });
    if (!found) throw notFound("Student not found.");
    return {
      id: found.id,
      displayName: found.displayName,
      institution: found.institution,
      focusTag: found.focusTag,
      totalHours: Math.round(((found.stats?.totalVerifiedSeconds ?? 0) / 3600) * 10) / 10,
      currentStreak: found.stats?.currentStreak ?? 0,
    };
  });

  /** In-app account deletion (required by the app stores). Payment records stay for accounting. */
  app.delete("/api/me", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (request, reply) => {
    const { user } = await auth.requireUser(request);
    await prisma.$transaction([
      prisma.session.deleteMany({ where: { userId: user.id } }),
      prisma.account.deleteMany({ where: { userId: user.id } }),
      prisma.pushToken.deleteMany({ where: { userId: user.id } }),
      prisma.user.update({
        where: { id: user.id },
        data: {
          deletedAt: now(),
          email: `deleted+${user.id}@invalid.studyverse`,
          displayName: "Deleted student",
          institution: null,
          focusTag: null,
          avatarUrl: null,
        },
      }),
    ]);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.status(204).send();
  });
};
