import { NextResponse } from "next/server";
import {
  verifyDodoWebhookSignature,
  getSupabaseAdmin,
} from "@/lib/billing/billingCore.js";
import { processDodoWebhookPayload } from "@/lib/billing/webhookProcessor.js";

export const runtime = "nodejs";

export async function POST(request) {
  const rawBody = await request.text();
  const buf = Buffer.from(rawBody, "utf8");

  const getHeader = (name) => request.headers.get(name);

  if (!verifyDodoWebhookSignature(buf, getHeader)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const result = await processDodoWebhookPayload(payload);
    return NextResponse.json(result);
  } catch (err) {
    console.error("billing webhook error:", err);
    const eventId =
      payload?.id || payload?.event_id || payload?.data?.id || null;
    if (eventId) {
      try {
        const supabase = getSupabaseAdmin();
        await supabase
          .from("billing_webhook_events")
          .update({ processing_error: err?.message || "unknown error" })
          .eq("provider", "dodo")
          .eq("event_id", String(eventId));
      } catch (_) {
        /* ignore */
      }
    }
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
