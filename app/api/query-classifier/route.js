import { NextResponse } from "next/server";
import { createFailsafeModel, getFallbackResponse } from "@/lib/failsafeHandler";

const model = createFailsafeModel(process.env.GEMINI_API_KEY);

export async function POST(req) {
  const { message } = await req.json();
  const safeMessage = message.replace(/"/g, '\\"');

  const systemPrompt = `
You are an intent classifier for a research assistant app.

Your job is to:
1. Classify the user's message into one of the following:
   - "research" → asking about a research topic or academic papers
   - "citationTree" → asking to view citation relationships for a paper
   - "chat" → casual or non-research conversation

2. If "research", extract a clean, specific topic suitable for paper search.
3. If "citationTree", check if the user clearly mentioned a specific paper title or ID.
4. Mark needsClarification = true if:
   - The topic is too vague (e.g. "AI", "cancer")
   - The user asks for citationTree but doesn't specify a paper

Respond strictly as JSON in this format:
{
  "intent": "research" | "citationTree" | "chat",
  "topic": "...",
  "needsClarification": true | false,
  "reason": "..."
}

User: "${safeMessage}"
`;

  try {
    const result = await model.generateContent(systemPrompt, {
      fallbackResponse: getFallbackResponse('queryClassifier')
    });
    const raw = await result.response.text();
    const cleaned = raw.replace(/```json|```/g, "").trim();
    console.log("📨 Incoming user message:", safeMessage);
    console.log("🤖 Gemini response:", cleaned);

    const parsed = JSON.parse(cleaned);

    if (parsed.intent === "research" && parsed.topic) {
      parsed.topic = parsed.topic.trim().replace(/^["']|["']$/g, "");
    }

    // 🌲 Add index/title extraction for citationTree
    if (parsed.intent === "citationTree") {
      const indexMatch = safeMessage.match(/(?:first|second|third|fourth|fifth|\d+(?:st|nd|rd|th)?|\d+)/i);
      const numberMap = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
      const resolvedIndex = indexMatch ? numberMap[indexMatch[0].toLowerCase()] || parseInt(indexMatch[0]) : null;
      parsed.index = resolvedIndex;

      // Extract quoted title if any
      const quotedTitle = safeMessage.match(/"([^"]+)"/);
      if (quotedTitle) {
        parsed.title = quotedTitle[1];
      }

      console.log("🌲 Parsed citationTree request:", { index: parsed.index, title: parsed.title });
    }

    return NextResponse.json(parsed);
  } catch (err) {
    console.error("❌ Query classification failed:", err);
    return NextResponse.json({
      intent: "chat",
      needsClarification: false,
    });
  }
}

// Prevent GET calls
export async function GET() {
  return NextResponse.json({ error: "GET not supported" }, { status: 405 });
}
