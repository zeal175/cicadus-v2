import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { requirePremiumResearchFileExport } from "@/lib/billing/researchExportGate.js";

/**
 * Export research papers to Zotero RIS format
 * GET /api/research/export/zotero?jobId=xxx
 */
export async function GET(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;

    const exportGate = await requirePremiumResearchFileExport(request);
    if (exportGate.response) return exportGate.response;

    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get("jobId");

    if (!jobId) {
      return NextResponse.json({ error: "Job ID required" }, { status: 400 });
    }

    // Fetch the research job result
    let job;
    let jobError;
    
    // First try to find by jobId
    const jobResult = await supabase
      .from("citation_jobs")
      .select("result_json, user_id, id")
      .eq("id", jobId)
      .eq("job_type", "research")
      .single();
    
    job = jobResult.data;
    jobError = jobResult.error;
    
    // If not found, try to find by query/title (for backward compatibility)
    if (jobError || !job) {
      const { searchParams } = new URL(request.url);
      const query = searchParams.get("query");
      
      if (query) {
        const queryResult = await supabase
          .from("citation_jobs")
          .select("result_json, user_id, id")
          .eq("user_id", user.id)
          .eq("job_type", "research")
          .eq("status", "complete")
          .ilike("title", `%${query}%`)
          .order("created_at", { ascending: false })
          .limit(1)
          .single();
        
        if (queryResult.data) {
          job = queryResult.data;
          jobError = null;
        }
      }
    }

    if (jobError || !job) {
      return NextResponse.json({ error: "Research job not found" }, { status: 404 });
    }

    // Verify ownership
    if (job.user_id !== user.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const result = job.result_json || {};
    // Support both old structure (papers) and new structure (essentialPapers + additionalPapers)
    const papers = result.papers || 
                   (result.essentialPapers && result.additionalPapers 
                     ? [...(result.essentialPapers || []), ...(result.additionalPapers || [])]
                     : result.essentialPapers || result.additionalPapers || []);

    // Generate RIS format
    let risContent = "";

    papers.forEach((paper) => {
      // RIS format fields
      risContent += "TY  - JOUR\n"; // Type: Journal Article (default)

      // Title
      if (paper.title) {
        risContent += `TI  - ${paper.title}\n`;
      }

      // Authors
      if (paper.authors && Array.isArray(paper.authors)) {
        paper.authors.forEach((author) => {
          if (typeof author === "string") {
            risContent += `AU  - ${author}\n`;
          } else if (author.given || author.family) {
            const name = `${author.given || ""} ${author.family || ""}`.trim();
            if (name) risContent += `AU  - ${name}\n`;
          }
        });
      } else if (paper.author) {
        risContent += `AU  - ${paper.author}\n`;
      }

      // Year
      if (paper.year) {
        risContent += `PY  - ${paper.year}\n`;
      }

      // DOI
      if (paper.doi) {
        risContent += `DO  - ${paper.doi}\n`;
      }

      // Abstract
      if (paper.abstract) {
        risContent += `AB  - ${paper.abstract.replace(/\n/g, " ")}\n`;
      }

      // URL
      if (paper.url || paper.link) {
        risContent += `UR  - ${paper.url || paper.link}\n`;
      }

      // Journal/Venue
      if (paper.venue || paper.journal || paper.publicationVenue) {
        risContent += `JO  - ${paper.venue || paper.journal || paper.publicationVenue}\n`;
      }

      // Pages (if available)
      if (paper.pages) {
        risContent += `SP  - ${paper.pages}\n`;
      }

      // Volume (if available)
      if (paper.volume) {
        risContent += `VL  - ${paper.volume}\n`;
      }

      // Issue (if available)
      if (paper.issue) {
        risContent += `IS  - ${paper.issue}\n`;
      }

      // Quality Score (custom field)
      if (paper.qualityMetrics?.qualityScore) {
        risContent += `N1  - Quality Score: ${(paper.qualityMetrics.qualityScore * 100).toFixed(1)}%\n`;
      }

      // End of record
      risContent += "ER  - \n\n";
    });

    // Return as downloadable file
    return new NextResponse(risContent, {
      headers: {
        "Content-Type": "application/x-research-info-systems",
        "Content-Disposition": `attachment; filename="cicadus-research-${jobId}.ris"`,
      },
    });
  } catch (error) {
    console.error("Error exporting to Zotero:", error);
    return NextResponse.json(
      { error: "Failed to export to Zotero" },
      { status: 500 }
    );
  }
}

