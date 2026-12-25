"use client";

import { loginInputSchema, signupInputSchema } from "@studyverse/shared";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/api";
import { amberButton, inputClass, quietButton } from "./ui";

const OAUTH_ERRORS: Record<string, string> = {
  google_failed: "Google sign-in did not finish. Try again or use your email.",
  google_unavailable: "Google sign-in is not set up yet. Use your email instead.",
  banned: "This account is suspended.",
};

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(OAUTH_ERRORS[params.get("error") ?? ""] ?? null);
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const raw = {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      displayName: String(form.get("displayName") ?? ""),
    };
    const parsed = signup ? signupInputSchema.safeParse(raw) : loginInputSchema.safeParse(raw);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the details and try again.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api(signup ? "/auth/signup" : "/auth/login", null, { method: "POST", body: parsed.data });
      router.push(signup ? "/subscribe" : "/account");
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <main className="safe-top safe-bottom grid min-h-dvh place-items-center bg-parchment">
      <div className="safe-x w-full max-w-md py-10">
        <Link href="/" className="font-serif text-2xl font-semibold">Studyverse</Link>
        <h1 className="mt-8 text-4xl font-semibold">{signup ? "Take a seat" : "Welcome back"}</h1>
        <p className="mt-2 text-espresso/75">
          {signup ? "Create your account. Your first desk is a minute away." : "Sign in to open your desk."}
        </p>

        <a href="/api/auth/google" className={`${quietButton} mt-8 w-full gap-3`}>
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
            <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.5-5.2 3.5-8.9z" />
            <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.5 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.900H1.400v3.100A12 12 0 0 0 12 24z" />
            <path fill="#FBBC05" d="M5.400 14.400a7.200 7.200 0 0 1 0-4.800V6.500H1.400a12 12 0 0 0 0 11z" />
            <path fill="#EA4335" d="M12 4.800c1.800 0 3.300.6 4.600 1.800l3.400-3.400A12 12 0 0 0 1.400 6.500l4 3.100C6.300 6.900 8.900 4.800 12 4.800z" />
          </svg>
          Continue with Google
        </a>

        <div className="my-6 flex items-center gap-4 text-sm text-espresso/60" aria-hidden="true">
          <span className="h-px flex-1 bg-oak/30" />or use your email<span className="h-px flex-1 bg-oak/30" />
        </div>

        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {signup ? (
            <label className="block font-semibold">
              Name shown on your desk
              <input name="displayName" autoComplete="nickname" maxLength={40} required className={inputClass} />
            </label>
          ) : null}
          <label className="block font-semibold">
            Email
            <input name="email" type="email" autoComplete="email" inputMode="email" required className={inputClass} />
          </label>
          <label className="block font-semibold">
            Password
            <input
              name="password"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              minLength={signup ? 8 : undefined}
              required
              className={inputClass}
            />
            {signup ? <span className="mt-1 block text-sm font-normal text-espresso/65">At least 8 characters.</span> : null}
          </label>

          <p role="alert" aria-live="polite" className="min-h-6 text-sm font-semibold text-[#9b2c1f]">
            {error}
          </p>
          <button type="submit" disabled={busy} className={`${amberButton} w-full`}>
            {busy ? (signup ? "Creating account…" : "Signing in…") : signup ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-sm text-espresso/75">
          {signup ? "Already have an account? " : "New here? "}
          <Link href={signup ? "/login" : "/signup"} className="font-semibold underline underline-offset-4">
            {signup ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </div>
    </main>
  );
}
