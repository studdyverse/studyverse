export const CURRENCY = "INR" as const;

export const PLANS = {
  MONTHLY: {
    id: "MONTHLY",
    amountPaise: 500,
    title: "Monthly",
    priceLabel: "₹5",
    periodLabel: "per month",
    highlighted: false,
  },
  YEARLY: {
    id: "YEARLY",
    amountPaise: 6000,
    title: "Yearly",
    priceLabel: "₹60",
    periodLabel: "per year",
    highlighted: true,
  },
} as const;

export const PLAN_IDS = ["MONTHLY", "YEARLY"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export function planAmountPaise(planId: PlanId): number {
  return PLANS[planId].amountPaise;
}
