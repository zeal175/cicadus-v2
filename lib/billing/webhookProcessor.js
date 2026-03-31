import { getSupabaseAdmin } from "./billingCore.js";
import {
  extractPeriodEnd,
  extractPeriodStart,
  normalizePaymentStatus,
  normalizeSubscriptionStatus,
  resolveSubscriptionTierFromEvent,
  isSubscriptionActiveStatus,
} from "./checkoutUtils.js";

/**
 * Process verified Dodo webhook JSON payload (already parsed).
 * @param {Record<string, unknown>} payload
 */
export async function processDodoWebhookPayload(payload) {
  const supabase = getSupabaseAdmin();
  const eventId =
    payload.id ||
    payload.event_id ||
    payload.data?.id ||
    `${Date.now()}-${Math.random()}`;
  const eventType = payload.type || payload.event_type || "unknown";

  const { data: evtRow, error: insertEventError } = await supabase
    .from("billing_webhook_events")
    .insert({
      provider: "dodo",
      event_id: String(eventId),
      event_type: String(eventType),
      livemode: payload.livemode ?? null,
      payload,
    })
    .select("id")
    .single();

  if (insertEventError) {
    if (insertEventError.code === "23505") {
      return { success: true, duplicate: true };
    }
    throw insertEventError;
  }

  const dataObject = payload.data?.object || payload.data || {};
  const rawMeta = dataObject.metadata || payload.metadata || {};
  const metadata =
    typeof rawMeta === "object" && rawMeta !== null && !Array.isArray(rawMeta) ? rawMeta : {};
  let appUserId = metadata.app_user_id || null;
  const customerId =
    dataObject.customer_id || dataObject.customer?.id || metadata.customer_id || null;
  const customerEmail =
    dataObject.customer_email || dataObject.customer?.email || metadata.customer_email || null;
  const subscriptionId = dataObject.subscription_id || dataObject.subscription?.id || null;
  const productId = dataObject.product_id || dataObject.product?.id || metadata.product_id || null;
  const priceId = dataObject.price_id || dataObject.price?.id || metadata.price_id || null;
  const paymentId = dataObject.payment_id || dataObject.id || null;
  const paymentStatus = dataObject.status || metadata.status || null;

  if (!appUserId && metadata.auth_user_id) {
    const { data: mappedUser } = await supabase
      .from("app_users")
      .select("id")
      .eq("auth_user_id", metadata.auth_user_id)
      .maybeSingle();
    appUserId = mappedUser?.id || null;
  }
  if (!appUserId && customerEmail) {
    const { data: mappedByEmail } = await supabase
      .from("app_users")
      .select("id")
      .eq("email", customerEmail)
      .maybeSingle();
    appUserId = mappedByEmail?.id || null;
  }

  if (appUserId && customerId) {
    await supabase.from("billing_customers").upsert(
      {
        user_id: appUserId,
        dodo_customer_id: customerId,
        email: customerEmail,
        metadata: metadata,
      },
      { onConflict: "dodo_customer_id" }
    );
  }

  if (appUserId && subscriptionId) {
    const normalizedSubStatus = normalizeSubscriptionStatus(dataObject.status);
    const currentPeriodStart = extractPeriodStart(dataObject);
    const currentPeriodEnd = extractPeriodEnd(dataObject);
    await supabase.from("billing_subscriptions").upsert(
      {
        user_id: appUserId,
        dodo_subscription_id: subscriptionId,
        dodo_customer_id: customerId,
        dodo_product_id: productId,
        dodo_price_id: priceId,
        status: normalizedSubStatus,
        current_period_start: currentPeriodStart,
        current_period_end: currentPeriodEnd,
        cancel_at_period_end: Boolean(dataObject.cancel_at_period_end),
        canceled_at: dataObject.canceled_at || null,
        trial_end: dataObject.trial_end || null,
        raw_payload: payload,
      },
      { onConflict: "dodo_subscription_id" }
    );

    const tier = resolveSubscriptionTierFromEvent({
      productId,
      priceId,
      metadata,
      payload,
    });
    const subscribed = isSubscriptionActiveStatus(normalizedSubStatus);
    await supabase
      .from("app_users")
      .update({
        is_subscribed: subscribed,
        subscription_tier: subscribed ? tier : "",
        next_payment_at: subscribed ? currentPeriodEnd : null,
        account_plan: subscribed ? "pro" : "free",
      })
      .eq("id", appUserId);
  }

  if (appUserId && paymentId && dataObject.amount != null && dataObject.currency) {
    await supabase.from("billing_payments").upsert(
      {
        user_id: appUserId,
        dodo_payment_id: String(paymentId),
        dodo_customer_id: customerId,
        dodo_subscription_id: subscriptionId || null,
        amount: Number(dataObject.amount),
        currency: String(dataObject.currency).toLowerCase(),
        status: normalizePaymentStatus(paymentStatus),
        paid_at: dataObject.paid_at || null,
        failed_at: dataObject.failed_at || null,
        metadata: metadata,
        raw_payload: payload,
      },
      { onConflict: "dodo_payment_id" }
    );
  }

  if (appUserId && metadata.purchase_type === "pass" && metadata.pass_product_id) {
    const succeeded = String(paymentStatus || eventType).toLowerCase().includes("succeed");
    if (succeeded) {
      const { error: creditError } = await supabase.rpc("credit_pass_purchase", {
        p_user_id: appUserId,
        p_pass_product_id: metadata.pass_product_id,
        p_quantity: Number(metadata.pass_quantity || 1),
        p_dodo_payment_id: paymentId ? String(paymentId) : null,
        p_metadata: metadata,
      });
      if (creditError && creditError.code !== "23505") {
        throw creditError;
      }
    }
  }

  await supabase
    .from("billing_webhook_events")
    .update({ processed_at: new Date().toISOString(), processing_error: null })
    .eq("id", evtRow.id);

  return { success: true };
}
