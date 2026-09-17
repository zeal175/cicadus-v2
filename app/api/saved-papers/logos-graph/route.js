import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { buildLibraryGraph, computePaperRelationships } from "@/lib/logosRelationshipService";
import {
  discoverCitingPapersForLibrary,
  mergeCitingDiscoveriesIntoGraph,
} from "@/lib/logosCitingDiscovery";
import { handleApiError } from "@/lib/apiErrorHandler";

export const maxDuration = 120;

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user } = authResult;
    const body = await request.json().catch(() => ({}));

    const selectedPaperIds = Array.isArray(body.selectedPaperIds)
      ? body.selectedPaperIds.filter((id) => typeof id === "string" && id.length > 0)
      : [];

    let relationshipAnalysis = null;
    if (body.triggerAI) {
      const scanId = `manual-${Date.now().toString(36)}`;
      const scanStartedAt = Date.now();
      console.log(
        `[logos-conflicts] [${scanId}] scan requested`,
        { scope: selectedPaperIds.length ? "selection" : "library", selectedPaperCount: selectedPaperIds.length || "all" }
      );
      const result = await computePaperRelationships({
        userId: user.id,
        projectId: null,
        selectedPaperIds,
        force: body.force !== false,
        maxPairs: Number.isFinite(body.maxPairs) ? Math.min(Math.max(body.maxPairs, 1), 45) : 45,
        scanId,
      });
      relationshipAnalysis = result.metadata || null;
      console.log(
        `[logos-conflicts] [${scanId}] scan request complete`,
        { ...relationshipAnalysis, durationMs: Date.now() - scanStartedAt }
      );
    }

    let citingDiscovery = null;
    if (body.mode === "discover_citing") {
      citingDiscovery = await discoverCitingPapersForLibrary({
        userId: user.id,
        selectedPaperIds,
      });
    }

    let graph = await buildLibraryGraph({
      userId: user.id,
      selectedPaperIds,
      includeCachedRelationships: true,
    });

    if (citingDiscovery) {
      graph = mergeCitingDiscoveriesIntoGraph(graph, citingDiscovery);
    }

    if (relationshipAnalysis) {
      graph = {
        ...graph,
        metadata: {
          ...(graph.metadata || {}),
          relationshipAnalysis,
        },
      };
    }

    return NextResponse.json({
      graph,
      aiStatus: body.triggerAI ? "complete" : body.mode === "discover_citing" ? "discover_complete" : "idle",
      citingDiscovery: citingDiscovery?.stats || null,
    });
  } catch (error) {
    return handleApiError(error, "saved-papers-logos-graph-post");
  }
}
