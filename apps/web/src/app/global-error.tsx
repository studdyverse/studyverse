"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, "root");
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#2C1E1A", color: "#F5EFE6", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ minHeight: "100dvh", display: "grid", placeContent: "center", gap: 12, textAlign: "center", padding: 24 }}>
          <h1 style={{ fontFamily: "Georgia, serif" }}>Studyverse hit a problem</h1>
          <p>Your timer and goals are saved. Reload to continue.</p>
          <button onClick={reset} style={{ background: "#D99B52", color: "#2C1E1A", border: 0, borderRadius: 999, padding: "12px 24px", fontWeight: 600 }}>
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
