import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { handleApiError } from "@/lib/apiErrorHandler";

const LOGOS_TITLE = "Cicadus Logos";
const LOGOS_MESSAGE_LIMIT = 100;

function normalizeSelectedPaperIds(value) {
  return Array.isArray(value)
    ? value.filter((id) => typeof id === "string" && id.length > 0)
    : [];
}

function normalizeLogosScope(scope) {
  return {
    selectedPaperIds: normalizeSelectedPaperIds(scope?.selectedPaperIds),
  };
}

async function getOrCreateLogosConversation(supabase, userId) {
  const { data: existing, error: selectError } = await supabase
    .from("conversations")
    .select("id, title, user_id, mode, logos_scope, created_at, updated_at")
    .eq("user_id", userId)
    .eq("mode", "logos")
    .maybeSingle();

  if (selectError) throw selectError;
  if (existing) return existing;

  const now = new Date().toISOString();
  const { data: created, error: insertError } = await supabase
    .from("conversations")
    .insert({
      user_id: userId,
      title: LOGOS_TITLE,
      mode: "logos",
      logos_scope: { selectedPaperIds: [] },
      created_at: now,
      updated_at: now,
    })
    .select("id, title, user_id, mode, logos_scope, created_at, updated_at")
    .single();

  if (!insertError) return created;

  if (insertError.code === "23505") {
    const { data: racedConversation, error: racedError } = await supabase
      .from("conversations")
      .select("id, title, user_id, mode, logos_scope, created_at, updated_at")
      .eq("user_id", userId)
      .eq("mode", "logos")
      .single();

    if (racedError) throw racedError;
    return racedConversation;
  }

  throw insertError;
}

export async function GET() {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;

    const conversation = await getOrCreateLogosConversation(supabase, user.id);
    const { data: messages, error: messagesError } = await supabase
      .from("messages")
      .select("id, role, content, created_at, updated_at")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: true })
      .limit(LOGOS_MESSAGE_LIMIT);

    if (messagesError) throw messagesError;

    return NextResponse.json({
      conversation: {
        ...conversation,
        logos_scope: normalizeLogosScope(conversation.logos_scope),
      },
      messages: messages || [],
    });
  } catch (error) {
    return handleApiError(error, "saved-papers-logos-conversation-get");
  }
}

export async function PATCH(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const body = await request.json().catch(() => ({}));
    const conversation = await getOrCreateLogosConversation(supabase, user.id);

    const updateData = {
      updated_at: new Date().toISOString(),
    };

    if (typeof body.title === "string" && body.title.trim()) {
      updateData.title = body.title.trim().slice(0, 120);
    }

    if (body.logos_scope && typeof body.logos_scope === "object") {
      updateData.logos_scope = normalizeLogosScope(body.logos_scope);
    } else if (Array.isArray(body.selectedPaperIds)) {
      updateData.logos_scope = {
        selectedPaperIds: normalizeSelectedPaperIds(body.selectedPaperIds),
      };
    }

    const { data: updatedConversation, error: updateError } = await supabase
      .from("conversations")
      .update(updateData)
      .eq("id", conversation.id)
      .eq("user_id", user.id)
      .select("id, title, user_id, mode, logos_scope, created_at, updated_at")
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({
      conversation: {
        ...updatedConversation,
        logos_scope: normalizeLogosScope(updatedConversation.logos_scope),
      },
    });
  } catch (error) {
    return handleApiError(error, "saved-papers-logos-conversation-patch");
  }
}

export async function DELETE() {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const conversation = await getOrCreateLogosConversation(supabase, user.id);

    const { error: deleteError } = await supabase
      .from("messages")
      .delete()
      .eq("conversation_id", conversation.id)
      .eq("user_id", user.id);

    if (deleteError) throw deleteError;

    const { data: updatedConversation, error: updateError } = await supabase
      .from("conversations")
      .update({
        logos_scope: { selectedPaperIds: [] },
        updated_at: new Date().toISOString(),
      })
      .eq("id", conversation.id)
      .eq("user_id", user.id)
      .select("id, title, user_id, mode, logos_scope, created_at, updated_at")
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({
      message: "Logos conversation cleared",
      conversation: {
        ...updatedConversation,
        logos_scope: normalizeLogosScope(updatedConversation.logos_scope),
      },
    });
  } catch (error) {
    return handleApiError(error, "saved-papers-logos-conversation-delete");
  }
}
