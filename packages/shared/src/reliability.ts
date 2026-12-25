export const RECONNECT_BASE_MS = 500;
export const RECONNECT_MAX_MS = 10_000;

export const STUDY_RULES = {
  streakMinimumVerifiedSeconds: 25 * 60,
  heartbeatIntervalMs: 60_000,
  heartbeatGraceMs: 90_000,
} as const;

export const MODERATION_RULES = {
  distinctReportsToKick: 3,
  reportWindowMs: 10 * 60 * 1000,
} as const;

export function reconnectDelayMs(attempt: number, randomUnit = 0): number {
  if (!Number.isInteger(attempt) || attempt < 0) {
    throw new Error("Reconnect attempt must be a non-negative integer");
  }
  if (randomUnit < 0 || randomUnit >= 1) {
    throw new Error("randomUnit must be in [0, 1)");
  }
  const exponential = Math.min(
    RECONNECT_MAX_MS,
    RECONNECT_BASE_MS * 2 ** attempt,
  );
  return exponential + Math.floor(randomUnit * RECONNECT_BASE_MS);
}
