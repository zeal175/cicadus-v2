/**
 * Bridge Next.js Request/Response to billing core (originally Express req/res).
 */

import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";

function extractBearerToken(authorization) {
  if (!authorization || typeof authorization !== "string") return null;
  const m = authorization.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/** Supabase access tokens are JWTs (three dot-separated segments). */
function looksLikeJwt(token) {
  if (!token) return false;
  const parts = token.split(".");
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

/**
 * Billing core only reads `Authorization: Bearer`. The app’s browser session
 * lives in Supabase cookies (same as `requireAuth`). When the client omits a
 * Bearer header or sends a non-JWT placeholder, attach the cookie session token.
 *
 * @param {{ headers: Record<string, string> }} billingReq - from `nextRequestToBillingReq`
 */
export async function attachBearerFromCookieSession(billingReq) {
  const bearer = extractBearerToken(billingReq.headers?.authorization || "");
  if (looksLikeJwt(bearer)) {
    return billingReq;
  }
  const cookieStore = await cookies();
  const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.access_token) {
    billingReq.headers.authorization = `Bearer ${session.access_token}`;
  }
  return billingReq;
}

/**
 * @param {import('next/server').NextRequest} request
 * @param {Record<string, unknown> | null} [jsonBody]
 */
export function nextRequestToBillingReq(request, jsonBody = null) {
  const h = request.headers;
  return {
    headers: {
      cookie: h.get("cookie") || "",
      authorization: h.get("authorization") || "",
      origin: h.get("origin") || "",
      host: h.get("host") || "",
      "cf-ipcountry": h.get("cf-ipcountry") || "",
      "x-country-code": h.get("x-country-code") || "",
      "x-vercel-ip-country": h.get("x-vercel-ip-country") || "",
      "x-appengine-country": h.get("x-appengine-country") || "",
      "cf-timezone": h.get("cf-timezone") || h.get("CF-Timezone") || "",
      "x-vercel-ip-timezone": h.get("x-vercel-ip-timezone") || "",
      "x-timezone": h.get("x-timezone") || "",
    },
    body: jsonBody && typeof jsonBody === "object" ? jsonBody : {},
  };
}

/** @returns {{ _billingCookies: Array<{ name: string, value: string, options: Record<string, unknown> }> }} */
export function createBillingRes() {
  return { _billingCookies: [] };
}

/**
 * @param {import('next/server').NextResponse} nextResponse
 * @param {{ _billingCookies?: Array<{ name: string, value: string, options: Record<string, unknown> }> }} billingRes
 */
export function applyBillingCookiesToNextResponse(nextResponse, billingRes) {
  for (const { name, value, options } of billingRes._billingCookies || []) {
    const sameSiteRaw = String(options.sameSite || "lax").toLowerCase();
    const sameSite =
      sameSiteRaw === "strict" ? "strict" : sameSiteRaw === "none" ? "none" : "lax";
    nextResponse.cookies.set(name, value, {
      maxAge: options.maxAge,
      path: options.path || "/",
      httpOnly: options.httpOnly !== false,
      sameSite,
      secure:
        options.secure === true ||
        (options.secure !== false && process.env.NODE_ENV === "production"),
    });
  }
}
