import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { buildSharedCitationCanvas } from "@/lib/logosRelationshipService";
import { handleApiError } from "@/lib/apiErrorHandler";

export const maxDuration = 120;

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

    const selectedPaperIds = Array.isArray(body.selectedPaperIds)
      ? body.selectedPaperIds.filter((id) => typeof id === "string" && id.length > 0)
      : [];

    const graph = await buildSharedCitationCanvas({
      userId: user.id,
      projectId,
      selectedPaperIds,
    });

    return NextResponse.json({ graph });
  } catch (error) {
    return handleApiError(error, "project-logos-canvas-post");
  }
}
