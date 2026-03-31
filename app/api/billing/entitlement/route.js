import { NextResponse } from "next/server";
import { getEntitlementSummary } from "@/lib/billing/billingCore.js";
import {
  nextRequestToBillingReq,
  attachBearerFromCookieSession,
  createBillingRes,
  applyBillingCookiesToNextResponse,
} from "@/lib/billing/requestAdapter.js";

export const runtime = "nodejs";

export async function GET(request) {
  const billingRes = createBillingRes();
  const req = await attachBearerFromCookieSession(nextRequestToBillingReq(request));
  try {
    const summary = await getEntitlementSummary(req, billingRes);
    const res = NextResponse.json(summary);
    applyBillingCookiesToNextResponse(res, billingRes);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to load entitlement" },
      { status: 500 }
    );
  }
}
