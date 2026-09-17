import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { buildRAGContext, generateZenModeResponse, retrieveRelevantSavedPapers } from "@/lib/zenModeRAGService";
import { handleApiError } from "@/lib/apiErrorHandler";

export const maxDuration = 120;

const LOGOS_TITLE = "Cicadus Logos";

async function getOrCreateLogosConversation(supabase, userId, selectedPaperIds = []) {
  const { data: existing, error: selectError } = await supabase
    .from("conversations")
    .select("id, title, logos_scope")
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
      logos_scope: { selectedPaperIds },
      created_at: now,
      updated_at: now,
    })
    .select("id, title, logos_scope")
    .single();

  if (!insertError) return created;

  if (insertError.code === "23505") {
    const { data: racedConversation, error: racedError } = await supabase
      .from("conversations")
      .select("id, title, logos_scope")
      .eq("user_id", userId)
      .eq("mode", "logos")
      .single();

    if (racedError) throw racedError;
    return racedConversation;
  }

  throw insertError;
}

async function persistLogosMessage(supabase, conversationId, userId, role, content) {
  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      user_id: userId,
      role,
      content,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select("id, role, content, created_at, updated_at")
    .single();

  if (error) throw error;
  return data;
}

async function updateLogosScope(supabase, conversationId, userId, selectedPaperIds) {
  const { error } = await supabase
    .from("conversations")
    .update({
      logos_scope: { selectedPaperIds },
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId)
    .eq("user_id", userId);

  if (error) throw error;
}

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const body = await request.json().catch(() => ({}));
    let query = typeof body.query === "string" ? body.query.trim() : "";
    const conversationHistory = Array.isArray(body.conversationHistory) ? body.conversationHistory : [];
    let selectedPaperIds = Array.isArray(body.selectedPaperIds)
      ? body.selectedPaperIds.filter((id) => typeof id === "string" && id.length > 0)
      : [];

    if (body.synthesisMode) {
      query =
        "What are all these papers collectively saying? Synthesize the overarching themes, agreements, and major findings with inline citations to the papers.";
      if (selectedPaperIds.length === 0) {
        const { data: allPapers } = await supabase
          .from("saved_papers")
          .select("id")
          .eq("user_id", user.id);
        selectedPaperIds = (allPapers || []).map((p) => p.id);
      }
    }

    if (!query) {
      return NextResponse.json({ error: "Query is required" }, { status: 400 });
    }

    if (selectedPaperIds.length > 0) {
      const { count, error } = await supabase
        .from("saved_papers")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .in("id", selectedPaperIds);

      if (error) throw error;
      if ((count || 0) !== selectedPaperIds.length) {
        return NextResponse.json({ error: "One or more selected papers were not found" }, { status: 404 });
      }
    }

    const conversation = await getOrCreateLogosConversation(supabase, user.id, selectedPaperIds);
    const persistedUserMessage = await persistLogosMessage(
      supabase,
      conversation.id,
      user.id,
      "user",
      query
    );
    await updateLogosScope(supabase, conversation.id, user.id, selectedPaperIds);

    const relevantPapers = await retrieveRelevantSavedPapers(user.id, query, 10, selectedPaperIds);
    if (relevantPapers.length === 0) {
      const fallbackAnswer = "I don't have information about this in your saved papers. Add or select papers that cover this question.";
      const persistedAssistantMessage = await persistLogosMessage(
        supabase,
        conversation.id,
        user.id,
        "assistant",
        fallbackAnswer
      );

      return NextResponse.json({
        answer: fallbackAnswer,
        citations: [],
        conversationId: conversation.id,
        mode: "logos",
        papersUsed: [],
        persisted: true,
        persistedMessages: {
          user: persistedUserMessage,
          assistant: persistedAssistantMessage,
        },
      });
    }

    const context = await buildRAGContext(relevantPapers, query, user.id);
    const response = await generateZenModeResponse(
      query,
      context,
      "saved-papers",
      conversationHistory,
      relevantPapers
    );

    const citations = Array.isArray(response.citations) ? response.citations : [];
    const papersUsed = citations
      .map((citationIdx) => relevantPapers[citationIdx - 1])
      .filter(Boolean)
      .map((paper) => ({
        id: paper.savedPaperId,
        title: paper.title,
        relevanceScore: paper.relevanceScore,
      }));

    const persistedAssistantMessage = await persistLogosMessage(
      supabase,
      conversation.id,
      user.id,
      "assistant",
      response.answer || response.content || ""
    );

    return NextResponse.json({
      ...response,
      citations,
      conversationId: conversation.id,
      papersUsed,
      persisted: true,
      persistedMessages: {
        user: persistedUserMessage,
        assistant: persistedAssistantMessage,
      },
      mode: "logos",
      scope: selectedPaperIds.length > 0 ? "selection" : "library",
    });
  } catch (error) {
    return handleApiError(error, "saved-papers-logos-chat-post");
  }
}
