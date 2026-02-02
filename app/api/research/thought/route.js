import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

/**
 * Generate a single short "chain of thought" line for research loading UI.
 * Query-customized, one sentence, under ~20 words.
 */
export async function POST(request) {
  try {
    const body = await request.json();
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    const phase = typeof body?.phase === "string" ? body.phase.trim() : "Processing...";

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const prompt = `Generate exactly ONE short sentence (under 20 words) describing what is happening in a research pipeline step. It should feel like a "chain of thought" and be customized to the user's query.

CURRENT STEP (backend message): "${phase}"
USER'S RESEARCH QUERY: "${query || 'general research'}"

RULES:
- One sentence only. No bullet, no number, no prefix.
- Use present continuous where natural (e.g. "Assessing...", "Searching for...").
- Mention or imply the user's topic/query so it feels personalized.
- Be specific to the step, not generic.
- Return ONLY the sentence, nothing else.`;

    const result = await model.generateContent(prompt);
    const text = result?.response?.text?.()?.trim() || "";
    const thought = text.replace(/^["']|["']$/g, "").trim() || phase;

    return NextResponse.json({ thought });
  } catch (error) {
    console.warn("Research thought generation failed:", error?.message);
    return NextResponse.json({ thought: "Processing your research..." });
  }
}
