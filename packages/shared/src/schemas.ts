import { z } from "zod";
import { PLAN_IDS } from "./money";
import { ROOM_CATEGORY_IDS, SFU_MAX_PARTICIPANTS } from "./rooms";
import { STUDY_STATUS_IDS } from "./statuses";

export const planIdSchema = z.enum(PLAN_IDS);
export const roomCategorySchema = z.enum(ROOM_CATEGORY_IDS);
export const studyStatusSchema = z.enum(STUDY_STATUS_IDS);
export const paymentProviderSchema = z.enum(["RAZORPAY", "CASHFREE"]);

export const createRoomInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category: roomCategorySchema,
  maxParticipants: z.number().int().min(2).max(SFU_MAX_PARTICIPANTS),
  focusMinutes: z.number().int().min(5).max(90).default(50),
  shortBreakMinutes: z.number().int().min(5).max(30).default(10),
  longBreakMinutes: z.number().int().min(10).max(45).default(20),
  cyclesBeforeLongBreak: z.number().int().min(2).max(8).default(4),
  cameraOptional: z.boolean().default(true),
});

export const checkoutInputSchema = z.object({
  planId: planIdSchema,
  provider: paymentProviderSchema,
});

export const healthResponseSchema = z.object({
  ok: z.literal(true),
});

export const readyResponseSchema = z.object({
  ok: z.boolean(),
  database: z.enum(["up", "down"]),
});

export type CreateRoomInput = z.infer<typeof createRoomInputSchema>;
export type CheckoutInput = z.infer<typeof checkoutInputSchema>;

// ---- Phase 2: auth, profile, subscription ----

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const passwordSchema = z.string().min(8, "Use at least 8 characters").max(128);

export const signupInputSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(2).max(40),
});

export const loginInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const profileUpdateInputSchema = z
  .object({
    displayName: z.string().trim().min(2).max(40),
    institution: z.string().trim().max(120).nullable(),
    focusTag: z.string().trim().max(40).nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Send at least one field to update");

export const razorpayPaymentResultSchema = z.object({
  razorpay_order_id: z.string().min(1).max(128),
  razorpay_payment_id: z.string().min(1).max(128),
  razorpay_signature: z.string().regex(/^[0-9a-f]{64}$/i),
});

export const meResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    email: z.string(),
    displayName: z.string(),
    institution: z.string().nullable(),
    focusTag: z.string().nullable(),
    role: z.enum(["STUDENT", "ADMIN"]),
  }),
  stats: z.object({
    totalVerifiedSeconds: z.number(),
    currentStreak: z.number(),
    longestStreak: z.number(),
  }),
  subscription: z.object({
    plan: planIdSchema.nullable(),
    status: z.enum(["NONE", "INCOMPLETE", "ACTIVE", "PAST_DUE", "CANCELLED", "EXPIRED"]),
    currentPeriodEnd: z.string().nullable(),
    hasAccess: z.boolean(),
  }),
});

export const checkoutResponseSchema = z.object({
  keyId: z.string(),
  orderId: z.string(),
  amountPaise: z.number().int(),
  currency: z.string(),
  prefill: z.object({ name: z.string(), email: z.string() }),
});

export const apiErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

export type SignupInput = z.infer<typeof signupInputSchema>;
export type LoginInput = z.infer<typeof loginInputSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateInputSchema>;
export type MeResponse = z.infer<typeof meResponseSchema>;
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;
