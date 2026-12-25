import type { PlanId } from "./money";

export type SubscriptionStatusId = "INCOMPLETE" | "ACTIVE" | "PAST_DUE" | "CANCELLED" | "EXPIRED";

export interface SubscriptionSnapshot {
  status: SubscriptionStatusId;
  currentPeriodEnd: Date | null;
}

/** A subscriber has full access while a paid period has not ended. */
export function hasAccess(sub: SubscriptionSnapshot | null | undefined, now: Date): boolean {
  if (!sub || !sub.currentPeriodEnd) return false;
  if (sub.status !== "ACTIVE" && sub.status !== "CANCELLED") return false;
  return sub.currentPeriodEnd.getTime() > now.getTime();
}

/** Adds whole calendar months in UTC, clamping the day (31 Jan + 1 month = last day of Feb). */
export function addMonthsUtc(from: Date, months: number): Date {
  const result = new Date(from.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export const PLAN_MONTHS: Record<PlanId, number> = { MONTHLY: 1, YEARLY: 12 };

/**
 * A new payment extends from the end of the current paid period when there is one,
 * so paying early never wastes days. Otherwise it starts now.
 */
export function nextPeriod(
  plan: PlanId,
  current: SubscriptionSnapshot | null | undefined,
  now: Date,
): { start: Date; end: Date } {
  const start = hasAccess(current, now) && current?.currentPeriodEnd ? current.currentPeriodEnd : now;
  return { start, end: addMonthsUtc(start, PLAN_MONTHS[plan]) };
}
