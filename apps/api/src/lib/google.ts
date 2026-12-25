import { z } from "zod";
import { pkceChallenge } from "./tokens";

const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

export function buildGoogleAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeVerifier: string;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: params.state,
    code_challenge: pkceChallenge(params.codeVerifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
}

const tokenResponseSchema = z.object({ id_token: z.string() });
const claimsSchema = z.object({
  iss: z.string(),
  aud: z.string(),
  exp: z.number(),
  sub: z.string().min(1),
  email: z.email(),
  email_verified: z.boolean(),
  name: z.string().optional(),
  picture: z.string().optional(),
});

export type GoogleProfile = { sub: string; email: string; name: string; picture: string | null };

/**
 * Exchanges the authorization code and reads the ID token. The token arrives directly from
 * Google's token endpoint over TLS, so its claims are trusted after issuer, audience,
 * expiry and email_verified checks (OpenID Connect Core 3.1.3.7).
 */
export async function exchangeGoogleCode(
  input: { clientId: string; clientSecret: string; redirectUri: string; code: string; codeVerifier: string },
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleProfile> {
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: input.code,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: "authorization_code",
      code_verifier: input.codeVerifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google token exchange failed with status ${res.status}`);
  const { id_token } = tokenResponseSchema.parse(await res.json());
  return parseGoogleIdToken(id_token, input.clientId, now);
}

export function parseGoogleIdToken(idToken: string, clientId: string, now: Date): GoogleProfile {
  const payload = idToken.split(".")[1];
  if (!payload) throw new Error("Malformed ID token");
  const claims = claimsSchema.parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
  if (!ISSUERS.has(claims.iss)) throw new Error("Unexpected ID token issuer");
  if (claims.aud !== clientId) throw new Error("ID token audience mismatch");
  if (claims.exp * 1000 <= now.getTime()) throw new Error("ID token expired");
  if (!claims.email_verified) throw new Error("Google email is not verified");
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    name: (claims.name ?? claims.email.split("@")[0] ?? "Student").slice(0, 40),
    picture: claims.picture ?? null,
  };
}
