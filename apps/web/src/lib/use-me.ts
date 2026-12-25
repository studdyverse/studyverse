"use client";

import { meResponseSchema, type MeResponse } from "@studyverse/shared";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";

export type MeState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "error"; message: string }
  | { status: "ready"; me: MeResponse };

/** Loads the signed-in student. `refresh` re-reads it after a profile or payment change. */
export function useMe(): { state: MeState; refresh: () => Promise<MeResponse | null>; setMe: (me: MeResponse) => void } {
  const [state, setState] = useState<MeState>({ status: "loading" });

  const load = useCallback(async (signal?: AbortSignal): Promise<MeResponse | null> => {
    try {
      const me = await api("/me", meResponseSchema, signal ? { signal } : {});
      setState({ status: "ready", me });
      return me;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return null;
      if (error instanceof ApiError && error.status === 401) setState({ status: "signedOut" });
      else setState({ status: "error", message: error instanceof ApiError ? error.message : "Something went wrong." });
      return null;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return { state, refresh: () => load(), setMe: (me) => setState({ status: "ready", me }) };
}
