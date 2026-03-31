import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { requirePremiumResearchFileExport } from "@/lib/billing/researchExportGate.js";

/**
 * Export research papers to CSV format
 * GET /api/research/export/csv?jobId=xxx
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

    // CSV Headers
    const headers = [
      "Title",
      "Authors",
      "Year",
      "Venue",
      "Citations",
      "Quality Score",
      "Relevance Score",
      "DOI",
      "PDF URL",
      "Abstract",
    ];

    // Escape CSV values
    const escapeCSV = (value) => {
      if (value === null || value === undefined) return "";
      const str = String(value);
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    // Build CSV rows
    const rows = papers.map((paper) => {
      // Format authors
      let authors = "";
      if (paper.authors && Array.isArray(paper.authors)) {
        authors = paper.authors
          .map((author) => {
            if (typeof author === "string") return author;
            return `${author.given || ""} ${author.family || ""}`.trim();
          })
          .filter(Boolean)
          .join("; ");
      } else if (paper.author) {
        authors = paper.author;
      }

      return [
        escapeCSV(paper.title || ""),
        escapeCSV(authors),
        escapeCSV(paper.year || ""),
        escapeCSV(paper.venue || paper.journal || paper.publicationVenue || ""),
        escapeCSV(paper.citationCount || paper.citedByCount || paper.citations || ""),
        escapeCSV(
          paper.qualityMetrics?.qualityScore
            ? (paper.qualityMetrics.qualityScore * 100).toFixed(1) + "%"
            : ""
        ),
        escapeCSV(
          paper.relevanceScore
            ? (paper.relevanceScore * 100).toFixed(1) + "%"
            : ""
        ),
        escapeCSV(paper.doi || ""),
        escapeCSV(paper.url || paper.link || ""),
        escapeCSV((paper.abstract || "").replace(/\n/g, " ")),
      ];
    });

    // Combine headers and rows
    const csvContent = [
      headers.join(","),
      ...rows.map((row) => row.join(",")),
    ].join("\n");

    // Return as downloadable file
    return new NextResponse(csvContent, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="cicadus-papers-${jobId}.csv"`,
      },
    });
  } catch (error) {
    console.error("Error exporting to CSV:", error);
    return NextResponse.json(
      { error: "Failed to export to CSV" },
      { status: 500 }
    );
  }
}

