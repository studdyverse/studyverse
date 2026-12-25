import { apiErrorSchema } from "@studyverse/shared";
import type { z } from "zod";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const OFFLINE_MESSAGE = "We could not reach Studyverse. Check your connection and try again.";

interface Options {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

/** Calls the API through the same-origin proxy and validates the response shape. */
export async function api<T>(path: string, schema: z.ZodType<T> | null, options: Options = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "network", OFFLINE_MESSAGE);
  }

  if (!res.ok) {
    const parsed = apiErrorSchema.safeParse(await res.json().catch(() => null));
    throw parsed.success
      ? new ApiError(res.status, parsed.data.error.code, parsed.data.error.message)
      : new ApiError(res.status, "unknown", "Something went wrong. Try again.");
  }
  if (!schema || res.status === 204) return undefined as T;
  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) throw new ApiError(res.status, "bad_response", "Studyverse sent an unexpected reply. Try again.");
  return parsed.data;
}

export const errorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.message : "Something went wrong. Try again.";
