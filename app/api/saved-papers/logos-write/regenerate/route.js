import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { requireAuth } from "@/lib/authGuard";
import { handleApiError } from "@/lib/apiErrorHandler";

export const maxDuration = 60;

const SECTION_LABELS = {
  introduction: "Introduction (80-120 words)",
  thematic_main: "Main Argument — dominant themes across papers (100-150 words)",
  thematic_tension: "Tensions & Contradictions (80-100 words)",
  gap_paragraph: "Research Gap (80-100 words)",
  closing: "Closing — future research directions (60-80 words)",
};

export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    const body = await request.json().catch(() => ({}));
    const { sectionKey, instruction, currentSections, citations } = body;

    if (!sectionKey || !SECTION_LABELS[sectionKey]) {
      return NextResponse.json({ error: "Invalid section key." }, { status: 400 });
    }
    if (!currentSections) {
      return NextResponse.json({ error: "currentSections is required." }, { status: 400 });
    }

    const citationList = (citations || [])
      .map((c) => `${c.inlineRef} — "${c.title}"`)
      .join("\n");

    const otherSections = Object.entries(currentSections)
      .filter(([k]) => k !== sectionKey)
      .map(([k, v]) => `${SECTION_LABELS[k] || k}:\n${v}`)
      .join("\n\n");

    const prompt = `You are rewriting one section of an academic literature review.

CONTEXT (other sections — do not rewrite these, just use for context):
${otherSections}

AVAILABLE CITATIONS:
${citationList || "None provided"}

CURRENT "${SECTION_LABELS[sectionKey]}" SECTION:
${currentSections[sectionKey]}

${instruction ? `INSTRUCTION: ${instruction}` : "Improve this section. Make it clearer, more specific, and better cited."}

Return ONLY the rewritten section text. No JSON, no labels, no preamble. Maintain inline citations like (Author, Year) or [N].`;

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.5, maxOutputTokens: 1000 },
    });

    const newText = result.response.text().trim();
    return NextResponse.json({ [sectionKey]: newText });
  } catch (error) {
    return handleApiError(error, "logos-write-regenerate POST");
  }
}
