"use client";

import { checkoutResponseSchema, meResponseSchema, PLAN_IDS, PLANS, type PlanId } from "@studyverse/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { loadRazorpay, type RazorpaySuccess } from "@/lib/razorpay-client";
import { useMe } from "@/lib/use-me";
import { amberButton, quietButton } from "@/components/ui";

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

type Phase = "choose" | "paying" | "confirming" | "done";

export default function SubscribePage() {
  const router = useRouter();
  const { state, refresh, setMe } = useMe();
  const [plan, setPlan] = useState<PlanId>("YEARLY");
  const [phase, setPhase] = useState<Phase>("choose");
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (state.status === "signedOut") router.replace("/login");
  }, [state.status, router]);

  /** The server confirms by signature right away. If that call fails, the webhook may still land, so poll. */
  async function confirm(result: RazorpaySuccess) {
    setPhase("confirming");
    try {
      setMe(await api("/subscription/verify", meResponseSchema, { method: "POST", body: result }));
      if (mounted.current) setPhase("done");
      return;
    } catch {
      /* fall through to polling */
    }
    for (let i = 0; i < 10 && mounted.current; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const me = await refresh();
      if (me?.subscription.hasAccess) {
        if (mounted.current) setPhase("done");
        return;
      }
    }
    if (mounted.current) {
      setPhase("choose");
      setError("We have not seen your payment yet. If money left your account, your access will appear within a few minutes.");
    }
  }

  async function pay() {
    if (state.status !== "ready") return;
    setError(null);
    setPhase("paying");
    try {
      const checkout = await api("/subscription/checkout", checkoutResponseSchema, {
        method: "POST",
        body: { planId: plan, provider: "RAZORPAY" },
      });
      await loadRazorpay();
      if (!window.Razorpay) throw new Error("The payment window did not load. Try again.");
      const rzp = new window.Razorpay({
        key: checkout.keyId,
        order_id: checkout.orderId,
        amount: checkout.amountPaise,
        currency: checkout.currency,
        name: "Studyverse",
        description: `${PLANS[plan].title} plan`,
        prefill: checkout.prefill,
        theme: { color: "#D99B52" },
        handler: (response) => void confirm(response),
        modal: { ondismiss: () => mounted.current && setPhase((p) => (p === "paying" ? "choose" : p)) },
      });
      rzp.on("payment.failed", (r) => {
        if (mounted.current) setError(r.error?.description ?? "The payment did not go through. Try again.");
      });
      rzp.open();
    } catch (e) {
      setError(errorMessage(e));
      setPhase("choose");
    }
  }

  if (state.status === "loading" || state.status === "signedOut") {
    return <main className="grid min-h-dvh place-items-center" aria-busy="true"><p>Loading…</p></main>;
  }
  if (state.status === "error") {
    return (
      <main className="safe-x grid min-h-dvh place-content-center gap-4 text-center">
        <p>{state.message}</p>
        <button onClick={() => void refresh()} className={quietButton}>Try again</button>
      </main>
    );
  }

  const { subscription } = state.me;

  return (
    <main className="safe-top safe-bottom min-h-dvh bg-parchment">
      <div className="safe-x mx-auto max-w-2xl py-10">
        <Link href="/account" className="font-serif text-2xl font-semibold">Studyverse</Link>

        {phase === "done" ? (
          <div className="mt-10" role="status">
            <h1 className="text-4xl font-semibold">You are in</h1>
            <p className="mt-3 text-espresso/80">
              Your access runs until {state.me.subscription.currentPeriodEnd ? formatDate(state.me.subscription.currentPeriodEnd) : "your next renewal"}.
            </p>
            <Link href="/account" className={`${amberButton} mt-8`}>Go to your account</Link>
          </div>
        ) : (
          <>
            <h1 className="mt-10 text-4xl font-semibold">
              {subscription.hasAccess ? "Add more time" : "Choose your plan"}
            </h1>
            <p className="mt-3 text-espresso/80">
              {subscription.hasAccess && subscription.currentPeriodEnd
                ? `You have access until ${formatDate(subscription.currentPeriodEnd)}. A new payment adds time after that date.`
                : "Every plan includes every room, the timer, goals, streaks and statistics."}
            </p>

            <fieldset className="mt-8 grid gap-4 sm:grid-cols-2" disabled={phase !== "choose"}>
              <legend className="sr-only">Plan</legend>
              {PLAN_IDS.map((id) => {
                const p = PLANS[id];
                const selected = plan === id;
                return (
                  <label
                    key={id}
                    className={`cursor-pointer rounded-3xl p-6 ring-2 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-amber ${
                      selected ? "bg-espresso text-parchment ring-amber" : "bg-parchment-deep ring-transparent"
                    }`}
                  >
                    <input type="radio" name="plan" value={id} checked={selected} onChange={() => setPlan(id)} className="sr-only" />
                    <span className="font-serif text-xl font-semibold">{p.title}</span>
                    <span className="mt-3 flex items-baseline gap-2">
                      <span className="text-4xl font-semibold tabular-nums">{p.priceLabel}</span>
                      <span className={selected ? "text-parchment/70" : "text-espresso/70"}>{p.periodLabel}</span>
                    </span>
                    {p.highlighted ? <span className="mt-2 block text-sm font-semibold text-amber">Best value</span> : null}
                  </label>
                );
              })}
            </fieldset>

            <p role="alert" aria-live="polite" className="mt-4 min-h-6 text-sm font-semibold text-[#9b2c1f]">{error}</p>
            <button onClick={() => void pay()} disabled={phase !== "choose"} className={`${amberButton} mt-2 w-full sm:w-auto`}>
              {phase === "paying" ? "Opening payment…" : phase === "confirming" ? "Confirming your payment…" : `Pay ${PLANS[plan].priceLabel}`}
            </button>
            <p className="mt-4 text-sm text-espresso/65">
              Pay with UPI, card or net banking through Razorpay. Each payment covers one period and does not renew by itself.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
