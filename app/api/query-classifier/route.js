import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

export async function POST(req) {
  const { message } = await req.json();

  const systemPrompt = `
You are a smart intent classifier for a research assistant app.

Your job is to:
1. Determine whether the user message is a RESEARCH query or GENERAL CHAT.
2. If RESEARCH, extract a clean topic or question suitable for searching academic papers.
3. Format your response as strict JSON (no comments, no preamble).

Rules:
- If the user asks about papers, methods, or research problems: classify as "research".
- If it's a casual chat, coding help, or unclear: classify as "chat".

Respond in this format:
{
  "intent": "research" | "chat",
  "topic": "..." // only if intent is "research"
}

Examples:

User: "Can you show me papers on protein folding?"
→ {
  "intent": "research",
  "topic": "protein folding"
}

User: "How do I center a div in CSS?"
→ {
  "intent": "chat"
}

User: "${message}"
`;

  try {
    const result = await model.generateContent(systemPrompt);
    const raw = await result.response.text();

    const cleaned = raw
      .replace(/```json|```/g, "") // Remove code block formatting
      .trim();

    const parsed = JSON.parse(cleaned);

    if (parsed.intent === "research" && parsed.topic) {
      parsed.topic = parsed.topic.trim().replace(/^["']|["']$/g, "");
    }

    return NextResponse.json(parsed);
  } catch (err) {
    console.error("Query classification failed:", err);
    return NextResponse.json({ intent: "chat" });
  }
}
