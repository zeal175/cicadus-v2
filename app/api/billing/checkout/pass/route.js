import { NextResponse } from "next/server";
import { getSupabaseAdmin, verifySessionAndUpsertUser, createDodoCheckout } from "@/lib/billing/billingCore.js";
import {
  nextRequestToBillingReq,
  attachBearerFromCookieSession,
  createBillingRes,
  applyBillingCookiesToNextResponse,
} from "@/lib/billing/requestAdapter.js";
import {
  getCountryCodeFromRequest,
  resolvePassProductId,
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

    const passCode = String(body.passCode || "").trim().toLowerCase();
    if (!passCode) {
      const res = NextResponse.json({ error: "passCode is required." }, { status: 400 });
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }

    const countryCode = getCountryCodeFromRequest(req);
    let dodoProductId = resolvePassProductId(passCode, countryCode);
    let passProductId = null;

    const supabase = getSupabaseAdmin();
    const { data: passProduct, error: passError } = await supabase
      .from("pass_products")
      .select("id, code, dodo_product_id, dodo_price_id, active")
      .eq("code", passCode)
      .eq("active", true)
      .maybeSingle();

    if (passError || !passProduct) {
      const res = NextResponse.json({ error: "Pass product not found." }, { status: 404 });
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }
    passProductId = passProduct.id;
    if (!dodoProductId) {
      dodoProductId = passProduct.dodo_product_id || passProduct.dodo_price_id || "";
    }
    if (!dodoProductId) {
      const res = NextResponse.json(
        { error: "Pass is not linked to a Dodo product yet." },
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
    const successUrl = `${base}?billing=success`;
    const cancelUrl = billingPricingCancelUrl(origin);

    const checkout = await createDodoCheckout({
      mode: "payment",
      email: actor.user?.email || undefined,
      successUrl,
      cancelUrl,
      productRef: dodoProductId,
      metadata: {
        app_user_id: actor.appUserId,
        purchase_type: "pass",
        pass_product_id: passProductId,
        pass_code: passProduct.code,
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
            resolvedProductId: dodoProductId,
            resolvedPassCode: passProduct.code,
          }
        : {}),
    });
    applyBillingCookiesToNextResponse(res, billingRes);
    return res;
  } catch (err) {
    console.error("pass checkout error:", err);
    const res = NextResponse.json(
      { error: err?.message || "Failed to create pass checkout." },
      { status: 500 }
    );
    applyBillingCookiesToNextResponse(res, billingRes);
    return res;
  }
}
