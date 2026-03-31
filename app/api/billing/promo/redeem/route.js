import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin, verifySessionAndUpsertUser } from "@/lib/billing/billingCore.js";
import {
  nextRequestToBillingReq,
  attachBearerFromCookieSession,
  createBillingRes,
  applyBillingCookiesToNextResponse,
} from "@/lib/billing/requestAdapter.js";

export const runtime = "nodejs";

/** Default Product Hunt 2026 launch code; override with CICADUS_PRODUCTHUNT_PROMO_CODE. */
const DEFAULT_PROMO_CODE = "CICADUSPH2026";

/** Last moment to redeem the code (UTC). Default: start of 2026-05-01 — invalid on/after May 1, 2026 UTC. */
const DEFAULT_REDEEM_DEADLINE_ISO = "2026-05-01T00:00:00.000Z";

/**
 * Pro-equivalent access ends at this instant (UTC). Active while now < this
 * (full calendar day 2026-05-01 UTC included).
 */
const DEFAULT_PROMO_PRO_UNTIL_ISO = "2026-05-02T00:00:00.000Z";

function getExpectedPromoCode() {
  return String(process.env.CICADUS_PRODUCTHUNT_PROMO_CODE || DEFAULT_PROMO_CODE).trim();
}

function getRedeemDeadlineIso() {
  const env = process.env.CICADUS_PROMO_REDEEM_DEADLINE_ISO;
  return (env && String(env).trim()) || DEFAULT_REDEEM_DEADLINE_ISO;
}

function getPromoProUntilIso() {
  const env = process.env.CICADUS_PROMO_PRO_UNTIL_ISO;
  return (env && String(env).trim()) || DEFAULT_PROMO_PRO_UNTIL_ISO;
}

function normalizePromoInput(code) {
  return String(code || "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

function timingSafeEqualStrings(a, b) {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  if (x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}

export async function POST(request) {
  const billingRes = createBillingRes();
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const req = await attachBearerFromCookieSession(nextRequestToBillingReq(request, body));

  try {
    const actor = await verifySessionAndUpsertUser(req, billingRes);
    if (!actor.appUserId) {
      const res = NextResponse.json({ error: "Sign in to apply a promo code." }, { status: 401 });
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }

    const now = Date.now();
    const redeemBy = new Date(getRedeemDeadlineIso()).getTime();
    if (Number.isNaN(redeemBy) || now >= redeemBy) {
      const res = NextResponse.json(
        { error: "This promo code is no longer valid for new activations." },
        { status: 400 }
      );
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }

    const submitted = normalizePromoInput(body?.code);
    const expected = normalizePromoInput(getExpectedPromoCode());
    if (!submitted || !expected || !timingSafeEqualStrings(submitted, expected)) {
      const res = NextResponse.json({ error: "Invalid promo code." }, { status: 400 });
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }

    const proUntilIso = getPromoProUntilIso();
    const proUntilMs = new Date(proUntilIso).getTime();
    if (Number.isNaN(proUntilMs) || proUntilMs <= now) {
      const res = NextResponse.json(
        { error: "This promotion has ended." },
        { status: 400 }
      );
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }

    const supabase = getSupabaseAdmin();
    const { error: updateError } = await supabase
      .from("app_users")
      .update({ promo_pro_until: proUntilIso })
      .eq("id", actor.appUserId);

    if (updateError) {
      const res = NextResponse.json(
        { error: updateError.message || "Could not apply promo code." },
        { status: 500 }
      );
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }

    const res = NextResponse.json({
      ok: true,
      promoProUntil: proUntilIso,
      message: "Pro access is active for your account until the promotion ends.",
    });
    applyBillingCookiesToNextResponse(res, billingRes);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to redeem promo code." },
      { status: 500 }
    );
  }
}
