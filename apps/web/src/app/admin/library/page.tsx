"use client";

import {
  ACCEPT_ATTRIBUTE,
  classifyUpload,
  createMaterialResponseSchema,
  formatBytes,
  materialListSchema,
  materialSchema,
  type MaterialList,
} from "@studyverse/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { KindBadge } from "@/components/material-kind";
import { amberButton, inputClass, primaryButton, quietButton } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { uploadWithProgress } from "@/lib/upload";
import { useMe } from "@/lib/use-me";

export default function AdminLibraryPage() {
  const router = useRouter();
  const { state } = useMe();

  useEffect(() => {
    if (state.status === "signedOut") router.replace("/login");
  }, [state.status, router]);

  if (state.status === "loading" || state.status === "signedOut") {
    return <main className="grid min-h-dvh place-items-center" aria-busy="true"><p>Loading…</p></main>;
  }
  if (state.status === "error") {
    return <main className="safe-x grid min-h-dvh place-content-center text-center"><p>{state.message}</p></main>;
  }
  if (state.me.user.role !== "ADMIN") {
    return (
      <main className="safe-x grid min-h-dvh place-content-center gap-4 text-center">
        <h1 className="text-3xl font-semibold">Only the library admin can open this page</h1>
        <Link href="/library" className={`${primaryButton} mx-auto`}>Go to the library</Link>
      </main>
    );
  }
  return <AdminView />;
}

function AdminView() {
  const [list, setList] = useState<MaterialList | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "uploading" | "finishing">("idle");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const load = useCallback(async () => {
    try {
      setList(await api("/admin/materials", materialListSchema));
      setListError(null);
    } catch (e) {
      setListError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
    return () => abort.current?.abort();
  }, [load]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== "idle") return;
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setMessage({ tone: "error", text: "Choose a file to upload." });
      return;
    }
    const check = classifyUpload(file.name, file.size);
    if (!check.ok) {
      setMessage({ tone: "error", text: check.message });
      return;
    }

    const controller = new AbortController();
    abort.current = controller;
    setMessage(null);
    setProgress(0);
    setPhase("uploading");
    let createdId: string | null = null;
    try {
      const created = await api("/admin/materials", createMaterialResponseSchema, {
        method: "POST",
        body: {
          title: String(form.get("title") ?? ""),
          subject: String(form.get("subject") ?? ""),
          description: String(form.get("description") ?? "").trim() || null,
          fileName: file.name,
          sizeBytes: file.size,
        },
      });
      createdId = created.material.id;
      await uploadWithProgress(created.upload.url, created.upload.headers, file, setProgress, controller.signal);
      setPhase("finishing");
      await api(`/admin/materials/${createdId}/complete`, materialSchema, { method: "POST" });
      if (form.get("publish") === "on") {
        await api(`/admin/materials/${createdId}`, materialSchema, { method: "PATCH", body: { published: true } });
      }
      formRef.current?.reset();
      setMessage({ tone: "ok", text: form.get("publish") === "on" ? "Uploaded and published. Students can see it now." : "Uploaded. Publish it when you are ready." });
    } catch (e) {
      if (createdId) await api(`/admin/materials/${createdId}`, null, { method: "DELETE" }).catch(() => undefined);
      const cancelled = e instanceof DOMException && e.name === "AbortError";
      setMessage({ tone: cancelled ? "ok" : "error", text: cancelled ? "Upload cancelled." : errorMessage(e) });
    } finally {
      abort.current = null;
      setPhase("idle");
      await load();
    }
  }

  async function togglePublished(id: string, published: boolean) {
    try {
      await api(`/admin/materials/${id}`, materialSchema, { method: "PATCH", body: { published } });
      await load();
    } catch (e) {
      setMessage({ tone: "error", text: errorMessage(e) });
    }
  }

  async function remove(id: string) {
    try {
      await api(`/admin/materials/${id}`, null, { method: "DELETE" });
      setConfirmId(null);
      await load();
    } catch (e) {
      setMessage({ tone: "error", text: errorMessage(e) });
    }
  }

  const busy = phase !== "idle";

  return (
    <main className="safe-top safe-bottom min-h-dvh bg-parchment">
      <div className="safe-x mx-auto max-w-4xl py-10">
        <header className="flex items-center justify-between">
          <Link href="/account" className="font-serif text-2xl font-semibold">Studyverse</Link>
          <Link href="/library" className="text-sm font-semibold underline underline-offset-4">View as a student</Link>
        </header>
        <h1 className="mt-10 text-4xl font-semibold">Manage the library</h1>
        <p className="mt-2 text-espresso/75">Upload notes, papers and video lessons. Students with a plan can open anything you publish.</p>

        <form ref={formRef} onSubmit={onSubmit} className="mt-8 space-y-4 rounded-3xl bg-parchment-deep p-6" noValidate>
          <h2 className="text-2xl font-semibold">Add a file</h2>
          <label className="block font-semibold">Title
            <input name="title" required maxLength={120} disabled={busy} className={inputClass} placeholder="Kinematics, lesson 1" />
          </label>
          <label className="block font-semibold">Subject
            <input name="subject" required maxLength={40} list="subjects" disabled={busy} className={inputClass} placeholder="Physics" />
            <datalist id="subjects">{list?.subjects.map((s) => <option key={s} value={s} />)}</datalist>
          </label>
          <label className="block font-semibold">Description (optional)
            <textarea name="description" maxLength={1000} rows={3} disabled={busy} className={`${inputClass} py-3`} />
          </label>
          <label className="block font-semibold">File
            <input name="file" type="file" accept={ACCEPT_ATTRIBUTE} disabled={busy} className={`${inputClass} py-3`} />
            <span className="mt-1 block text-sm font-normal text-espresso/65">
              PDF, Word, PowerPoint, Excel, text, images up to 100 MB. Videos (MP4 or WebM) up to 1 GB.
            </span>
          </label>
          <label className="flex items-center gap-3 font-semibold">
            <input name="publish" type="checkbox" defaultChecked disabled={busy} className="size-5 accent-oak" />
            Publish as soon as the upload finishes
          </label>

          {busy ? (
            <div role="status" aria-live="polite">
              <div className="h-3 overflow-hidden rounded-full bg-oak/20">
                <div className="h-full rounded-full bg-amber transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
              <p className="mt-2 text-sm font-semibold">
                {phase === "finishing" ? "Checking the file…" : `Uploading… ${Math.round(progress * 100)}%`}
              </p>
            </div>
          ) : null}

          <p role="alert" aria-live="polite" className={`min-h-6 text-sm font-semibold ${message?.tone === "error" ? "text-[#9b2c1f]" : "text-sage"}`}>{message?.text}</p>
          <div className="flex gap-3">
            <button type="submit" disabled={busy} className={amberButton}>{busy ? "Uploading…" : "Upload"}</button>
            {phase === "uploading" ? <button type="button" onClick={() => abort.current?.abort()} className={quietButton}>Cancel</button> : null}
          </div>
          <p className="text-sm text-espresso/65">Keep this tab open while a video uploads. If the connection drops, the upload starts over.</p>
        </form>

        <h2 className="mt-12 text-2xl font-semibold">Everything uploaded</h2>
        <p role="alert" className="mt-2 min-h-6 text-sm font-semibold text-[#9b2c1f]">{listError}</p>
        <ul className="mt-2 divide-y divide-oak/25 border-y border-oak/25">
          {list?.materials.map((m) => (
            <li key={m.id} className="grid gap-3 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <KindBadge kind={m.kind} />
                  <span className="text-sm text-espresso/65">{m.subject} · {formatBytes(m.sizeBytes)}</span>
                  <span className={`text-sm font-semibold ${m.status === "UPLOADING" ? "text-[#9b2c1f]" : m.published ? "text-sage" : "text-espresso/65"}`}>
                    {m.status === "UPLOADING" ? "Upload unfinished" : m.published ? "Published" : "Hidden"}
                  </span>
                </div>
                <p className="mt-2 font-serif text-xl font-semibold">{m.title}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {m.status === "READY" ? (
                  <>
                    <a href={m.kind === "VIDEO" ? `/library/${m.id}` : `/api/materials/${m.id}/file`} target="_blank" rel="noopener" className={quietButton}>Preview</a>
                    <button onClick={() => void togglePublished(m.id, !m.published)} className={quietButton}>{m.published ? "Hide" : "Publish"}</button>
                  </>
                ) : null}
                {confirmId === m.id ? (
                  <>
                    <button onClick={() => void remove(m.id)} className="inline-flex min-h-12 items-center rounded-full bg-[#9b2c1f] px-6 font-semibold text-white">Delete for good</button>
                    <button onClick={() => setConfirmId(null)} className={quietButton}>Keep</button>
                  </>
                ) : (
                  <button onClick={() => setConfirmId(m.id)} className={quietButton}>Delete</button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {list && list.materials.length === 0 ? <p className="mt-6 text-espresso/75">Nothing uploaded yet. Add your first file above.</p> : null}
      </div>
    </main>
  );
}
