import * as Sentry from "@sentry/nextjs";

/** Sends an error to Sentry (a no-op when no DSN is configured). */
export function reportError(error: unknown, moduleName: string): void {
  Sentry.captureException(error, { tags: { module: moduleName } });
}
