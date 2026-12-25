"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, "route");
  }, [error]);

  return (
    <main className="safe-x grid min-h-dvh place-content-center gap-4 text-center">
      <h1 className="text-4xl font-semibold">Something slipped off the shelf</h1>
      <p className="text-espresso/75">Your timer and goals are saved. Try loading this page again.</p>
      <button onClick={reset} className="mx-auto rounded-full bg-espresso px-6 py-3 font-semibold text-parchment">
        Reload page
      </button>
    </main>
  );
}
