import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const ANON_COOKIE_NAME = "dw_anon";
const ANON_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

let supabaseAdmin = null;
let dodoClientPromise = null;

export function getSupabaseAdmin() {
  if (supabaseAdmin) return supabaseAdmin;

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY are required for billing."
    );
  }

  supabaseAdmin = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return supabaseAdmin;
}

function parseCookies(req) {
  const source = req.headers.cookie || "";
  return source.split(";").reduce((acc, pair) => {
    const [rawKey, ...rawValue] = pair.trim().split("=");
    if (!rawKey) return acc;
    acc[rawKey] = decodeURIComponent(rawValue.join("=") || "");
    return acc;
  }, {});
}

function setCookie(res, name, value, options = {}) {
  if (res?._billingCookies) {
    res._billingCookies.push({ name, value, options });
    return;
  }
  if (typeof res?.setHeader === "function") {
    const parts = [`${name}=${encodeURIComponent(value)}`];
    if (options.maxAge) parts.push(`Max-Age=${options.maxAge}`);
    parts.push(`Path=${options.path || "/"}`);
    if (options.httpOnly !== false) parts.push("HttpOnly");
    if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
    if (options.secure) parts.push("Secure");
    const serialized = parts.join("; ");
    const current = res.getHeader("Set-Cookie");
    if (!current) {
      res.setHeader("Set-Cookie", serialized);
      return;
    }
    if (Array.isArray(current)) {
      res.setHeader("Set-Cookie", [...current, serialized]);
      return;
    }
    res.setHeader("Set-Cookie", [current, serialized]);
  }
}

function getAuthorizationToken(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token || null;
}

export function ensureAnonymousKey(req, res) {
  const cookies = parseCookies(req);
  let anonKey = cookies[ANON_COOKIE_NAME];
  if (anonKey) return anonKey;

  anonKey = crypto.randomUUID();
  setCookie(res, ANON_COOKIE_NAME, anonKey, {
    maxAge: ANON_COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: "Lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  return anonKey;
}

export async function verifySessionAndUpsertUser(req, res) {
  const supabase = getSupabaseAdmin();
  const token = getAuthorizationToken(req);
  if (!token) {
    return {
      user: null,
      appUserId: null,
      anonymousKey: ensureAnonymousKey(req, res),
      isGuest: true,
    };
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData?.user?.id) {
    return {
      user: null,
      appUserId: null,
      anonymousKey: ensureAnonymousKey(req, res),
      isGuest: true,
    };
  }

  const authUser = authData.user;
  const email = authUser.email || null;
  const fullName =
    authUser.user_metadata?.full_name ||
    authUser.user_metadata?.name ||
    authUser.user_metadata?.given_name ||
    null;

  const { data: appUser, error: upsertError } = await supabase
    .from("app_users")
    .upsert(
      {
        auth_user_id: authUser.id,
        email,
        full_name: fullName,
      },
      { onConflict: "auth_user_id" }
    )
    .select("id, auth_user_id, email")
    .single();

  if (upsertError || !appUser?.id) {
    throw new Error(`Failed to map auth user: ${upsertError?.message || "unknown error"}`);
  }

  const anonKey = parseCookies(req)[ANON_COOKIE_NAME];
  if (anonKey) {
    await supabase
      .from("anonymous_generation_usage")
      .update({ converted_user_id: appUser.id })
      .eq("anonymous_key", anonKey)
      .is("converted_user_id", null);
  }

  return {
    user: authUser,
    appUserId: appUser.id,
    anonymousKey: anonKey || null,
    isGuest: false,
  };
}

/** Free tier: rolling last-6-hours window for research vs citation-tree jobs (server-clock). */
const RESEARCH_CAP_ENV = Number(process.env.FREE_TIER_RESEARCH_CAP);
export const FREE_TIER_RESEARCH_PER_UTC_DAY =
  Number.isFinite(RESEARCH_CAP_ENV) && RESEARCH_CAP_ENV >= 1
    ? Math.min(50, Math.floor(RESEARCH_CAP_ENV))
    : 2;
export const FREE_TIER_CITATION_TREE_PER_UTC_DAY = 2;
export const FREE_TIER_WINDOW_HOURS = 6;
const FREE_TIER_WINDOW_MS = FREE_TIER_WINDOW_HOURS * 60 * 60 * 1000;
/** Legacy combined daily cap when usage_kind is not set (backward compatibility). */
const FREE_TIER_LEGACY_COMBINED_PER_UTC_DAY = 4;

/** Inclusive lower bound for counting freemium uses: now − 6h (rolling). */
export function getFreemiumRollingWindowStartIso(now = new Date()) {
  return new Date(now.getTime() - FREE_TIER_WINDOW_MS).toISOString();
}

/**
 * Most recent successful freemium use in the rolling window (lastUse for +6h cooldown).
 */
async function latestFreemiumUseCreatedAt(supabase, appUserId, usageKind, windowStartIso) {
  const { data } = await supabase
    .from("generation_usage_events")
    .select("created_at")
    .eq("user_id", appUserId)
    .eq("access_mode", "freemium")
    .eq("allowed", true)
    .eq("usage_kind", usageKind)
    .gte("created_at", windowStartIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.created_at || null;
}

/**
 * Next instant the rolling window can recover a slot: last free use in window + 6h (or now+6h if unknown).
 */
async function nextFreemiumSlotOpensAtIso(supabase, appUserId, usageKind, windowStartIso, now = new Date()) {
  const lastUse = await latestFreemiumUseCreatedAt(supabase, appUserId, usageKind, windowStartIso);
  if (!lastUse) {
    return new Date(now.getTime() + FREE_TIER_WINDOW_MS).toISOString();
  }
  return new Date(new Date(lastUse).getTime() + FREE_TIER_WINDOW_MS).toISOString();
}

/**
 * Prefer edge-provided timezone (Cloudflare / Vercel), then optional client hint header.
 * Used only for display strings; quota math uses UTC instants from the server clock.
 */
export function inferTimeZoneFromReq(req) {
  const h = req?.headers || {};
  const pick = (k) => {
    const v = h[k];
    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  return pick("cf-timezone") || pick("x-vercel-ip-timezone") || pick("x-timezone");
}

/**
 * @param {string | null | undefined} resetIso
 * @param {string | null | undefined} ianaTimeZone
 */
export function formatQuotaResetLocal(resetIso, ianaTimeZone) {
  if (!resetIso) return { localLabel: "" };
  const d = new Date(resetIso);
  if (Number.isNaN(d.getTime())) return { localLabel: "" };
  try {
    const base = { hour: "numeric", minute: "2-digit", hour12: true };
    if (ianaTimeZone) {
      const clock = new Intl.DateTimeFormat("en-US", { ...base, timeZone: ianaTimeZone }).format(d);
      return { localLabel: clock };
    }
  } catch {
    /* invalid IANA */
  }
  const clock = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
  return { localLabel: clock };
}

function attachResetAtLocal(decision, req) {
  if (!decision?.resetAt) return;
  const tz = inferTimeZoneFromReq(req);
  const { localLabel } = formatQuotaResetLocal(decision.resetAt, tz);
  if (localLabel) decision.resetAtLocal = localLabel;
}

/** Structured server log for ops/debugging (search logs for `[billing]`). */
function logBillingDecision(payload) {
  try {
    console.log("[billing]", JSON.stringify({ ts: new Date().toISOString(), ...payload }));
  } catch {
    /* ignore */
  }
}

/**
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @param {string} appUserId
 */
async function loadSubscriptionContext(supabase, appUserId) {
  const { data: appUser } = await supabase
    .from("app_users")
    .select("is_subscribed, subscription_tier, next_payment_at, promo_pro_until")
    .eq("id", appUserId)
    .maybeSingle();
  const { data: subRows } = await supabase
    .from("billing_subscriptions")
    .select("status, current_period_start, current_period_end, dodo_price_id, raw_payload")
    .eq("user_id", appUserId)
    .in("status", ["active", "trialing"])
    .order("updated_at", { ascending: false })
    .limit(1);
  const activeSub = subRows?.[0] || null;
  const ent = resolveSubscriptionEntitlement(appUser, activeSub);
  return {
    appUser,
    activeSub,
    subscriptionTier: ent.subscriptionTier,
    isSubscribed: ent.isSubscribed,
    promoProActive: ent.promoProActive,
    promoProUntil: ent.promoProUntil,
  };
}

/**
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @param {string} appUserId
 * @param {string} windowStartIso
 * @param {"research"|"citation_tree"} usageKind
 */
async function countFreemiumUsageByKind(supabase, appUserId, windowStartIso, usageKind) {
  const { data: rows } = await supabase
    .from("generation_usage_events")
    .select("docs_requested")
    .eq("user_id", appUserId)
    .eq("access_mode", "freemium")
    .eq("allowed", true)
    .eq("usage_kind", usageKind)
    .gte("created_at", windowStartIso);
  return (rows || []).reduce((sum, row) => sum + Number(row.docs_requested || 0), 0);
}

/**
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @param {string} appUserId
 * @param {string} windowStartIso
 */
async function countLegacyFreemiumUsage(supabase, appUserId, windowStartIso) {
  const { data: rows } = await supabase
    .from("generation_usage_events")
    .select("docs_requested")
    .eq("user_id", appUserId)
    .eq("access_mode", "freemium")
    .eq("allowed", true)
    .gte("created_at", windowStartIso);
  return (rows || []).reduce((sum, row) => sum + Number(row.docs_requested || 0), 0);
}

/**
 * Premium = active subscription (solo/pro), or pass / doc-pack balance (paid one-off).
 * Used for gating file exports (CSV, Excel, DOCX, Zotero); free users use copy in-app only.
 */
export async function isPremiumSubscriber(req, res) {
  const supabase = getSupabaseAdmin();
  const actor = await verifySessionAndUpsertUser(req, res);
  if (!actor.appUserId) {
    return { premium: false, actor, reason: "guest" };
  }
  const ctx = await loadSubscriptionContext(supabase, actor.appUserId);
  if (ctx.isSubscribed) {
    return { premium: true, actor, ...ctx, reason: "subscription" };
  }
  const { data: ent } = await supabase
    .from("user_entitlements")
    .select("pass_docs_balance")
    .eq("user_id", actor.appUserId)
    .maybeSingle();
  const passBalance = ent?.pass_docs_balance ?? 0;
  if (passBalance > 0) {
    return { premium: true, actor, ...ctx, reason: "pass_balance" };
  }
  return { premium: false, actor, ...ctx, reason: "free_tier" };
}

/**
 * @param {string} [usageKind] "research" | "citation_tree" — required for /api/citation-jobs billable work
 */
export async function consumeGenerationCredit(req, res, docsRequested, usageKind = null) {
  const supabase = getSupabaseAdmin();
  const actor = await verifySessionAndUpsertUser(req, res);
  const anonymousKey = actor.appUserId ? actor.anonymousKey : ensureAnonymousKey(req, res);
  const requested = Number(docsRequested || 0);

  if (!Number.isInteger(requested) || requested <= 0) {
    const decision = {
      allowed: false,
      accessMode: "denied",
      reason: "invalid_docs_requested",
      remainingFreeDocs: 0,
      remainingPassDocs: 0,
      zipDownloadAllowed: false,
    };
    logBillingDecision({ path: "invalid_docs", usageKind, requested, decision });
    return { actor, decision };
  }

  if (!actor.appUserId) {
    const guestDecision = await consumeGuestGenerationCredit(supabase, anonymousKey, requested);
    attachResetAtLocal(guestDecision, req);
    logBillingDecision({
      path: "guest",
      usageKind,
      requested,
      decision: guestDecision,
    });
    return {
      actor,
      decision: guestDecision,
    };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const dailyWindow = getCurrentDailyWindow(now);
  const isRollingFreemium = usageKind === "research" || usageKind === "citation_tree";
  const windowStartIso = isRollingFreemium
    ? getFreemiumRollingWindowStartIso(now)
    : dailyWindow.windowStartIso;
  const legacyWindowEndIso = dailyWindow.windowEndIso;
  const { appUser, activeSub, subscriptionTier, isSubscribed } = await loadSubscriptionContext(
    supabase,
    actor.appUserId
  );

  if (isSubscribed) {
    const included = subscriptionTier === "pro" ? 600 : subscriptionTier === "solo" ? 100 : 0;
    const fallbackCycleStart = new Date();
    fallbackCycleStart.setUTCDate(1);
    fallbackCycleStart.setUTCHours(0, 0, 0, 0);
    const cycleStart = activeSub?.current_period_start || fallbackCycleStart.toISOString();
    const { data: subUsageRows } = await supabase
      .from("generation_usage_events")
      .select("docs_requested")
      .eq("user_id", actor.appUserId)
      .eq("access_mode", "subscription")
      .eq("allowed", true)
      .gte("created_at", cycleStart);
    const used = (subUsageRows || []).reduce((sum, row) => sum + Number(row.docs_requested || 0), 0);
    const remainingIncluded = Math.max(included - used, 0);

    if (requested <= remainingIncluded) {
      await supabase.from("generation_usage_events").insert({
        user_id: actor.appUserId,
        anonymous_key: actor.anonymousKey || null,
        docs_requested: requested,
        access_mode: "subscription",
        allowed: true,
        reason: "subscription_quota_ok",
        usage_kind: usageKind || null,
      });
      const decision = {
        allowed: true,
        accessMode: "subscription",
        reason: "ok",
        remainingFreeDocs: 0,
        remainingPassDocs: null,
        zipDownloadAllowed: true,
      };
      logBillingDecision({
        path: "subscription_ok",
        usageKind,
        requested,
        subscriptionCreditsRemaining: remainingIncluded - requested,
        decision,
      });
      return { actor, decision };
    }

    const passDecision = await tryConsumePassCredits(supabase, actor.appUserId, actor.anonymousKey, requested);
    if (passDecision.allowed) {
      logBillingDecision({
        path: "subscription_pass_topup",
        usageKind,
        requested,
        decision: passDecision,
      });
      return { actor, decision: passDecision };
    }

    await supabase.from("generation_usage_events").insert({
      user_id: actor.appUserId,
      anonymous_key: actor.anonymousKey || null,
      docs_requested: requested,
      access_mode: "denied",
      allowed: false,
      reason: "subscription_credits_exhausted_buy_topup",
      usage_kind: usageKind || null,
    });
    const decision = {
      allowed: false,
      accessMode: "denied",
      reason: "subscription_credits_exhausted_buy_topup",
      remainingFreeDocs: 0,
      remainingPassDocs: passDecision.remainingPassDocs || 0,
      resetAt: appUser?.next_payment_at || activeSub?.current_period_end || null,
      zipDownloadAllowed: false,
    };
    attachResetAtLocal(decision, req);
    logBillingDecision({ path: "subscription_exhausted", usageKind, requested, decision });
    return { actor, decision };
  }

  let remainingFree = 0;
  let freemiumReasonOk = "daily_free_quota_ok";

  if (usageKind === "research" || usageKind === "citation_tree") {
    const cap =
      usageKind === "research"
        ? FREE_TIER_RESEARCH_PER_UTC_DAY
        : FREE_TIER_CITATION_TREE_PER_UTC_DAY;
    const usedKind = await countFreemiumUsageByKind(
      supabase,
      actor.appUserId,
      windowStartIso,
      usageKind
    );
    remainingFree = Math.max(cap - usedKind, 0);
    freemiumReasonOk =
      usageKind === "research" ? "daily_free_research_ok" : "daily_free_citation_tree_ok";
  } else {
    const anonUsage = await getAnonymousWindowUsage(supabase, anonymousKey, windowStartIso, nowIso);
    const anonUsedInWindow = anonUsage.docsGenerated;
    const freeUsedLegacy = await countLegacyFreemiumUsage(supabase, actor.appUserId, windowStartIso);
    const totalUsed = anonUsedInWindow + freeUsedLegacy;
    remainingFree = Math.max(FREE_TIER_LEGACY_COMBINED_PER_UTC_DAY - totalUsed, 0);
  }

  if (requested <= remainingFree) {
    await supabase.from("generation_usage_events").insert({
      user_id: actor.appUserId,
      anonymous_key: actor.anonymousKey || null,
      docs_requested: requested,
      access_mode: "freemium",
      allowed: true,
      reason: freemiumReasonOk,
      usage_kind: usageKind || null,
    });
    const resetAtForUi = isRollingFreemium
      ? await nextFreemiumSlotOpensAtIso(supabase, actor.appUserId, usageKind, windowStartIso, now)
      : legacyWindowEndIso;
    const decision = {
      allowed: true,
      accessMode: "freemium",
      reason: "ok",
      remainingFreeDocs: Math.max(remainingFree - requested, 0),
      remainingPassDocs: 0,
      resetAt: resetAtForUi,
      zipDownloadAllowed: false,
    };
    attachResetAtLocal(decision, req);
    logBillingDecision({
      path: "free_tier_ok",
      usageKind,
      requested,
      remainingBefore: remainingFree,
      decision,
    });
    return { actor, decision };
  }

  const passDecision = await tryConsumePassCredits(supabase, actor.appUserId, actor.anonymousKey, requested);
  if (passDecision.allowed) {
    logBillingDecision({
      path: "free_tier_pass_topup",
      usageKind,
      requested,
      remainingFreeBeforePass: remainingFree,
      decision: passDecision,
    });
    return { actor, decision: passDecision };
  }

  const resetAtDenied = isRollingFreemium
    ? await nextFreemiumSlotOpensAtIso(supabase, actor.appUserId, usageKind, windowStartIso, now)
    : legacyWindowEndIso;

  await supabase.from("generation_usage_events").insert({
    user_id: actor.appUserId,
    anonymous_key: actor.anonymousKey || null,
    docs_requested: requested,
    access_mode: "denied",
    allowed: false,
    reason:
      usageKind === "research" || usageKind === "citation_tree"
        ? "daily_free_tier_exhausted_buy_pass"
        : "daily_free_quota_exhausted_buy_pass",
    usage_kind: usageKind || null,
  });
  const decision = {
    allowed: false,
    accessMode: "denied",
    reason:
      usageKind === "research" || usageKind === "citation_tree"
        ? "daily_free_tier_exhausted_buy_pass"
        : "daily_free_quota_exhausted_buy_pass",
    remainingFreeDocs: remainingFree,
    remainingPassDocs: passDecision.remainingPassDocs || 0,
    resetAt: resetAtDenied,
    zipDownloadAllowed: false,
  };
  attachResetAtLocal(decision, req);
  logBillingDecision({
    path: "free_tier_denied",
    usageKind,
    requested,
    remainingFreeBeforeDeny: remainingFree,
    decision,
  });
  return { actor, decision };
}

async function tryConsumePassCredits(supabase, appUserId, anonymousKey, requestedDocs) {
  const { data, error } = await supabase.rpc("consume_pass_credits", {
    p_user_id: appUserId,
    p_docs_requested: requestedDocs,
  });
  if (error) {
    throw new Error(`Failed to consume pass credits: ${error.message}`);
  }
  const row = Array.isArray(data) ? data[0] : null;
  if (row?.consumed) {
    await supabase.from("generation_usage_events").insert({
      user_id: appUserId,
      anonymous_key: anonymousKey || null,
      docs_requested: requestedDocs,
      access_mode: "pass",
      allowed: true,
      reason: "pass_balance_ok",
    });
    return {
      allowed: true,
      accessMode: "pass",
      reason: "ok",
      remainingFreeDocs: 0,
      remainingPassDocs: Number(row.remaining_pass_docs || 0),
      zipDownloadAllowed: true,
    };
  }
  return {
    allowed: false,
    accessMode: "denied",
    reason: "no_quota_buy_pass_or_subscribe",
    remainingFreeDocs: 0,
    remainingPassDocs: Number(row?.remaining_pass_docs || 0),
    zipDownloadAllowed: false,
  };
}

async function consumeGuestGenerationCredit(supabase, anonymousKey, docsRequested) {
  const requested = Number(docsRequested || 0);
  const guestLimit = 2;
  if (!anonymousKey) {
    return {
      allowed: false,
      accessMode: "denied",
      reason: "missing_anonymous_key",
      remainingFreeDocs: 0,
      remainingPassDocs: 0,
      zipDownloadAllowed: false,
    };
  }
  if (!Number.isInteger(requested) || requested <= 0) {
    return {
      allowed: false,
      accessMode: "denied",
      reason: "invalid_docs_requested",
      remainingFreeDocs: 0,
      remainingPassDocs: 0,
      zipDownloadAllowed: false,
    };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const { windowStartIso, windowEndIso } = getCurrentDailyWindow(now);
  const anonUsage = await getAnonymousWindowUsage(supabase, anonymousKey, windowStartIso, nowIso);
  const alreadyUsed = anonUsage.docsGenerated;
  const remaining = Math.max(guestLimit - alreadyUsed, 0);
  if (requested > remaining) {
    await supabase.from("generation_usage_events").insert({
      user_id: null,
      anonymous_key: anonymousKey,
      docs_requested: requested,
      access_mode: "denied",
      allowed: false,
      reason: "guest_quota_exceeded_login_required",
    });
    return {
      allowed: false,
      accessMode: "denied",
      reason: "guest_quota_exceeded_login_required",
      remainingFreeDocs: remaining,
      remainingPassDocs: 0,
      resetAt: windowEndIso,
      zipDownloadAllowed: false,
    };
  }

  const nextUsed = alreadyUsed + requested;
  await supabase
    .from("anonymous_generation_usage")
    .update({
      docs_generated: nextUsed,
      last_used_at: nowIso,
    })
    .eq("anonymous_key", anonymousKey);

  await supabase.from("generation_usage_events").insert({
    user_id: null,
    anonymous_key: anonymousKey,
    docs_requested: requested,
    access_mode: "guest_free",
    allowed: true,
    reason: "guest_quota_ok",
  });

  return {
    allowed: true,
    accessMode: "guest_free",
    reason: "ok",
    remainingFreeDocs: Math.max(guestLimit - nextUsed, 0),
    remainingPassDocs: 0,
    resetAt: windowEndIso,
    zipDownloadAllowed: false,
  };
}

function getCurrentDailyWindow(now = new Date()) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return {
    windowStartIso: start.toISOString(),
    windowEndIso: end.toISOString(),
  };
}

async function getAnonymousWindowUsage(supabase, anonymousKey, windowStartIso, nowIso) {
  if (!anonymousKey) {
    return { docsGenerated: 0 };
  }
  const { data: row } = await supabase
    .from("anonymous_generation_usage")
    .select("docs_generated, first_used_at")
    .eq("anonymous_key", anonymousKey)
    .maybeSingle();

  if (!row) {
    await supabase.from("anonymous_generation_usage").insert({
      anonymous_key: anonymousKey,
      docs_generated: 0,
      first_used_at: nowIso,
      last_used_at: nowIso,
    });
    return { docsGenerated: 0 };
  }

  const firstUsedAt = row.first_used_at ? new Date(row.first_used_at).toISOString() : null;
  if (!firstUsedAt || firstUsedAt < windowStartIso) {
    await supabase
      .from("anonymous_generation_usage")
      .update({
        docs_generated: 0,
        first_used_at: nowIso,
        last_used_at: nowIso,
      })
      .eq("anonymous_key", anonymousKey);
    return { docsGenerated: 0 };
  }

  return {
    docsGenerated: Number(row.docs_generated || 0),
  };
}

async function getDodoClient() {
  if (dodoClientPromise) return dodoClientPromise;

  dodoClientPromise = (async () => {
    const { default: DodoPayments } = await import("dodopayments");
    const bearerToken = process.env.DODO_PAYMENTS_API_KEY || process.env.DODO_API_KEY;
    if (!bearerToken) {
      throw new Error("DODO_PAYMENTS_API_KEY is required when checkout URLs are not preconfigured.");
    }

    const environment = process.env.DODO_PAYMENTS_ENVIRONMENT || "live_mode";
    return new DodoPayments({
      bearerToken,
      environment,
    });
  })();

  return dodoClientPromise;
}

/**
 * @param {Buffer | string} rawBody
 * @param {(name: string) => string | null | undefined} getHeader
 */
export function verifyDodoWebhookSignature(rawBody, getHeader) {
  const secret = process.env.DODO_WEBHOOK_SECRET;
  if (!secret) return true;

  const signatureHeader =
    getHeader("x-dodo-signature") ||
    getHeader("dodo-signature") ||
    getHeader("x-signature");
  if (!signatureHeader) return false;

  const received = String(signatureHeader).trim();
  const buf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), "utf8");
  const expected = crypto.createHmac("sha256", secret).update(buf).digest("hex");

  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function createDodoCheckout({
  mode,
  email,
  successUrl,
  cancelUrl,
  metadata,
  productRef,
  quantity = 1,
}) {
  const staticLink =
    mode === "subscription"
      ? process.env.DODO_PRO_CHECKOUT_URL || process.env.DODO_SUBSCRIPTION_CHECKOUT_URL
      : process.env.DODO_PASS_CHECKOUT_URL;
  if (staticLink && !productRef) return { checkoutUrl: staticLink, provider: "static-link" };

  const client = await getDodoClient();

  const session = await client.checkoutSessions.create({
    product_cart: [
      {
        product_id: productRef,
        quantity,
      },
    ],
    return_url: successUrl,
    metadata: {
      mode,
      email,
      cancel_url: cancelUrl,
      ...(metadata || {}),
    },
  });

  const checkoutUrl = session?.url || session?.checkout_url || session?.hosted_url;
  if (!checkoutUrl) {
    throw new Error("Dodo checkout session did not return a URL.");
  }

  return { checkoutUrl, provider: "dodo-typescript-sdk", raw: session };
}

export async function getEntitlementSummary(req, res) {
  const supabase = getSupabaseAdmin();
  const actor = await verifySessionAndUpsertUser(req, res);
  if (!actor.appUserId) {
    const anonKey = ensureAnonymousKey(req, res);
    return {
      isGuest: true,
      anonymousKey: anonKey,
      plan: "guest",
    };
  }

  const { data: subRows } = await supabase
    .from("billing_subscriptions")
    .select("status, current_period_start, current_period_end, dodo_price_id, raw_payload")
    .eq("user_id", actor.appUserId)
    .in("status", ["active", "trialing"])
    .order("updated_at", { ascending: false })
    .limit(1);

  const activeSub = subRows?.[0] || null;
  const { data: appUser } = await supabase
    .from("app_users")
    .select("is_subscribed, subscription_tier, next_payment_at, promo_pro_until")
    .eq("id", actor.appUserId)
    .maybeSingle();
  const { data: ent } = await supabase
    .from("user_entitlements")
    .select("freemium_docs_per_month, freemium_docs_used, pass_docs_balance, freemium_cycle_start")
    .eq("user_id", actor.appUserId)
    .maybeSingle();

  const freemiumPerMonth = ent?.freemium_docs_per_month ?? 0;
  const freemiumUsed = ent?.freemium_docs_used ?? 0;
  const promoEnt = resolveSubscriptionEntitlement(appUser, activeSub);
  const subscriptionTier = promoEnt.subscriptionTier;
  const subscribed = promoEnt.isSubscribed;
  const nextPaymentAt = appUser?.next_payment_at || activeSub?.current_period_end || null;
  const subscriptionDocsIncluded = subscribed
    ? subscriptionTier === "pro"
      ? 600
      : subscriptionTier === "solo"
        ? 100
        : 0
    : 0;
  let subscriptionDocsUsed = 0;
  if (subscribed && subscriptionDocsIncluded > 0) {
    const fallbackCycleStart = new Date();
    fallbackCycleStart.setUTCDate(1);
    fallbackCycleStart.setUTCHours(0, 0, 0, 0);
    const cycleStart = activeSub?.current_period_start || fallbackCycleStart.toISOString();
    const { data: subUsageRows } = await supabase
      .from("generation_usage_events")
      .select("docs_requested")
      .eq("user_id", actor.appUserId)
      .eq("access_mode", "subscription")
      .eq("allowed", true)
      .gte("created_at", cycleStart);
    subscriptionDocsUsed = (subUsageRows || []).reduce(
      (sum, row) => sum + Number(row.docs_requested || 0),
      0
    );
  }
  const subscriptionCreditsRemaining = Math.max(subscriptionDocsIncluded - subscriptionDocsUsed, 0);

  const rollStart = getFreemiumRollingWindowStartIso(new Date());
  const tz = inferTimeZoneFromReq(req);
  const researchUsedToday = await countFreemiumUsageByKind(
    supabase,
    actor.appUserId,
    rollStart,
    "research"
  );
  const citationTreeUsedToday = await countFreemiumUsageByKind(
    supabase,
    actor.appUserId,
    rollStart,
    "citation_tree"
  );
  const freeResearchRemaining = Math.max(FREE_TIER_RESEARCH_PER_UTC_DAY - researchUsedToday, 0);
  const freeCitationTreeRemaining = Math.max(
    FREE_TIER_CITATION_TREE_PER_UTC_DAY - citationTreeUsedToday,
    0
  );

  const nowEnt = new Date();
  const resetCandidates = [];
  if (freeResearchRemaining <= 0) {
    resetCandidates.push(
      await nextFreemiumSlotOpensAtIso(supabase, actor.appUserId, "research", rollStart, nowEnt)
    );
  }
  if (freeCitationTreeRemaining <= 0) {
    resetCandidates.push(
      await nextFreemiumSlotOpensAtIso(supabase, actor.appUserId, "citation_tree", rollStart, nowEnt)
    );
  }
  const freeTierResetsAtUtc =
    resetCandidates.length > 0
      ? resetCandidates.reduce((a, b) => (new Date(a) <= new Date(b) ? a : b))
      : null;
  const { localLabel: freeTierResetsAtLocal } = formatQuotaResetLocal(freeTierResetsAtUtc, tz);

  return {
    isGuest: false,
    plan: subscribed ? subscriptionTier || "pro" : "starter",
    subscriptionStatus: activeSub?.status || null,
    subscriptionTier,
    subscribed,
    nextPaymentAt,
    freemiumPerMonth,
    freemiumUsed,
    freeRemaining: Math.max(freemiumPerMonth - freemiumUsed, 0),
    passDocsBalance: ent?.pass_docs_balance ?? 0,
    subscriptionDocsIncluded,
    subscriptionDocsUsed,
    subscriptionCreditsRemaining,
    cycleStart: ent?.freemium_cycle_start || null,
    email: actor.user?.email || null,
    appUserId: actor.appUserId,
    freeTierResearchLimit: FREE_TIER_RESEARCH_PER_UTC_DAY,
    freeTierCitationTreeLimit: FREE_TIER_CITATION_TREE_PER_UTC_DAY,
    freeResearchRemaining,
    freeCitationTreeRemaining,
    /** Explicit counts for UI/debug (rolling 6h window, same rules as consumeGenerationCredit). */
    freeResearchUsedToday: researchUsedToday,
    freeCitationTreeUsedToday: citationTreeUsedToday,
    /** Soonest time a depleted free bucket gets a slot back (last use + 6h); null if both buckets have room. */
    freeTierResetsAtUtc: freeTierResetsAtUtc,
    /** Wall-clock label in inferred timezone (edge or x-timezone), for quota UX. */
    freeTierResetsAtLocal: freeTierResetsAtLocal || null,
    freeTierWindowHours: FREE_TIER_WINDOW_HOURS,
    fileExportAllowed: subscribed || (ent?.pass_docs_balance ?? 0) > 0,
    promoProActive: promoEnt.promoProActive,
    promoProUntil: promoEnt.promoProUntil,
  };
}

function resolveSubscriptionTier(activeSub) {
  if (!activeSub) return "";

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
  const dodoRef = String(activeSub.dodo_price_id || "");
  const raw = activeSub.raw_payload || {};
  const rawString = JSON.stringify(raw).toLowerCase();

  if (soloRefs.some((ref) => dodoRef === ref)) return "solo";
  if (proRefs.some((ref) => dodoRef === ref)) return "pro";

  if (rawString.includes("monthly") || rawString.includes("solo")) return "solo";
  if (rawString.includes("yearly") || rawString.includes("annual") || rawString.includes('"pro"'))
    return "pro";

  return "pro";
}

/**
 * Merge Dodo subscription row + app_users flags with time-limited Pro promo (Product Hunt, etc.).
 * When promo is active, effective tier is Pro for quotas and gating.
 */
function resolveSubscriptionEntitlement(appUser, activeSub) {
  const tierFromSub = resolveSubscriptionTier(activeSub);
  const promoUntil = appUser?.promo_pro_until ?? null;
  const promoEnd = promoUntil ? new Date(promoUntil) : null;
  const promoActive =
    Boolean(promoEnd) &&
    !Number.isNaN(promoEnd.getTime()) &&
    promoEnd.getTime() > Date.now();

  let subscriptionTier = String(appUser?.subscription_tier || tierFromSub || "").toLowerCase();
  if (promoActive) {
    subscriptionTier = "pro";
  }
  const isSubscribed =
    promoActive ||
    Boolean(appUser?.is_subscribed) ||
    subscriptionTier === "solo" ||
    subscriptionTier === "pro" ||
    Boolean(activeSub);

  return {
    subscriptionTier,
    isSubscribed,
    promoProActive: Boolean(promoActive),
    promoProUntil: promoUntil || null,
  };
}
