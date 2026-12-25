import type { Subscription, UserStats, User } from "@studyverse/db";
import { hasAccess, type MeResponse } from "@studyverse/shared";

type UserRow = Pick<User, "id" | "email" | "displayName" | "institution" | "focusTag" | "role">;

export function buildMe(
  user: UserRow,
  stats: UserStats | null,
  subscription: Subscription | null,
  now: Date,
): MeResponse {
  const access = hasAccess(subscription, now);
  let status: MeResponse["subscription"]["status"] = subscription ? subscription.status : "NONE";
  if (subscription && !access && (status === "ACTIVE" || status === "CANCELLED")) status = "EXPIRED";
  return {
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      institution: user.institution,
      focusTag: user.focusTag,
      role: user.role,
    },
    stats: {
      totalVerifiedSeconds: stats?.totalVerifiedSeconds ?? 0,
      currentStreak: stats?.currentStreak ?? 0,
      longestStreak: stats?.longestStreak ?? 0,
    },
    subscription: {
      plan: subscription?.plan ?? null,
      status,
      currentPeriodEnd: subscription?.currentPeriodEnd?.toISOString() ?? null,
      hasAccess: access,
    },
  };
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}
