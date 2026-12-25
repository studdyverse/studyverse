import { PrismaClient, Prisma } from "@prisma/client";

const globalForPrisma = globalThis as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export { PrismaClient, Prisma };
export type {
  Account,
  Material,
  CheckoutSession,
  ModerationAction,
  OneTimeToken,
  Payment,
  PushToken,
  RoomVisit,
  Session,
  StudyDay,
  StudyGoal,
  StudyRoom,
  StudySession,
  Subscription,
  User,
  UserHide,
  UserReport,
  UserStats,
  WebhookEvent,
} from "@prisma/client";

export {
  AuthProvider,
  CheckoutStatus,
  MaterialKind,
  MaterialStatus,
  ModerationKind,
  PaymentProvider,
  PaymentStatus,
  PomodoroMode,
  PushPlatform,
  ReportReason,
  ReportStatus,
  RoomCategory,
  RoomRouting,
  SessionEndReason,
  SubscriptionPlan,
  SubscriptionStatus,
  TimerPhase,
  TokenPurpose,
  UserRole,
} from "@prisma/client";
