import * as Sentry from "@sentry/node";
import { prisma } from "@studyverse/db";
import { buildApp } from "./app";
import { loadEnv } from "./env";

const env = loadEnv();
if (env.SENTRY_DSN) Sentry.init({ dsn: env.SENTRY_DSN, tracesSampleRate: 0.1 });

const app = await buildApp({
  prisma,
  env,
  onServerError: (error) => {
    Sentry.captureException(error);
  },
});

const shutdown = async (signal: string) => {
  app.log.info({ signal }, "shutting down");
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

await app.listen({ host: "0.0.0.0", port: env.PORT });
