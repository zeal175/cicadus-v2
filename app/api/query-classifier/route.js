import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

export async function POST(req) {
  const { message } = await req.json();

  const prompt = `
You are an AI system that classifies user messages.

Determine whether the message is:
- A research query (user is asking for research papers, scientific articles, or topics to explore)
- A general chat (user is just chatting, asking questions, or not looking for academic content)

If it's a research query, extract a clean, concise research topic like a paper title.
If it's not, just say it's a chat.

Respond ONLY in the following JSON format:

{
  "intent": "research" or "chat",
  "topic": "..." // optional, only if intent is "research"
}

User Message: "${message}"

JSON Response:
`;

  try {
    const result = await model.generateContent(prompt);
    const text = await result.response.text();
    const parsed = JSON.parse(text);

    if (parsed.intent === "research" && parsed.topic) {
      parsed.topic = parsed.topic.trim().replace(/^["']|["']$/g, "");
    }

    return NextResponse.json(parsed);
  } catch (err) {
    console.error("Query classification failed:", err);
    return NextResponse.json({ intent: "chat" });
  }
}
