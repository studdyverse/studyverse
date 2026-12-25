"use client";

import { useConnection } from "@/lib/use-connection";

/** Non-intrusive status pill. Appears only while the connection is being restored. */
export function ConnectionPill() {
  const state = useConnection();
  if (state === "online") return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-50 flex justify-center"
      style={{ top: "calc(env(safe-area-inset-top, 0px) + 0.75rem)" }}
    >
      <span className="flex items-center gap-2 rounded-full bg-espresso px-4 py-2 text-sm font-semibold text-parchment shadow-lg ring-1 ring-amber/60">
        <span className="size-2 animate-pulse rounded-full bg-amber" aria-hidden="true" />
        Reconnecting…
      </span>
    </div>
  );
}
