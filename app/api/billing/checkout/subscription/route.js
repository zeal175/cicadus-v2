import { NextResponse } from "next/server";
import { verifySessionAndUpsertUser, createDodoCheckout } from "@/lib/billing/billingCore.js";
import {
  nextRequestToBillingReq,
  attachBearerFromCookieSession,
  createBillingRes,
  applyBillingCookiesToNextResponse,
} from "@/lib/billing/requestAdapter.js";
import {
  getCountryCodeFromRequest,
  resolveSubscriptionProductId,
  billingSuccessBaseUrl,
  billingPricingCancelUrl,
} from "@/lib/billing/checkoutUtils.js";

export const runtime = "nodejs";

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
      const res = NextResponse.json({ error: "Login required for checkout." }, { status: 401 });
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }

    const requestedPlan = String(body.plan || "").toLowerCase();
    const requestedCycle = String(body.billingCycle || "").toLowerCase();
    const subscriptionTier = requestedPlan === "pro" ? "pro" : "solo";
    const billingCycle = requestedCycle === "yearly" ? "yearly" : "monthly";
    const countryCode = getCountryCodeFromRequest(req);
    const productId = resolveSubscriptionProductId(subscriptionTier, countryCode);
    if (!productId) {
      const res = NextResponse.json(
        {
          error: `Missing Dodo product id for ${subscriptionTier} plan.`,
          hint:
            process.env.NODE_ENV === "development"
              ? "Set DODO_PRO_MONTHLY_PRODUCT_ID (or solo equivalent) in .env.local on disk, save the file, then restart next dev."
              : undefined,
        },
        { status: 400 }
      );
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }

    const origin =
      request.headers.get("origin") ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      request.nextUrl.origin;
    const base = billingSuccessBaseUrl(origin);
    const successUrl = `${base}?billing=success&billing_cycle=${billingCycle}&subscription_tier=${subscriptionTier}`;
    const cancelUrl = billingPricingCancelUrl(origin);

    const checkout = await createDodoCheckout({
      mode: "subscription",
      email: actor.user?.email || undefined,
      successUrl,
      cancelUrl,
      productRef: productId,
      metadata: {
        app_user_id: actor.appUserId,
        purchase_type: "subscription",
        billing_cycle: billingCycle,
        subscription_tier: subscriptionTier,
        billing_country: countryCode || "",
      },
      quantity: 1,
    });
    const debug = process.env.NODE_ENV !== "production";

    const res = NextResponse.json({
      success: true,
      checkoutUrl: checkout.checkoutUrl,
      provider: checkout.provider,
      ...(debug
        ? {
            resolvedCountry: countryCode || "US",
            resolvedProductId: productId,
          }
        : {}),
    });
    applyBillingCookiesToNextResponse(res, billingRes);
    return res;
  } catch (err) {
    console.error("subscription checkout error:", err);
    const res = NextResponse.json(
      { error: err?.message || "Failed to create subscription checkout." },
      { status: 500 }
    );
    applyBillingCookiesToNextResponse(res, billingRes);
    return res;
  }
}
