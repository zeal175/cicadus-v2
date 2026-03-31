import crypto from "crypto";

export function cryptoEventId() {
  return `app_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizePaymentStatus(status) {
  const value = String(status || "").toLowerCase();
  if (value.includes("succeed") || value === "paid") return "succeeded";
  if (value.includes("fail")) return "failed";
  if (value.includes("refund")) return "refunded";
  if (value.includes("cancel")) return "canceled";
  if (value.includes("process")) return "processing";
  return "requires_payment_method";
}

export function normalizeSubscriptionStatus(status) {
  const value = String(status || "").toLowerCase();
  if (
    [
      "trialing",
      "active",
      "past_due",
      "paused",
      "canceled",
      "unpaid",
      "incomplete",
      "incomplete_expired",
    ].includes(value)
  ) {
    return value;
  }
  if (value.includes("trial")) return "trialing";
  if (value.includes("active")) return "active";
  if (value.includes("pause")) return "paused";
  if (value.includes("cancel")) return "canceled";
  if (value.includes("due")) return "past_due";
  if (value.includes("unpaid")) return "unpaid";
  if (value.includes("expire")) return "incomplete_expired";
  return "incomplete";
}

export function isSubscriptionActiveStatus(status) {
  return status === "active" || status === "trialing";
}

export function resolveSubscriptionTierFromEvent({ productId, priceId, metadata, payload }) {
  const soloRefs = [
    process.env.DODO_SOLO_MONTHLY_PRODUCT_ID,
    process.env.DODO_SOLO_MONTHLY_PRICE_ID,
    process.env.DODO_SOLO_MONTHLY_PRODUCT_ID_IN,
    process.env.DODO_SOLO_MONTHLY_PRICE_ID_IN,
  ]
    .map((v) => String(v || "").trim())
    .filter(Boolean);
  const proRefs = [
    process.env.DODO_PRO_MONTHLY_PRODUCT_ID,
    process.env.DODO_PRO_MONTHLY_PRICE_ID,
    process.env.DODO_PRO_MONTHLY_PRODUCT_ID_IN,
    process.env.DODO_PRO_MONTHLY_PRICE_ID_IN,
  ]
    .map((v) => String(v || "").trim())
    .filter(Boolean);

  if (soloRefs.some((ref) => ref === productId || ref === priceId)) return "solo";
  if (proRefs.some((ref) => ref === productId || ref === priceId)) return "pro";

  const tier = String(metadata?.subscription_tier || "").toLowerCase();
  if (tier === "solo" || tier === "pro") return tier;

  const cycle = String(metadata?.billing_cycle || "").toLowerCase();
  if (cycle.includes("month")) return "solo";
  if (cycle.includes("year") || cycle.includes("annual")) return "pro";

  const raw = JSON.stringify(payload || {}).toLowerCase();
  if (raw.includes("monthly") || raw.includes("solo")) return "solo";
  return "pro";
}

/** Trims env values — trailing spaces in .env lines break Dodo id resolution. */
function envId(...keys) {
  for (const k of keys) {
    const v = String(process.env[k] || "").trim();
    if (v) return v;
  }
  return "";
}

export function getCountryCodeFromRequest(req) {
  const fromBody = String(req.body?.billingCountry || req.body?.country || "")
    .trim()
    .toUpperCase();
  if (fromBody) return fromBody;

  const candidates = [
    req.headers["cf-ipcountry"],
    req.headers["x-country-code"],
    req.headers["x-vercel-ip-country"],
    req.headers["x-appengine-country"],
  ];
  for (const value of candidates) {
    const code = String(value || "")
      .trim()
      .toUpperCase();
    if (code && code !== "XX" && code !== "ZZ") {
      return code;
    }
  }
  return "";
}

export function resolveSubscriptionProductId(subscriptionTier, countryCode = "") {
  const isIndia = String(countryCode || "").toUpperCase() === "IN";
  if (subscriptionTier === "pro") {
    if (isIndia) {
      return envId(
        "DODO_PRO_MONTHLY_PRODUCT_ID_IN",
        "DODO_PRO_MONTHLY_PRICE_ID_IN",
        "DODO_PRO_MONTHLY_PRODUCT_ID",
        "DODO_PRO_MONTHLY_PRICE_ID"
      );
    }
    return envId("DODO_PRO_MONTHLY_PRODUCT_ID", "DODO_PRO_MONTHLY_PRICE_ID");
  }
  if (isIndia) {
    return envId(
      "DODO_SOLO_MONTHLY_PRODUCT_ID_IN",
      "DODO_SOLO_MONTHLY_PRICE_ID_IN",
      "DODO_SOLO_MONTHLY_PRODUCT_ID",
      "DODO_SOLO_MONTHLY_PRICE_ID"
    );
  }
  return envId("DODO_SOLO_MONTHLY_PRODUCT_ID", "DODO_SOLO_MONTHLY_PRICE_ID");
}

export function resolvePassProductId(passCode, countryCode = "") {
  const code = String(passCode || "").toLowerCase();
  const isIndia = String(countryCode || "").toUpperCase() === "IN";
  const refs = {
    "day-pass": {
      global: envId("DODO_PASS_DAY_PRODUCT_ID", "DODO_PASS_DAY_PRICE_ID"),
      india: envId("DODO_PASS_DAY_PRODUCT_ID_IN", "DODO_PASS_DAY_PRICE_ID_IN"),
    },
    "week-pass": {
      global: envId("DODO_PASS_WEEK_PRODUCT_ID", "DODO_PASS_WEEK_PRICE_ID"),
      india: envId("DODO_PASS_WEEK_PRODUCT_ID_IN", "DODO_PASS_WEEK_PRICE_ID_IN"),
    },
    "project-pass": {
      global: envId("DODO_PASS_PROJECT_PRODUCT_ID", "DODO_PASS_PROJECT_PRICE_ID"),
      india: envId(
        "DODO_PASS_PROJECT_PRODUCT_ID_IN",
        "DODO_PASS_PROJECT_PRICE_ID_IN"
      ),
    },
    "credit-pack": {
      global: envId(
        "DODO_PASS_CREDIT_PACK_PRODUCT_ID",
        "DODO_PASS_CREDIT_PACK_PRICE_ID"
      ),
      india: envId(
        "DODO_PASS_CREDIT_PACK_PRODUCT_ID_IN",
        "DODO_PASS_CREDIT_PACK_PRICE_ID_IN"
      ),
    },
  };
  const target = refs[code];
  if (!target) return "";
  return (isIndia && target.india ? target.india : target.global) || "";
}

export function extractPeriodStart(dataObject) {
  return (
    dataObject.current_period_start ||
    dataObject.period_start ||
    dataObject.period?.start ||
    dataObject.billing_period_start ||
    dataObject.subscription_period_start ||
    null
  );
}

export function extractPeriodEnd(dataObject) {
  return (
    dataObject.current_period_end ||
    dataObject.period_end ||
    dataObject.period?.end ||
    dataObject.renewal_date ||
    dataObject.next_billing_at ||
    dataObject.billing_period_end ||
    dataObject.subscription_period_end ||
    null
  );
}

/**
 * App base path after checkout (Cicadus home is `/`, DocWriter was `/app`).
 */
export function billingSuccessBaseUrl(origin) {
  const base = (process.env.NEXT_PUBLIC_BILLING_SUCCESS_BASE || "").replace(/\/$/, "");
  if (base.startsWith("http")) return base;
  const o = origin.replace(/\/$/, "");
  if (base) return `${o}${base.startsWith("/") ? base : `/${base}`}`;
  return o;
}

export function billingPricingCancelUrl(origin) {
  const pricing = process.env.NEXT_PUBLIC_PRICING_URL;
  if (pricing) return `${pricing.replace(/\/$/, "")}?billing=cancelled`;
  return `${origin.replace(/\/$/, "")}/pricing?billing=cancelled`;
}
