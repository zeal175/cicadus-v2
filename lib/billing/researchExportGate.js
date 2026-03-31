import { NextResponse } from "next/server";
import { isPremiumSubscriber } from "./billingCore.js";
import {
  nextRequestToBillingReq,
  attachBearerFromCookieSession,
  createBillingRes,
  applyBillingCookiesToNextResponse,
} from "./requestAdapter.js";

/**
 * Free users may copy in the UI; server-side file exports (CSV, Excel, DOCX, Zotero) require a subscription.
 * @returns {{ response: null, billingRes: object } | { response: import('next/server').NextResponse, billingRes: object }}
 */
export async function requirePremiumResearchFileExport(request) {
  const billingRes = createBillingRes();
  const billingReq = await attachBearerFromCookieSession(nextRequestToBillingReq(request));
  const { premium, actor } = await isPremiumSubscriber(billingReq, billingRes);
  if (premium) {
    return { response: null, billingRes };
  }
  const res = NextResponse.json(
    {
      error:
        "File exports are available on a paid plan. On the free plan, copy results from the app.",
      upgradeRequired: true,
      reason: actor?.appUserId ? "free_tier" : "guest",
    },
    { status: 403 }
  );
  applyBillingCookiesToNextResponse(res, billingRes);
  return { response: res, billingRes };
}
