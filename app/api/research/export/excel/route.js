import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authGuard";
import { requirePremiumResearchFileExport } from "@/lib/billing/researchExportGate.js";
import ExcelJS from "exceljs";

/**
 * Export gap analysis to Excel format with multiple sheets
 * GET /api/research/export/excel?jobId=xxx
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

    const result = job.result_json;
    const gapAnalysis = result.enhancedSummary?.gapAnalysis || {};

    // Create workbook
    const workbook = new ExcelJS.Workbook();

    // Sheet 1: Future Research Statements
    if (gapAnalysis.explicitFutureResearch?.length > 0) {
      const sheet1 = workbook.addWorksheet("Future Research Statements");
      sheet1.columns = [
        { header: "Statement", key: "statement", width: 60 },
        { header: "Paper Title", key: "paperTitle", width: 50 },
        { header: "Year", key: "year", width: 10 },
        { header: "Context", key: "context", width: 40 },
      ];

      gapAnalysis.explicitFutureResearch.forEach((item) => {
        sheet1.addRow({
          statement: item.statement || "",
          paperTitle: item.paperTitle || "",
          year: item.paperYear || "",
          context: item.context || "",
        });
      });

      // Style header row
      sheet1.getRow(1).font = { bold: true };
      sheet1.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE0E0E0" },
      };
    }

    // Sheet 2: Methodologies Table
    if (gapAnalysis.comparisonTables?.methodologies?.length > 0) {
      const sheet2 = workbook.addWorksheet("Methodologies");
      sheet2.columns = [
        { header: "Method", key: "method", width: 30 },
        { header: "Papers", key: "papers", width: 50 },
        { header: "Description", key: "description", width: 60 },
      ];

      gapAnalysis.comparisonTables.methodologies.forEach((item) => {
        sheet2.addRow({
          method: item.method || "",
          papers: Array.isArray(item.papers) ? item.papers.join("; ") : item.papers || "",
          description: item.description || "",
        });
      });

      sheet2.getRow(1).font = { bold: true };
      sheet2.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE0E0E0" },
      };
    }

    // Sheet 3: Populations Table
    if (gapAnalysis.comparisonTables?.demographics?.length > 0) {
      const sheet3 = workbook.addWorksheet("Populations");
      sheet3.columns = [
        { header: "Population", key: "population", width: 40 },
        { header: "Papers", key: "papers", width: 50 },
        { header: "Sample Size", key: "sampleSize", width: 20 },
      ];

      gapAnalysis.comparisonTables.demographics.forEach((item) => {
        sheet3.addRow({
          population: item.population || "",
          papers: Array.isArray(item.papers) ? item.papers.join("; ") : item.papers || "",
          sampleSize: item.sampleSize || "",
        });
      });

      sheet3.getRow(1).font = { bold: true };
      sheet3.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE0E0E0" },
      };
    }

    // Sheet 4: Findings Table
    if (gapAnalysis.comparisonTables?.findings?.length > 0) {
      const sheet4 = workbook.addWorksheet("Findings");
      sheet4.columns = [
        { header: "Finding", key: "finding", width: 60 },
        { header: "Papers", key: "papers", width: 50 },
        { header: "Agreement", key: "agreement", width: 15 },
      ];

      gapAnalysis.comparisonTables.findings.forEach((item) => {
        sheet4.addRow({
          finding: item.finding || "",
          papers: Array.isArray(item.papers) ? item.papers.join("; ") : item.papers || "",
          agreement: item.agreement || "",
        });
      });

      sheet4.getRow(1).font = { bold: true };
      sheet4.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE0E0E0" },
      };
    }

    // Sheet 5: Contradictions (Disagreements)
    if (gapAnalysis.contradictions?.length > 0) {
      const sheet5 = workbook.addWorksheet("Contradictions");
      sheet5.columns = [
        { header: "Topic", key: "topic", width: 40 },
        { header: "Paper A Title", key: "paperATitle", width: 50 },
        { header: "Paper A Position", key: "paperAPosition", width: 60 },
        { header: "Paper B Title", key: "paperBTitle", width: 50 },
        { header: "Paper B Position", key: "paperBPosition", width: 60 },
        { header: "Disagreement Reason", key: "disagreementReason", width: 60 },
        { header: "Context", key: "context", width: 40 },
      ];

      gapAnalysis.contradictions.forEach((item) => {
        sheet5.addRow({
          topic: item.topic || "",
          paperATitle: item.paperA?.title || "",
          paperAPosition: item.paperA?.position || "",
          paperBTitle: item.paperB?.title || "",
          paperBPosition: item.paperB?.position || "",
          disagreementReason: item.disagreementReason || "",
          context: item.context || "",
        });
      });

      sheet5.getRow(1).font = { bold: true };
      sheet5.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE0E0E0" },
      };
    }

    // Sheet 6: Internal Tensions
    if (gapAnalysis.internalTensions?.length > 0) {
      const sheet6 = workbook.addWorksheet("Internal Tensions");
      sheet6.columns = [
        { header: "Topic", key: "topic", width: 40 },
        { header: "Paper Title", key: "paperTitle", width: 50 },
        { header: "Claim", key: "claim", width: 60 },
        { header: "Acknowledged Limitation", key: "limitation", width: 60 },
        { header: "Tension Reason", key: "tensionReason", width: 60 },
        { header: "Context", key: "context", width: 40 },
      ];

      gapAnalysis.internalTensions.forEach((item) => {
        sheet6.addRow({
          topic: item.topic || "",
          paperTitle: item.paperA?.title || "",
          claim: item.paperA?.position || "",
          limitation: item.paperB?.position || "",
          tensionReason: item.disagreementReason || "",
          context: item.context || "",
        });
      });

      sheet6.getRow(1).font = { bold: true };
      sheet6.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE0E0E0" },
      };
    }

    // Generate buffer
    const buffer = await workbook.xlsx.writeBuffer();

    // Return as downloadable file
    return new NextResponse(buffer, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="cicadus-analysis-${jobId}.xlsx"`,
      },
    });
  } catch (error) {
    console.error("Error exporting to Excel:", error);
    return NextResponse.json(
      { error: "Failed to export to Excel" },
      { status: 500 }
    );
  }
}

