import { supabaseAdmin } from "@/lib/storage";
import { isAllowlistedPublicDemoId } from "@/lib/demo/publicDemoConfig";

const SNAKE_TO_CAMEL = {
  content_type: "contentType",
  job_id: "jobId",
  user_id: "userId",
  conversation_id: "conversationId",
  created_at: "createdAt",
  updated_at: "updatedAt",
  is_thinking: "isThinking",
  progress_message: "progressMessage",
};

function normalizeMessageRow(row) {
  if (!row || typeof row !== "object") return row;
  const out = { ...row };
  for (const [snake, camel] of Object.entries(SNAKE_TO_CAMEL)) {
    if (Object.prototype.hasOwnProperty.call(out, snake)) {
      if (out[camel] === undefined) out[camel] = out[snake];
      delete out[snake];
    }
  }
  return out;
}

/**
 * Load conversation + messages with service role (bypass RLS). Only for allowlisted demo id.
 * @returns {Promise<{ title: string, messages: object[] } | { error: true, message: string, status: number }>}
 */
export async function loadPublicDemoFromDatabase(conversationId) {
  if (!isAllowlistedPublicDemoId(conversationId)) {
    return { error: true, message: "Demo conversation not found", status: 404 };
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error("Public demo: missing Supabase admin env");
    return {
      error: true,
      message: "Demo is not configured on this deployment",
      status: 503,
    };
  }

  try {
    const { data: conv, error: convError } = await supabaseAdmin
      .from("conversations")
      .select("id, title")
      .eq("id", conversationId)
      .maybeSingle();

    if (convError) {
      console.error("Public demo: conversation query", convError);
      return { error: true, message: "Failed to load demo", status: 500 };
    }
    if (!conv) {
      return {
        error: true,
        message: "Demo conversation not found in database",
        status: 404,
      };
    }

    const { data: rows, error: msgError } = await supabaseAdmin
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

    if (msgError) {
      console.error("Public demo: messages query", msgError);
      return { error: true, message: "Failed to load demo messages", status: 500 };
    }

    const messages = (rows || []).map(normalizeMessageRow);

    return {
      title: conv.title || "Cicadus demo",
      messages,
    };
  } catch (e) {
    console.error("Public demo: unexpected", e);
    return { error: true, message: "Failed to load demo", status: 500 };
  }
}
