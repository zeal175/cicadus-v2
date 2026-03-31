/**
 * Dev-only UI override for sidebar plan labels.
 *
 * - **live**: Labels and client guards follow GET /api/billing/entitlement (real quotas, same as production).
 * - **free** | **pro**: Only changes the sidebar “plan” label; the server still enforces real limits unless you use mocks.
 */

export const DEV_BILLING_MODE_KEY = "cicadus_dev_billing_mode";

/** @returns {"live" | "free" | "pro"} */
export function readDevBillingMode() {
  if (typeof window === "undefined") return "live";
  try {
    const v = localStorage.getItem(DEV_BILLING_MODE_KEY);
    if (v === "free" || v === "pro" || v === "live") return v;
  } catch {
    /* ignore */
  }
  return "live";
}

/** @param {"live" | "free" | "pro"} mode */
export function writeDevBillingMode(mode) {
  try {
    localStorage.setItem(DEV_BILLING_MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}
