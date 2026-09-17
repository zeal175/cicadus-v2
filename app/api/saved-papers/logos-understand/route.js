import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { requireAuth } from "@/lib/authGuard";
import { handleApiError } from "@/lib/apiErrorHandler";
import { fetchPapersForLogos } from "@/lib/logosPaperContent";

export const maxDuration = 120;

function buildUnderstandPrompt(papers) {
  const paperList = papers
    .map((p) => {
      const card = p.synthesisCard;
      // Use synthesis card fields if available, otherwise fall back to body text
      const rq = card?.research_question || "";
      const method = card?.methodology || "";
      const finding = card?.key_finding || "";
      const limitation = card?.limitation || "";

      // Body text: prefer abstract + first portion of full body
      const bodyExcerpt = p.bodyText.length > 100
        ? p.bodyText.substring(0, 3000)
        : p.abstract.substring(0, 1000);

      return `[${p.index}] "${p.title}" (${p.year || "n.d."})
${rq ? `Research question: ${rq}` : ""}
${method ? `Methodology: ${method}` : ""}
${finding ? `Key finding: ${finding}` : ""}
${limitation ? `Limitation: ${limitation}` : ""}
${!card ? `Abstract/Content:\n${bodyExcerpt}` : ""}`.trim();
    })
    .join("\n\n---\n\n");

  return `You are a research synthesis expert. Analyze this set of ${papers.length} academic papers and produce a structured collective synthesis.

PAPERS:
${paperList}

Produce a structured synthesis. Use inline citation markers like [1], [2], [3] to reference specific papers — every claim must cite at least one paper.

Return ONLY valid JSON matching this exact schema:
{
  "dominant_argument": "The central claim that most papers in this set are making. 2-3 sentences. Must include inline citations like [1][3].",
  "secondary_tension": "A conflicting or alternative perspective held by a minority of papers. 1-2 sentences with citations. null if no genuine tension exists.",
  "methodological_pattern": "Description of the dominant research methods used across papers. Note any absence of methods. 1-2 sentences with citations.",
  "agreements": [
    "Specific point A that papers agree on [1][4][7]",
    "Specific point B [2][3]"
  ],
  "disagreements": [
    "Specific point where papers diverge [3][8]"
  ],
  "cited_indices": [1, 2, 3]
}

Rules:
- Every string must cite papers by index in brackets: [1], [2][5], etc.
- agreements: 3-5 concrete points, not vague generalities
- disagreements: 1-3 specific conflicts. Empty array if papers broadly agree.
- cited_indices: flat array of all paper index numbers actually referenced
- Return ONLY the JSON object. No prose before or after.`;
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

    console.log("[logos-understand] papers:", papers.map(p => ({
      index: p.index,
      title: p.title.substring(0, 40),
      hasAbstract: p.abstract.length > 50,
      bodyTextLen: p.bodyText.length,
      hasSynthesisCard: !!p.synthesisCard,
    })));

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const prompt = buildUnderstandPrompt(papers);
    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 6000 },
    });

    const responseText = result.response.text();
    console.log("[logos-understand] raw response (first 400):", responseText.substring(0, 400));

    let synthesisData;
    try {
      const cleaned = responseText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      synthesisData = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
    } catch (parseErr) {
      console.error("[logos-understand] parse failed:", parseErr.message);
      console.error("[logos-understand] full response:", responseText);
      return NextResponse.json(
        { error: "Synthesis produced an unreadable response. Try again." },
        { status: 500 }
      );
    }

    const paperByIndex = new Map(papers.map((p) => [p.index, p]));
    const citations = (synthesisData.cited_indices || [])
      .map((idx) => {
        const p = paperByIndex.get(idx);
        return p ? { index: idx, savedPaperId: p.savedPaperId, title: p.title, year: p.year } : null;
      })
      .filter(Boolean);

    return NextResponse.json({
      dominant_argument: synthesisData.dominant_argument || null,
      secondary_tension: synthesisData.secondary_tension || null,
      methodological_pattern: synthesisData.methodological_pattern || null,
      agreements: Array.isArray(synthesisData.agreements) ? synthesisData.agreements : [],
      disagreements: Array.isArray(synthesisData.disagreements) ? synthesisData.disagreements : [],
      citations,
      paperCount: papers.length,
    });
  } catch (error) {
    return handleApiError(error, "logos-understand POST");
  }
}
