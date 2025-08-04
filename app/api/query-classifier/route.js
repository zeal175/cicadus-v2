import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { createFailsafeModel, getFallbackResponse } from "@/lib/failsafeHandler";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-lite" });

export async function POST(req) {
  const { message } = await req.json();
  const safeMessage = message.replace(/"/g, '\\"');

  const systemPrompt = `
You are an intent classifier for a research assistant app.

Your job is to:
1. Classify the user's intent into one of:
   - "research" → explicitly requesting papers/studies/research (e.g., "find papers on...", "suggest research about...", "I need studies on...")
   - "citationTree" → asking to visualize citation relationships for a specific paper (e.g., "show citation tree for...", "citations for paper 3")
   - "chat" → asking for explanations, definitions, comparisons, or general knowledge (e.g., "what is...", "explain...", "how does... work", "define...", "which is better...")

IMPORTANT: Questions starting with "what is", "what are", "how does", "explain", "define" should ALWAYS be "chat", NOT "research".

Examples:
- "What is machine learning?" → chat
- "Explain neural networks" → chat  
- "How does deep learning work?" → chat
- "Define reinforcement learning" → chat
- "Find papers on machine learning" → research
- "Suggest research about neural networks" → research
- "I need studies on deep learning" → research
- "Show citation tree for paper 3" → citationTree
- "Which paper should I read?" → chat
- "Compare these approaches" → chat

2. If intent is "research", extract a clean topic suitable for academic search (e.g., "explainable AI", "protein folding in Alzheimer's").
3. If intent is "citationTree", check whether user clearly specified a paper by index or title.
4. Set needsClarification = true if:
   - Topic is too broad or vague (e.g., "AI", "climate", "biology") AND intent is "research"
   - User asks for citation tree without a specific paper reference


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
