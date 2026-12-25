"use client";

import { formatBytes, materialSchema, type Material } from "@studyverse/shared";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { KindBadge } from "@/components/material-kind";
import { amberButton, quietButton } from "@/components/ui";
import { api, ApiError, errorMessage } from "@/lib/api";

export default function WatchPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [material, setMaterial] = useState<Material | null>(null);
  const [problem, setProblem] = useState<{ locked: boolean; message: string } | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api(`/materials/${id}`, materialSchema, { signal: controller.signal })
      .then((m) => {
        if (m.kind !== "VIDEO") window.location.replace(`/api/materials/${m.id}/file`);
        else setMaterial(m);
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setProblem({ locked: e instanceof ApiError && e.status === 402, message: errorMessage(e) });
      });
    return () => controller.abort();
  }, [id, router]);

  return (
    <main className="safe-top safe-bottom min-h-dvh bg-parchment">
      <div className="safe-x mx-auto max-w-4xl py-10">
        <Link href="/library" className="text-sm font-semibold underline underline-offset-4">Back to the library</Link>

        {problem ? (
          <section className="mt-10" role="alert">
            <h1 className="text-3xl font-semibold">{problem.locked ? "The library is part of your plan" : "We could not open this lesson"}</h1>
            <p className="mt-2 text-espresso/75">{problem.message}</p>
            {problem.locked ? <Link href="/subscribe" className={`${amberButton} mt-6`}>Choose a plan</Link> : null}
          </section>
        ) : !material ? (
          <p className="mt-10" aria-busy="true">Loading…</p>
        ) : (
          <>
            <div className="mt-6 overflow-hidden rounded-3xl bg-espresso">
              {/* The browser asks for small byte ranges, so seeking works without downloading the whole file. */}
              <video
                key={material.id}
                controls
                playsInline
                preload="metadata"
                controlsList="nodownload"
                className="aspect-video w-full bg-espresso"
                src={`/api/materials/${material.id}/file`}
                onError={() => setVideoFailed(true)}
              />
            </div>
            {videoFailed ? (
              <p role="alert" className="mt-3 text-sm font-semibold text-[#9b2c1f]">
                This video could not be played. Your browser may not support the format. Download it to watch offline.
              </p>
            ) : null}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <KindBadge kind={material.kind} />
              <span className="text-sm text-espresso/65">{material.subject} · {formatBytes(material.sizeBytes)}</span>
            </div>
            <h1 className="mt-3 text-4xl font-semibold">{material.title}</h1>
            {material.description ? <p className="mt-3 max-w-[62ch] text-espresso/80">{material.description}</p> : null}
            <a href={`/api/materials/${material.id}/file?download=1`} className={`${quietButton} mt-6`}>Download</a>
          </>
        )}
      </div>
    </main>
  );
}
