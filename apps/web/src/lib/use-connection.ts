"use client";

import { useEffect, useRef, useState } from "react";
import { reconnectDelayMs } from "@studyverse/shared";

export type ConnectionState = "online" | "reconnecting";

const PROBE_URL = "/manifest.webmanifest";
const PROBE_TIMEOUT_MS = 4000;

/**
 * Tracks whether the app can reach the server. When the network drops it probes
 * with exponential backoff (shared reconnectDelayMs) and flips back to "online"
 * on the first success. It never navigates or resets state.
 */
export function useConnection(): ConnectionState {
  const [state, setState] = useState<ConnectionState>("online");
  const attempt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    let disposed = false;

    const clear = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      controller.current?.abort();
      controller.current = null;
    };

    const probe = async () => {
      if (disposed) return;
      const ctl = new AbortController();
      controller.current = ctl;
      const abortTimer = setTimeout(() => ctl.abort(), PROBE_TIMEOUT_MS);
      try {
        const res = await fetch(PROBE_URL, { method: "HEAD", cache: "no-store", signal: ctl.signal });
        if (!res.ok) throw new Error("probe failed");
        if (disposed) return;
        attempt.current = 0;
        setState("online");
      } catch {
        const cancelled = ctl.signal.aborted && controller.current !== ctl;
        if (disposed || cancelled) return;
        const delay = reconnectDelayMs(attempt.current, Math.random() * 0.999);
        attempt.current += 1;
        timer.current = setTimeout(probe, delay);
      } finally {
        clearTimeout(abortTimer);
      }
    };

    const onOffline = () => {
      clear();
      attempt.current = 0;
      setState("reconnecting");
      void probe();
    };
    const onOnline = () => {
      clear();
      setState("reconnecting");
      void probe();
    };

    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    if (!navigator.onLine) onOffline();

    return () => {
      disposed = true;
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      clear();
    };
  }, []);

  return state;
}
