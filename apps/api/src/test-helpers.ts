import { createHmac, randomUUID } from "node:crypto";
import type { PrismaClient } from "@studyverse/db";
import { buildApp } from "./app";
import { loadEnv } from "./env";

export const SECRETS = {
  keyId: "rzp_test_key",
  keySecret: "key_secret_for_tests",
  webhook: "webhook_secret_for_tests",
};

export const testEnv = (extra: Record<string, string> = {}) =>
  loadEnv({
    NODE_ENV: "test",
    WEB_ORIGIN: "http://localhost:3000",
    COOKIE_SECRET: "c".repeat(40),
    RAZORPAY_KEY_ID: SECRETS.keyId,
    RAZORPAY_KEY_SECRET: SECRETS.keySecret,
    RAZORPAY_WEBHOOK_SECRET: SECRETS.webhook,
    ...extra,
  } as NodeJS.ProcessEnv);

const unique = () => Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
type Row = Record<string, any>;

/** Just enough of Prisma, in memory, to drive the real routes. Unique constraints throw P2002 like Postgres. */
export function fakePrisma() {
  const users = new Map<string, Row>();
  const accounts = new Map<string, Row>();
  const sessions = new Map<string, Row>();
  const checkouts = new Map<string, Row>();
  const payments = new Map<string, Row>();
  const subscriptions = new Map<string, Row>();
  const webhooks = new Map<string, Row>();
  const materials = new Map<string, Row>();

  const withRel = (u: Row) => ({ ...u, stats: u.stats ?? null, subscription: subscriptions.get(u.id) ?? null });

  const db: Row = {
    user: {
      create: async ({ data }: Row) => {
        if ([...users.values()].some((u) => u.email === data.email)) throw unique();
        const id = randomUUID();
        const user = { id, institution: null, focusTag: null, bannedUntil: null, deletedAt: null, role: "STUDENT", ...data, stats: { totalVerifiedSeconds: 0, currentStreak: 0, longestStreak: 0 } };
        delete user.accounts;
        users.set(id, user);
        if (data.accounts?.create) {
          const a = data.accounts.create;
          accounts.set(`${a.provider}:${a.providerAccountId}`, { ...a, userId: id });
        }
        return withRel(user);
      },
      findUniqueOrThrow: async ({ where }: Row) => withRel(users.get(where.id)!),
      findFirst: async ({ where }: Row) => {
        const u = users.get(where.id);
        return u && u.deletedAt === where.deletedAt ? withRel(u) : null;
      },
    },
    account: {
      findUnique: async ({ where }: Row) => {
        const k = where.provider_providerAccountId;
        const a = accounts.get(`${k.provider}:${k.providerAccountId}`);
        return a ? { ...a, user: withRel(users.get(a.userId)!) } : null;
      },
    },
    session: {
      create: async ({ data }: Row) => {
        const row = { id: randomUUID(), ...data };
        sessions.set(data.tokenHash, row);
        return row;
      },
      deleteMany: async () => ({ count: 0 }),
      findUnique: async ({ where }: Row) => {
        const s = sessions.get(where.tokenHash);
        return s ? { ...s, user: withRel(users.get(s.userId)!) } : null;
      },
    },
    checkoutSession: {
      create: async ({ data }: Row) => {
        const row = { id: randomUUID(), status: "CREATED", providerOrderId: null, currency: "INR", ...data };
        checkouts.set(row.id, row);
        return row;
      },
      update: async ({ where, data }: Row) => Object.assign(checkouts.get(where.id)!, data),
      findUnique: async ({ where }: Row) => [...checkouts.values()].find((c) => c.providerOrderId === where.providerOrderId) ?? null,
    },
    payment: {
      findUnique: async ({ where }: Row) => payments.get(where.providerPaymentId) ?? null,
      create: async ({ data }: Row) => {
        if (payments.has(data.providerPaymentId)) throw unique();
        payments.set(data.providerPaymentId, data);
        return data;
      },
    },
    subscription: {
      findUnique: async ({ where }: Row) => subscriptions.get(where.userId) ?? null,
      upsert: async ({ where, create, update }: Row) => {
        const existing = subscriptions.get(where.userId);
        const row = existing ? Object.assign(existing, update) : { id: randomUUID(), ...create };
        subscriptions.set(where.userId, row);
        return row;
      },
    },
    webhookEvent: {
      create: async ({ data }: Row) => {
        const k = `${data.provider}:${data.eventId}`;
        if (webhooks.has(k)) throw unique();
        const row = { id: randomUUID(), processedAt: null, error: null, ...data };
        webhooks.set(k, row);
        return row;
      },
      findUniqueOrThrow: async ({ where }: Row) => webhooks.get(`${where.provider_eventId.provider}:${where.provider_eventId.eventId}`)!,
      update: async ({ where, data }: Row) => Object.assign([...webhooks.values()].find((w) => w.id === where.id)!, data),
    },
    material: {
      create: async ({ data }: Row) => {
        const row = { status: "UPLOADING", published: false, description: null, createdAt: new Date(), ...data };
        materials.set(row.id, row);
        return row;
      },
      findUnique: async ({ where }: Row) => materials.get(where.id) ?? null,
      findMany: async ({ where = {}, distinct, select, take }: Row = {}) => {
        let rows = [...materials.values()].filter((m) => {
          if (where.published !== undefined && m.published !== where.published) return false;
          if (where.status !== undefined && m.status !== where.status) return false;
          if (where.kind !== undefined && m.kind !== where.kind) return false;
          if (where.subject?.equals && m.subject.toLowerCase() !== where.subject.equals.toLowerCase()) return false;
          if (where.title?.contains && !m.title.toLowerCase().includes(where.title.contains.toLowerCase())) return false;
          return true;
        });
        rows.sort((a, b) => b.createdAt - a.createdAt);
        if (distinct && select) {
          const seen = [...new Set(rows.map((r) => r.subject))].sort();
          return seen.map((subject) => ({ subject }));
        }
        return take ? rows.slice(0, take) : rows;
      },
      update: async ({ where, data }: Row) => Object.assign(materials.get(where.id)!, data),
      delete: async ({ where }: Row) => { materials.delete(where.id); return {}; },
    },
    $transaction: async (fn: (tx: Row) => unknown) => fn(db),
    $queryRaw: async () => [{ "?column?": 1 }],
  };
  return { prisma: db as unknown as PrismaClient, state: { users, sessions, checkouts, payments, subscriptions, webhooks, materials } };
}

export async function makeApp(opts: { fetchImpl?: typeof fetch; now?: () => Date; storageDir?: string } = {}) {
  const fake = fakePrisma();
  const app = await buildApp({
    prisma: fake.prisma,
    env: testEnv(opts.storageDir ? { STORAGE_DIR: opts.storageDir } : {}),
    ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
    ...(opts.now ? { now: opts.now } : {}),
  });
  return { app, ...fake };
}

export const ORIGIN = { origin: "http://localhost:3000" };

export async function signup(app: Awaited<ReturnType<typeof makeApp>>["app"], email = "asha@example.com") {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/signup",
    headers: ORIGIN,
    payload: { email, password: "correct horse battery", displayName: "Asha" },
  });
  const cookie = res.cookies.find((c) => c.name === "sv_session");
  const cookies: Record<string, string> = cookie ? { sv_session: cookie.value } : {};
  return { res, cookies };
}

export const hmacHex = (secret: string, data: string | Buffer) => createHmac("sha256", secret).update(data).digest("hex");

export function razorpayWebhook(opts: { eventId: string; event?: string; orderId: string; paymentId: string; amount: number; status?: string }) {
  const body = JSON.stringify({
    event: opts.event ?? "payment.captured",
    payload: { payment: { entity: { id: opts.paymentId, order_id: opts.orderId, amount: opts.amount, currency: "INR", status: opts.status ?? "captured" } } },
  });
  return {
    body,
    headers: {
      "content-type": "application/json",
      "x-razorpay-event-id": opts.eventId,
      "x-razorpay-signature": hmacHex(SECRETS.webhook, body),
    },
  };
}

/** A fetch stub that answers Razorpay's order API. */
export function razorpayFetchStub(orderId = "order_TEST1") {
  const calls: Row[] = [];
  const impl = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calls.push(body);
    return new Response(JSON.stringify({ id: orderId, amount: body.amount, currency: body.currency }), { status: 200 });
  }) as unknown as typeof fetch;
  return { impl, calls };
}
