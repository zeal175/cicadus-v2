import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { requireAuth } from "@/lib/authGuard";
import { handleApiError } from "@/lib/apiErrorHandler";
import { fetchPapersForLogos } from "@/lib/logosPaperContent";

export const maxDuration = 120;

function buildWritePrompt(papers) {
  const paperList = papers
    .map((p) => {
      const card = p.synthesisCard;
      const bodyExcerpt = p.bodyText.length > 100
        ? p.bodyText.substring(0, 3000)
        : p.abstract.substring(0, 1000);

      return `[${p.index}] "${p.title}" ${p.inlineRef}
${card?.research_question ? `Research question: ${card.research_question}` : ""}
${card?.methodology ? `Methodology: ${card.methodology}` : ""}
${card?.key_finding ? `Key finding: ${card.key_finding}` : ""}
${card?.limitation ? `Limitation: ${card.limitation}` : ""}
${!card ? `Content:\n${bodyExcerpt}` : ""}`.trim();
    })
    .join("\n\n---\n\n");

  return `You are a research writing assistant. Using only the ${papers.length} papers provided, write a structured academic literature review introduction. Do NOT invent or hallucinate any papers not in the list below.

PAPERS:
${paperList}

Write exactly five sections. Each claim must cite the paper using its inline ref (e.g., "(Smith, 2022)" or "[1]"). No external sources.

Return ONLY valid JSON:
{
  "introduction": "1-2 paragraphs setting up the field and why it matters. Cite papers that define the field. 80-120 words.",
  "thematic_main": "1-2 paragraphs covering the dominant argument across most papers. What do they collectively argue? 100-150 words.",
  "thematic_tension": "1 paragraph covering contradictions or alternative views within the set. If no tension exists, describe methodological variation. 80-100 words.",
  "gap_paragraph": "1 paragraph identifying what remains unstudied, unresolved, or methodologically absent. 80-100 words.",
  "closing": "1 paragraph connecting the identified gap to what future research (including the reader's) should address. Do not claim to know the reader's specific research — frame it as 'future research could...'. 60-80 words.",
  "cited_indices": [1, 2, 3]
}

Rules:
- Total: 400-600 words across all sections
- Every sentence that makes a claim must cite at least one paper
- cited_indices: flat array of paper index numbers actually used
- Return ONLY the JSON object`;
}

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user } = authResult;

    const body = await request.json().catch(() => ({}));
    const selectedPaperIds = Array.isArray(body.selectedPaperIds)
      ? body.selectedPaperIds.filter(Boolean)
      : [];

    const papers = await fetchPapersForLogos(user.id, selectedPaperIds);
    if (papers.length === 0) {
      return NextResponse.json({ error: "No papers found." }, { status: 400 });
    }

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: buildWritePrompt(papers) }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 4000 },
    });

    const responseText = result.response.text();
    let draftData;
    try {
      const cleaned = responseText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      draftData = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
    } catch {
      return NextResponse.json(
        { error: "Draft generation produced an unreadable response. Try again." },
        { status: 500 }
      );
    }

    const paperByIndex = new Map(papers.map((p) => [p.index, p]));
    const citations = (draftData.cited_indices || [])
      .map((idx) => {
        const p = paperByIndex.get(idx);
        return p ? { index: idx, savedPaperId: p.savedPaperId, title: p.title, year: p.year, inlineRef: p.inlineRef } : null;
      })
      .filter(Boolean);

    const sections = {
      introduction: draftData.introduction || "",
      thematic_main: draftData.thematic_main || "",
      thematic_tension: draftData.thematic_tension || "",
      gap_paragraph: draftData.gap_paragraph || "",
      closing: draftData.closing || "",
    };

    return NextResponse.json({ sections, citations, paperCount: papers.length });
  } catch (error) {
    return handleApiError(error, "logos-write POST");
  }
}
