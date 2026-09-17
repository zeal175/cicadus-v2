import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { handleApiError } from "@/lib/apiErrorHandler";
import { getCachedConflictsForPapers } from "@/lib/paperConflictWorkflow";
import { getLibraryPaperSelection } from "@/lib/logosRelationshipService";
import { isPaperPreparing } from "@/lib/logosIngestionStatus";

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user } = authResult;
    const body = await request.json().catch(() => ({}));
    const selectedPaperIds = Array.isArray(body.selectedPaperIds)
      ? body.selectedPaperIds.filter(Boolean)
      : [];

    const papers = await getLibraryPaperSelection({
      userId: user.id,
      selectedPaperIds,
    });
    const paperIds = papers.map((paper) => paper.id);
    const titleById = new Map(papers.map((paper) => [paper.id, paper.title]));
    const relationships = await getCachedConflictsForPapers({
      userId: user.id,
      paperIds,
    });

    const conflicts = relationships.map((relationship) => ({
      id: relationship.id || `${relationship.paper_a_id}:${relationship.paper_b_id}`,
      paperAId: relationship.paper_a_id,
      paperBId: relationship.paper_b_id,
      paperA: titleById.get(relationship.paper_a_id) || "Paper A",
      paperB: titleById.get(relationship.paper_b_id) || "Paper B",
      conflictType: relationship.conflict_type || "direct_contradiction",
      explanation: relationship.evidence || "",
      evidenceA: relationship.evidence_a || "",
      evidenceB: relationship.evidence_b || "",
      confidence: relationship.confidence ?? null,
      intent: relationship.intent || "NONE",
      analyzedAt: relationship.analyzed_at || relationship.updated_at || null,
      comparisonBasis: relationship.comparison_basis || {},
    }));

    return NextResponse.json({
      conflicts,
      paperCount: papers.length,
      processingCount: papers.filter(isPaperPreparing).length,
      failedCount: papers.filter((paper) => paper.ingestionStatus === "failed").length,
    });
  } catch (error) {
    return handleApiError(error, "saved-papers-conflicts-post");
  }
}
