import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { buildConflictAnswer } from "@/lib/logosRelationshipService";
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
    if (selectedPaperIds.length < 2) {
      return NextResponse.json({
        answer: "Select at least two papers in the Logos canvas first. I can only compare conflicts among the papers you selected.",
        conflicts: [],
        mode: "zen",
        projectId,
      });
    }

    const result = await buildConflictAnswer({
      userId: user.id,
      projectId,
      selectedPaperIds,
    });

    return NextResponse.json({
      ...result,
      mode: "zen",
      projectId,
    });
  } catch (error) {
    return handleApiError(error, "project-conflicts-post");
  }
}
