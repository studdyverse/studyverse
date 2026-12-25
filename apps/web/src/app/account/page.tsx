"use client";

import { meResponseSchema, type MeResponse } from "@studyverse/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { amberButton, inputClass, primaryButton, quietButton } from "@/components/ui";

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

const formatHours = (seconds: number) => `${Math.round((seconds / 3600) * 10) / 10} h`;

export default function AccountPage() {
  const router = useRouter();
  const { state, refresh, setMe } = useMe();

  useEffect(() => {
    if (state.status === "signedOut") router.replace("/login");
  }, [state.status, router]);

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
  return <AccountView me={state.me} onChange={setMe} />;
}

function AccountView({ me, onChange }: { me: MeResponse; onChange: (me: MeResponse) => void }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { subscription } = me;

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setMessage(null);
    try {
      onChange(
        await api("/me/profile", meResponseSchema, {
          method: "PATCH",
          body: {
            displayName: String(form.get("displayName") ?? ""),
            institution: String(form.get("institution") ?? "").trim() || null,
            focusTag: String(form.get("focusTag") ?? "").trim() || null,
          },
        }),
      );
      setMessage({ tone: "ok", text: "Profile saved." });
    } catch (e) {
      setMessage({ tone: "error", text: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    try {
      await api("/auth/logout", null, { method: "POST" });
    } finally {
      router.replace("/login");
    }
  }

  async function deleteAccount() {
    try {
      await api("/me", null, { method: "DELETE" });
      router.replace("/");
    } catch (e) {
      setMessage({ tone: "error", text: errorMessage(e) });
    }
  }

  return (
    <main className="safe-top safe-bottom min-h-dvh bg-parchment">
      <div className="safe-x mx-auto max-w-3xl py-10">
        <header className="flex items-center justify-between">
          <Link href="/" className="font-serif text-2xl font-semibold">Studyverse</Link>
          <nav className="flex items-center gap-5 text-sm font-semibold">
            <Link href="/library" className="underline underline-offset-4">Study library</Link>
            {me.user.role === "ADMIN" ? <Link href="/admin/library" className="underline underline-offset-4">Manage library</Link> : null}
            <button onClick={() => void signOut()} className="underline underline-offset-4">Sign out</button>
          </nav>
        </header>

        <h1 className="mt-10 text-4xl font-semibold">{me.user.displayName}</h1>
        <p className="mt-1 text-espresso/70">{me.user.email}</p>

        <dl className="mt-6 grid grid-cols-3 gap-4 border-y border-oak/25 py-5">
          <div><dt className="text-sm text-espresso/65">Time studied</dt><dd className="text-2xl font-semibold tabular-nums">{formatHours(me.stats.totalVerifiedSeconds)}</dd></div>
          <div><dt className="text-sm text-espresso/65">Current streak</dt><dd className="text-2xl font-semibold tabular-nums">{me.stats.currentStreak} days</dd></div>
          <div><dt className="text-sm text-espresso/65">Longest streak</dt><dd className="text-2xl font-semibold tabular-nums">{me.stats.longestStreak} days</dd></div>
        </dl>

        <section aria-labelledby="sub" className="mt-10 rounded-3xl bg-parchment-deep p-6">
          <h2 id="sub" className="text-2xl font-semibold">Subscription</h2>
          {subscription.hasAccess && subscription.currentPeriodEnd ? (
            <p className="mt-2">Active until {formatDate(subscription.currentPeriodEnd)}. Payments add time after that date and never renew by themselves.</p>
          ) : (
            <p className="mt-2">
              {subscription.status === "EXPIRED" ? "Your last period has ended. " : "You do not have a plan yet. "}
              Plans start at ₹5 a month.
            </p>
          )}
          <Link href="/subscribe" className={`${subscription.hasAccess ? quietButton : amberButton} mt-5`}>
            {subscription.hasAccess ? "Add more time" : "Choose a plan"}
          </Link>
        </section>

        <section aria-labelledby="profile" className="mt-10">
          <h2 id="profile" className="text-2xl font-semibold">Your profile</h2>
          <p className="mt-1 text-espresso/70">Other students see your name, school, focus, hours and streak.</p>
          <form onSubmit={saveProfile} className="mt-5 space-y-4" noValidate>
            <label className="block font-semibold">Name
              <input name="displayName" defaultValue={me.user.displayName} minLength={2} maxLength={40} required className={inputClass} />
            </label>
            <label className="block font-semibold">School, college or university
              <input name="institution" defaultValue={me.user.institution ?? ""} maxLength={120} className={inputClass} />
            </label>
            <label className="block font-semibold">What you are preparing for
              <input name="focusTag" defaultValue={me.user.focusTag ?? ""} maxLength={40} placeholder="JEE, UPSC, semester exams…" className={inputClass} />
            </label>
            <div className="flex items-center gap-4">
              <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save profile"}</button>
              <p role="status" aria-live="polite" className={`text-sm font-semibold ${message?.tone === "error" ? "text-[#9b2c1f]" : "text-sage"}`}>{message?.text}</p>
            </div>
          </form>
        </section>

        <section aria-labelledby="danger" className="mt-14 border-t border-oak/25 pt-8">
          <h2 id="danger" className="text-xl font-semibold">Delete account</h2>
          <p className="mt-1 max-w-[60ch] text-espresso/70">
            This removes your profile and signs you out everywhere. Payment records are kept for accounting. It cannot be undone.
          </p>
          {confirmDelete ? (
            <div className="mt-4 flex gap-3">
              <button onClick={() => void deleteAccount()} className="inline-flex min-h-12 items-center rounded-full bg-[#9b2c1f] px-6 font-semibold text-white">Delete my account</button>
              <button onClick={() => setConfirmDelete(false)} className={quietButton}>Keep my account</button>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)} className={`${quietButton} mt-4`}>Delete account</button>
          )}
        </section>
      </div>
    </main>
  );
}
