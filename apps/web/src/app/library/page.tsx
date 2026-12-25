"use client";

import { formatBytes, materialListSchema, type MaterialList } from "@studyverse/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { KindBadge } from "@/components/material-kind";
import { amberButton, inputClass, quietButton } from "@/components/ui";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/use-me";

type KindFilter = "ALL" | "VIDEO" | "PDF" | "DOCUMENT";
const KINDS: { id: KindFilter; label: string }[] = [
  { id: "ALL", label: "Everything" },
  { id: "VIDEO", label: "Videos" },
  { id: "PDF", label: "PDFs" },
  { id: "DOCUMENT", label: "Documents" },
];

const chip = (active: boolean) =>
  `min-h-11 rounded-full px-4 text-sm font-semibold transition-colors ${
    active ? "bg-espresso text-parchment" : "bg-parchment-deep text-espresso hover:bg-oak/20"
  }`;

export default function LibraryPage() {
  const router = useRouter();
  const { state } = useMe();
  const [subject, setSubject] = useState<string | null>(null);
  const [kind, setKind] = useState<KindFilter>("ALL");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<MaterialList | null>(null);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (state.status === "signedOut") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const ready = state.status === "ready";
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (subject) params.set("subject", subject);
    if (kind !== "ALL") params.set("kind", kind);
    if (query) params.set("q", query);
    setLoading(true);
    api(`/materials?${params.toString()}`, materialListSchema, { signal: controller.signal })
      .then((result) => {
        setData(result);
        setSubjects(result.subjects.length ? result.subjects : []);
        setLocked(false);
        setError(null);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (e instanceof ApiError && e.status === 402) setLocked(true);
        else setError(errorMessage(e));
        setLoading(false);
      });
    return () => controller.abort();
  }, [ready, subject, kind, query]);

  if (state.status === "loading" || state.status === "signedOut") {
    return <main className="grid min-h-dvh place-items-center" aria-busy="true"><p>Loading…</p></main>;
  }
  if (state.status === "error") {
    return <main className="safe-x grid min-h-dvh place-content-center text-center"><p>{state.message}</p></main>;
  }
  const isAdmin = state.me.user.role === "ADMIN";

  return (
    <main className="safe-top safe-bottom min-h-dvh bg-parchment">
      <div className="safe-x mx-auto max-w-4xl py-10">
        <header className="flex items-center justify-between">
          <Link href="/account" className="font-serif text-2xl font-semibold">Studyverse</Link>
          <nav className="flex gap-5 text-sm font-semibold">
            {isAdmin ? <Link href="/admin/library" className="underline underline-offset-4">Manage library</Link> : null}
            <Link href="/account" className="underline underline-offset-4">Account</Link>
          </nav>
        </header>

        <h1 className="mt-10 text-4xl font-semibold">Study library</h1>
        <p className="mt-2 text-espresso/75">Notes, question papers and video lessons, added by your teachers.</p>

        {locked ? (
          <section className="mt-10 rounded-3xl bg-parchment-deep p-8" role="status">
            <h2 className="text-2xl font-semibold">The library is part of your plan</h2>
            <p className="mt-2 max-w-[56ch] text-espresso/80">Pick a plan from ₹5 a month to open every note and video lesson.</p>
            <Link href="/subscribe" className={`${amberButton} mt-6`}>Choose a plan</Link>
          </section>
        ) : (
          <>
            <div className="mt-8">
              <label className="block font-semibold" htmlFor="search">Search by title</label>
              <input id="search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Thermodynamics, Polity, Organic…" className={inputClass} />
            </div>

            <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Type">
              {KINDS.map((k) => (
                <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)} className={chip(kind === k.id)}>{k.label}</button>
              ))}
            </div>
            {subjects.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Subject">
                <button type="button" aria-pressed={subject === null} onClick={() => setSubject(null)} className={chip(subject === null)}>All subjects</button>
                {subjects.map((s) => (
                  <button key={s} type="button" aria-pressed={subject === s} onClick={() => setSubject(s)} className={chip(subject === s)}>{s}</button>
                ))}
              </div>
            ) : null}

            <p role="alert" className="mt-4 min-h-6 text-sm font-semibold text-[#9b2c1f]">{error}</p>

            <ul className="mt-4 divide-y divide-oak/25 border-y border-oak/25" aria-busy={loading}>
              {data?.materials.map((m) => (
                <li key={m.id} className="grid gap-3 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <KindBadge kind={m.kind} />
                      <span className="text-sm text-espresso/65">{m.subject} · {formatBytes(m.sizeBytes)}</span>
                    </div>
                    <h2 className="mt-2 font-serif text-xl font-semibold">{m.title}</h2>
                    {m.description ? <p className="mt-1 max-w-[62ch] text-espresso/75">{m.description}</p> : null}
                  </div>
                  <div className="flex gap-2">
                    {m.kind === "VIDEO" ? (
                      <Link href={`/library/${m.id}`} className={amberButton}>Watch</Link>
                    ) : (
                      <a href={`/api/materials/${m.id}/file`} target="_blank" rel="noopener" className={amberButton}>Open</a>
                    )}
                    <a href={`/api/materials/${m.id}/file?download=1`} className={quietButton}>Download</a>
                  </div>
                </li>
              ))}
            </ul>
            {!loading && data && data.materials.length === 0 ? (
              <p className="mt-8 text-espresso/75">
                {query || subject || kind !== "ALL" ? "Nothing matches these filters." : "No study material has been added yet. Check back soon."}
              </p>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
