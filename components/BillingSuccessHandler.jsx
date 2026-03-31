"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";

/**
 * After Dodo checkout, the user returns with `?billing=success&subscription_id=…&subscription_tier=…`.
 * Webhooks may not reach localhost; this syncs subscription into `app_users` via POST /api/billing/confirm.
 */
export function BillingSuccessHandler() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    if (searchParams.get("billing") !== "success") return;

    const subscriptionId = searchParams.get("subscription_id") || searchParams.get("subscriptionId");
    const subscriptionTier =
      searchParams.get("subscription_tier") || searchParams.get("subscriptionTier");
    if (!subscriptionId && !subscriptionTier) return;

    ran.current = true;

    const body = {
      status: searchParams.get("status") || "active",
      subscription_id: subscriptionId || undefined,
      subscription_tier: subscriptionTier || undefined,
      billing_cycle: searchParams.get("billing_cycle") || searchParams.get("billingCycle") || undefined,
      email: searchParams.get("email") || undefined,
    };

    (async () => {
      try {
        const res = await fetch("/api/billing/confirm", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          console.error("[billing] confirm failed:", res.status, data);
          ran.current = false;
          return;
        }
        window.dispatchEvent(new CustomEvent("cicadus-billing-updated"));
        router.replace(pathname || "/");
      } catch (e) {
        console.error("[billing] confirm error:", e);
        ran.current = false;
      }
    })();
  }, [router, pathname, searchParams]);

  return null;
}
