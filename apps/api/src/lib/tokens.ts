import { createHash, randomBytes } from "node:crypto";

export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Session tokens are stored only as this hash (64 hex chars). */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}
