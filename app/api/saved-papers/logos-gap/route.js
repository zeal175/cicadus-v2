import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { requireAuth } from "@/lib/authGuard";
import { handleApiError } from "@/lib/apiErrorHandler";
import { fetchPapersForLogos } from "@/lib/logosPaperContent";
import {
  getCachedConflictsForPapers,
  savePaperRelationship,
} from "@/lib/paperConflictWorkflow";

export const maxDuration = 120;

function buildGapPrompt(papers, cachedConflicts = []) {
  const paperList = papers
    .map((p) => {
      const card = p.synthesisCard;
      const bodyExcerpt = p.bodyText.length > 100
        ? p.bodyText.substring(0, 3000)
        : p.abstract.substring(0, 1000);

      return `Paper ${p.index}: "${p.title}" (${p.year || "n.d."})
${card?.research_question ? `Research question: ${card.research_question}` : ""}
${card?.methodology ? `Methodology: ${card.methodology}` : ""}
${card?.key_finding ? `Key finding: ${card.key_finding}` : ""}
${card?.limitation ? `Limitation: ${card.limitation}` : ""}
${!card ? `Content:\n${bodyExcerpt}` : ""}`.trim();
    })
    .join("\n\n---\n\n");

  const indexByPaperId = new Map(papers.map((paper) => [paper.savedPaperId, paper.index]));
  const knownConflictBlock = cachedConflicts.length
    ? cachedConflicts.map((relationship) => {
        const paperAIndex = indexByPaperId.get(relationship.paper_a_id);
        const paperBIndex = indexByPaperId.get(relationship.paper_b_id);
        return [
          `Paper ${paperAIndex} vs Paper ${paperBIndex}`,
          `Type: ${relationship.conflict_type || "conflict"}`,
          `Paper A evidence: ${relationship.evidence_a || "not stored"}`,
          `Paper B evidence: ${relationship.evidence_b || "not stored"}`,
          `Explanation: ${relationship.evidence || "not stored"}`,
        ].join("\n");
      }).join("\n\n")
    : "None cached.";

  return `You are a research gap analyst. Analyze the following set of ${papers.length} papers and identify three types of research gaps.

PAPERS:
${paperList}

KNOWN, PREVIOUSLY VERIFIED CONFLICTS:
${knownConflictBlock}

Identify gaps in three categories:

1. UNSTUDIED GAPS: Topics, populations, contexts, or questions that none of the papers address but are implied by the literature.
2. CONTRADICTIONS: Places where papers reach conflicting conclusions and no paper resolves the disagreement.
3. METHODOLOGICAL GAPS: Cases where the set relies heavily on one method, leaving blind spots (e.g., all surveys, no longitudinal studies, no qualitative work).

Return ONLY valid JSON matching this exact schema:
{
  "unstudied": [
    {
      "gap": "Plain language description of the unstudied area",
      "paper_indices": [1, 4],
      "research_question": "A specific, citation-ready research question that would fill this gap"
    }
  ],
  "contradictions": [
    {
      "gap": "Plain language description of what is being contradicted",
      "paper_a_index": 3,
      "paper_b_index": 8,
      "paper_a_claim": "One-sentence summary of paper A's position",
      "paper_b_claim": "One-sentence summary of paper B's position",
      "research_question": "A specific research question that would resolve this contradiction"
    }
  ],
  "methodological": [
    {
      "gap": "Plain language description of the methodological blind spot",
      "paper_indices": [1, 2, 3, 4, 5],
      "dominant_method": "The method that dominates",
      "missing_method": "The method type that is absent",
      "research_question": "A specific research question using the missing method"
    }
  ]
}

Rules:
- Be specific. Name the papers by index. Quote actual claims.
- Include every known conflict above in the contradictions output and add a research question that could resolve it.
- You may add new contradictions only when both supplied paper texts clearly support them.
- Each research_question must be one sentence, usable as a PhD thesis question.
- Return 1-4 items per category. Do not pad with weak findings.
- If a category has no genuine gaps, return an empty array.
- Return ONLY the JSON object, no prose before or after.`;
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
    if (papers.length < 2) {
      return NextResponse.json(
        { error: "Upload at least 2 papers to run gap analysis." },
        { status: 400 }
      );
    }

    // Require at least 2 papers with usable content
    const papersWithContent = papers.filter(
      (p) => p.bodyText.length > 100 || p.synthesisCard || p.abstract.length > 50
    );
    if (papersWithContent.length < 2) {
      return NextResponse.json(
        { error: "Papers are still being processed. Please wait a moment and try again." },
        { status: 400 }
      );
    }

    const paperIds = papers.map((paper) => paper.savedPaperId);
    const cachedConflicts = await getCachedConflictsForPapers({
      userId: user.id,
      paperIds,
    });

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: buildGapPrompt(papers, cachedConflicts) }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 4000 },
    });

    const responseText = result.response.text();
    let gapData;
    try {
      const cleaned = responseText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      gapData = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
    } catch (parseErr) {
      console.error("[logos-gap] JSON parse failed:", parseErr.message);
      console.error("[logos-gap] Raw Gemini response (first 600):", responseText.substring(0, 600));
      return NextResponse.json(
        { error: "Gap analysis produced an unreadable response. Try again." },
        { status: 500 }
      );
    }

    // Resolve paper indices → full paper references
    const paperByIndex = new Map(papers.map((p) => [p.index, p]));
    const resolve = (idx) => {
      const p = paperByIndex.get(idx);
      return p ? { savedPaperId: p.savedPaperId, title: p.title, year: p.year } : null;
    };

    const unstudied = (gapData.unstudied || []).map((g) => ({
      ...g,
      papers: (g.paper_indices || []).map(resolve).filter(Boolean),
    }));

    const contradictions = (gapData.contradictions || []).map((g) => ({
      ...g,
      paper_a: resolve(g.paper_a_index),
      paper_b: resolve(g.paper_b_index),
    }));

    await Promise.allSettled(
      contradictions
        .filter((item) =>
          item.paper_a?.savedPaperId &&
          item.paper_b?.savedPaperId &&
          item.paper_a.savedPaperId !== item.paper_b.savedPaperId
        )
        .map((item) => savePaperRelationship({
          userId: user.id,
          paperAId: item.paper_a.savedPaperId,
          paperBId: item.paper_b.savedPaperId,
          relationship: {
            related: true,
            intent: "CRITIQUE",
            conflict: true,
            conflict_type: "direct_contradiction",
            evidence: item.gap || "Contradiction identified during Logos gap analysis.",
            evidence_a: item.paper_a_claim || "",
            evidence_b: item.paper_b_claim || "",
            confidence: 0.7,
            comparison_basis: {
              source: "logos_gap",
              researchQuestion: item.research_question || null,
            },
          },
        }))
    );

    const methodological = (gapData.methodological || []).map((g) => ({
      ...g,
      papers: (g.paper_indices || []).map(resolve).filter(Boolean),
    }));

    return NextResponse.json({ unstudied, contradictions, methodological, paperCount: papers.length });
  } catch (error) {
    return handleApiError(error, "logos-gap POST");
  }
}
