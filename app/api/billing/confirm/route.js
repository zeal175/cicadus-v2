import { NextResponse } from "next/server";
import { getSupabaseAdmin, verifySessionAndUpsertUser } from "@/lib/billing/billingCore.js";
import {
  nextRequestToBillingReq,
  attachBearerFromCookieSession,
  createBillingRes,
  applyBillingCookiesToNextResponse,
} from "@/lib/billing/requestAdapter.js";
import {
  cryptoEventId,
  normalizeSubscriptionStatus,
  isSubscriptionActiveStatus,
  resolveSubscriptionTierFromEvent,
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
      const res = NextResponse.json(
        { error: "Login required to confirm billing state." },
        { status: 401 }
      );
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }

    const normalizedStatus = normalizeSubscriptionStatus(body.status || "active");
    const subscribed = isSubscriptionActiveStatus(normalizedStatus);
    const tier = resolveSubscriptionTierFromEvent({
      productId: body.product_id || body.productId || null,
      priceId: body.price_id || body.priceId || null,
      metadata: {
        billing_cycle: body.billing_cycle || body.billingCycle || null,
        subscription_tier: body.subscription_tier || body.subscriptionTier || null,
      },
      payload: body || {},
    });

    const rawNextPayment =
      body.next_payment_at || body.current_period_end || body.renews_at || null;
    const parsedNextPayment = rawNextPayment ? new Date(rawNextPayment) : null;
    let nextPaymentAt =
      parsedNextPayment && !Number.isNaN(parsedNextPayment.getTime())
        ? parsedNextPayment.toISOString()
        : null;
    if (!nextPaymentAt && subscribed) {
      const cycle = String(body.billing_cycle || body.billingCycle || "").toLowerCase();
      const inferred = new Date();
      if (cycle === "yearly" || cycle === "annual") {
        inferred.setFullYear(inferred.getFullYear() + 1);
      } else {
        inferred.setMonth(inferred.getMonth() + 1);
      }
      nextPaymentAt = inferred.toISOString();
    }

    const supabase = getSupabaseAdmin();
    await supabase
      .from("app_users")
      .update({
        is_subscribed: subscribed,
        subscription_tier: subscribed ? tier : "",
        next_payment_at: subscribed ? nextPaymentAt : null,
        account_plan: subscribed ? "pro" : "free",
      })
      .eq("id", actor.appUserId);

    await supabase.from("billing_webhook_events").insert({
      provider: "app",
      event_id: cryptoEventId(),
      event_type: "billing.confirm_return",
      livemode: process.env.NODE_ENV === "production",
      payload: {
        app_user_id: actor.appUserId,
        subscription_id: body.subscription_id || body.subscriptionId || null,
        status: normalizedStatus,
        tier,
        next_payment_at: nextPaymentAt,
      },
      processed_at: new Date().toISOString(),
    });

    const res = NextResponse.json({
      success: true,
      subscribed,
      subscriptionTier: subscribed ? tier : "",
      nextPaymentAt: subscribed ? nextPaymentAt : null,
    });
    applyBillingCookiesToNextResponse(res, billingRes);
    return res;
  } catch (err) {
    console.error("billing confirm error:", err);
    const res = NextResponse.json(
      { error: err?.message || "Failed to confirm billing state." },
      { status: 500 }
    );
    applyBillingCookiesToNextResponse(res, billingRes);
    return res;
  }
}
