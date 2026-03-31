import { NextResponse } from "next/server";
import { getSupabaseAdmin, verifySessionAndUpsertUser } from "@/lib/billing/billingCore.js";
import {
  nextRequestToBillingReq,
  attachBearerFromCookieSession,
  createBillingRes,
  applyBillingCookiesToNextResponse,
} from "@/lib/billing/requestAdapter.js";
import { cryptoEventId } from "@/lib/billing/checkoutUtils.js";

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
    const supabase = getSupabaseAdmin();
    const eventName = String(body.eventName || "").trim();
    const payload = body.payload || {};

    if (!eventName) {
      const res = NextResponse.json({ error: "eventName is required." }, { status: 400 });
      applyBillingCookiesToNextResponse(res, billingRes);
      return res;
    }

    await supabase.from("billing_webhook_events").insert({
      provider: "app",
      event_id: cryptoEventId(),
      event_type: eventName,
      livemode: process.env.NODE_ENV === "production",
      payload: {
        actor_user_id: actor.appUserId || null,
        actor_is_guest: actor.isGuest,
        ...payload,
      },
      processed_at: new Date().toISOString(),
    });

    const res = NextResponse.json({ success: true });
    applyBillingCookiesToNextResponse(res, billingRes);
    return res;
  } catch (err) {
    const res = NextResponse.json(
      { error: err?.message || "failed to record event" },
      { status: 500 }
    );
    applyBillingCookiesToNextResponse(res, billingRes);
    return res;
  }
}
