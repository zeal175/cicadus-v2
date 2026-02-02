import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from "docx";

/**
 * Export research report to DOCX format
 * GET /api/research/export/docx?jobId=xxx
 */
export async function GET(request) {
  try {
    const cookieStore = await cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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
    const query = result.query || "Research Query";
    const enhancedSummary = result.enhancedSummary || {};
    const gapAnalysis = enhancedSummary.gapAnalysis || {};
    // Support both old structure (papers) and new structure (essentialPapers + additionalPapers)
    const papers = result.papers || 
                   (result.essentialPapers && result.additionalPapers 
                     ? [...(result.essentialPapers || []), ...(result.additionalPapers || [])]
                     : result.essentialPapers || result.additionalPapers || []);

    // Helper to strip HTML/markdown
    const stripMarkdown = (text) => {
      if (!text) return "";
      return text
        .replace(/#{1,6}\s+/g, "") // Headers
        .replace(/\*\*(.*?)\*\*/g, "$1") // Bold
        .replace(/\*(.*?)\*/g, "$1") // Italic
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1") // Links
        .replace(/¹|²|³|⁴|⁵|⁶|⁷|⁸|⁹|¹⁰/g, "") // Superscripts
        .trim();
    };

    // Helper to truncate long text for concise document
    const truncateText = (text, maxLength = 500) => {
      if (!text) return "";
      if (text.length <= maxLength) return text;
      return text.substring(0, maxLength) + "...";
    };

    // Helper to create text runs with formatting
    const createText = (text, options = {}) => {
      if (!text) return "";
      const { bold = false, italic = false, size = 22 } = options;
      return new TextRun({
        text: String(text),
        bold,
        italics: italic,
        size: size * 2, // docx uses half-points
      });
    };

    // Build document sections
    const children = [];

    // Title
    const reportTitle = enhancedSummary.title || query;
    children.push(
      new Paragraph({
        text: reportTitle,
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.CENTER,
        spacing: { after: 400 },
      })
    );

    // Summary Section
    if (enhancedSummary.prelude) {
      children.push(
        new Paragraph({
          children: [createText(truncateText(stripMarkdown(enhancedSummary.prelude), 400))],
          spacing: { after: 200 },
        })
      );
    }

    if (enhancedSummary.keyFindings) {
      children.push(
        new Paragraph({
          text: "Key Findings",
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 200, after: 200 },
        }),
        new Paragraph({
          children: [createText(truncateText(stripMarkdown(enhancedSummary.keyFindings), 600))],
          spacing: { after: 200 },
        })
      );
    }

    if (enhancedSummary.challengesAndLimitations) {
      children.push(
        new Paragraph({
          text: "Challenges & Limitations",
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 200, after: 200 },
        }),
        new Paragraph({
          children: [createText(truncateText(stripMarkdown(enhancedSummary.challengesAndLimitations), 400))],
          spacing: { after: 200 },
        })
      );
    }

    if (enhancedSummary.futureDirections) {
      children.push(
        new Paragraph({
          text: "Future Directions",
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 200, after: 200 },
        }),
        new Paragraph({
          children: [createText(truncateText(stripMarkdown(enhancedSummary.futureDirections), 400))],
          spacing: { after: 200 },
        })
      );
    }

    // Gap Analysis Section
    if (gapAnalysis.explicitFutureResearch?.length > 0 || 
        gapAnalysis.comparisonTables?.methodologies?.length > 0 ||
        gapAnalysis.comparisonTables?.findings?.length > 0) {
      
      children.push(
        new Paragraph({
          text: "Research Landscape Summary",
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 400, after: 300 },
        })
      );

      // Future Research Statements (top 5 only)
      if (gapAnalysis.explicitFutureResearch?.length > 0) {
        children.push(
          new Paragraph({
            text: "Future Research Statements",
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 200, after: 200 },
          })
        );

        gapAnalysis.explicitFutureResearch.slice(0, 5).forEach((item, idx) => {
          const statement = truncateText(item.statement || "", 200);
          children.push(
            new Paragraph({
              children: [
                createText(`${idx + 1}. `, { bold: true }),
                createText(statement),
              ],
              spacing: { after: 100 },
            }),
            new Paragraph({
              children: [
                createText(`— ${item.paperTitle || ""} (${item.paperYear || ""})`, { italic: true, size: 20 }),
              ],
              indent: { left: 400 },
              spacing: { after: 150 },
            })
          );
        });
      }

      // Methodologies (top 5 only)
      if (gapAnalysis.comparisonTables?.methodologies?.length > 0) {
        children.push(
          new Paragraph({
            text: "Key Methodologies",
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 200, after: 200 },
          })
        );

        gapAnalysis.comparisonTables.methodologies.slice(0, 5).forEach((item) => {
          const desc = truncateText(item.description || "", 150);
          children.push(
            new Paragraph({
              children: [
                createText(`• ${item.method || ""}`, { bold: true }),
              ],
              spacing: { after: 100 },
            })
          );
          if (desc) {
            children.push(
              new Paragraph({
                children: [createText(desc, { size: 20 })],
                indent: { left: 400 },
                spacing: { after: 150 },
              })
            );
          }
        });
      }

      // Key Findings (top 5 only)
      if (gapAnalysis.comparisonTables?.findings?.length > 0) {
        children.push(
          new Paragraph({
            text: "Key Findings",
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 200, after: 200 },
          })
        );

        gapAnalysis.comparisonTables.findings.slice(0, 5).forEach((item, idx) => {
          const finding = truncateText(item.finding || "", 200);
          children.push(
            new Paragraph({
              children: [
                createText(`${idx + 1}. `, { bold: true }),
                createText(finding),
              ],
              spacing: { after: 150 },
            })
          );
        });
      }
    }

    // Papers List - Just titles
    if (papers.length > 0) {
      children.push(
        new Paragraph({
          text: "Papers",
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 400, after: 200 },
        })
      );

      papers.forEach((paper, idx) => {
        const title = paper.title || "Untitled";
        children.push(
          new Paragraph({
            children: [
              createText(`${idx + 1}. `, { size: 20 }),
              createText(title, { size: 22 }),
            ],
            spacing: { after: 100 },
          })
        );
      });
    }

    // Create document
    const doc = new Document({
      sections: [
        {
          properties: {},
          children: children,
        },
      ],
    });

    // Generate DOCX buffer
    const buffer = await Packer.toBuffer(doc);

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="cicadus-report-${jobId}.docx"`,
      },
    });
  } catch (error) {
    console.error("Error exporting to DOCX:", error);
    return NextResponse.json(
      { error: "Failed to export to DOCX", details: error.message },
      { status: 500 }
    );
  }
}

