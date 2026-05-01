import { NextResponse } from "next/server";
import { isAllowlistedPublicDemoId } from "@/lib/demo/publicDemoConfig";
import { loadPublicDemoFromDatabase } from "@/lib/demo/loadPublicDemoFromDatabase";

/**
 * Public, unauthenticated demo: serves one allowlisted conversation from Supabase (service role).
 */
export async function GET(request, { params }) {
  try {
    const { conversationId } = await params;

    if (!isAllowlistedPublicDemoId(conversationId)) {
      return NextResponse.json({ error: "Demo conversation not found" }, { status: 404 });
    }

    const result = await loadPublicDemoFromDatabase(conversationId);
    if (result.error) {
      return NextResponse.json(
        { error: result.message || "Failed to load demo" },
        { status: result.status || 500 }
      );
    }

    return NextResponse.json({
      type: "public_demo",
      conversationId,
      title: result.title,
      messages: result.messages,
      isPublic: true,
    });
  } catch (error) {
    console.error("Error loading public demo:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
