import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import {
  buildRelationshipGraph,
  computePaperRelationships,
} from "@/lib/logosRelationshipService";
import { handleApiError } from "@/lib/apiErrorHandler";

export const maxDuration = 300;

export async function POST(request, { params }) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const { projectId } = await params;
    const body = await request.json().catch(() => ({}));

    const { data: project, error: projectError } = await supabase
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .single();

    if (projectError || !project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const selectedPaperIds = Array.isArray(body.selectedPaperIds) ? body.selectedPaperIds : [];
    const result = await computePaperRelationships({
      userId: user.id,
      projectId,
      selectedPaperIds,
      force: body.force === true,
    });

    return NextResponse.json({
      ...result,
      graph: buildRelationshipGraph(result.papers, result.relationships),
    });
  } catch (error) {
    return handleApiError(error, "project-paper-relationships-post");
  }
}
