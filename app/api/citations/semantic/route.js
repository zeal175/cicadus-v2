// /app/api/citations/semantic/route.js
import { NextResponse } from "next/server";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";
import {
  normalizePaperId,
  getPaperMetadataFromCache,
  savePaperMetadataToCache,
} from "@/lib/paper_search/paperMetadataCache";
import { supabase } from "@/lib/supabase";
import {
  getCitationTreeFromJobResult,
  getPaperKnowledgeFromJobResult,
} from "@/lib/citationTreePayload.js";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawId = searchParams.get("id");
    const forceRefresh = searchParams.get("refresh") === "true";

    if (!rawId) {
      return NextResponse.json({ error: "Paper ID is required" }, { status: 400 });
    }

    // Check if this is a job ID (UUID format) or arXiv ID
    const isJobId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId);
    const isArxivId = /^\d{4}\.\d{4,5}$/.test(rawId);
    
    if (isJobId) {
      // This is a job ID - fetch citation tree from job results
      console.log(`🔍 Fetching citation tree for job ID: ${rawId}`);
      
      const { data: jobData, error: jobError } = await supabase
        .from('citation_jobs')
        .select('result_json, status')
        .eq('id', rawId)
        .single();

      if (jobError) {
        console.error("Error fetching job data:", jobError);
        return NextResponse.json({ error: "Job not found" }, { status: 404 });
      }

      if (jobData.status !== 'complete') {
        return NextResponse.json({ error: "Job not completed yet" }, { status: 202 });
      }

      const result = jobData.result_json;
      const treeFromJob = getCitationTreeFromJobResult(result);
      if (!treeFromJob) {
        return NextResponse.json({ error: "No citation tree found in job results" }, { status: 404 });
      }

      const paperKnowledgeBase = getPaperKnowledgeFromJobResult(result);

      try {
        const { logPaperSnapshot } = await import("@/lib/paperSnapshotMonitor.js");
        logPaperSnapshot("semantic_get_job", {
          jobId: rawId,
          hasPaperKb: !!paperKnowledgeBase,
          citationCount: treeFromJob.children?.length ?? 0,
        });
      } catch (_) {
        /* ignore monitor import issues */
      }

      console.log(`✅ Retrieved citation tree from job ${rawId} with ${treeFromJob.children?.length || 0} citations`);
      console.log(`🔍 Citation tree structure check:`, {
        hasPdfContent: !!treeFromJob.pdfContent,
        pdfContentLength: treeFromJob.pdfContent?.length || 0,
        hasFilename: !!treeFromJob.filename,
        treeKeys: Object.keys(treeFromJob),
        hasReadingNotes: !!paperKnowledgeBase,
      });
      return NextResponse.json({
        ...treeFromJob,
        paperKnowledgeBase: paperKnowledgeBase || undefined,
      });
    } else {
      // This is an arXiv ID - use the old logic
      const cleanId = normalizePaperId(rawId);
      const depth = parseInt(searchParams.get("depth") || "1");
      
      // Force refresh - no cache checks
      console.log("🔄 Force refresh requested - bypassing cache for:", cleanId);

      console.log(`🔍 Building citation tree with relationship analysis for ${cleanId} (depth: ${depth})`);
      const relationshipEnrichedTree = await buildCitationTree(cleanId, depth);
      
      if (!relationshipEnrichedTree?.children || relationshipEnrichedTree.children.length === 0) {
        return NextResponse.json({ error: "No citation tree found" }, { status: 404 });
      }

      console.log(`✅ Tree built with ${relationshipEnrichedTree.children.length} citations and analyzed relationships`);
      
      // No cache saving - force refresh always
      return NextResponse.json(relationshipEnrichedTree);
    }

  } catch (err) {
    const { handleApiError } = await import('@/lib/apiErrorHandler')
    return handleApiError(err, 'citations-semantic')
  }
}

export async function POST(req) {
  try {
    const { paperId } = await req.json();
    const cleanId = normalizePaperId(paperId);

    // ... rest of the code ...
  } catch (error) {
    // ... error handling ...
  }
}
