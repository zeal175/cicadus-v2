// app/api/chat/route.js
import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-lite" });

const SYSTEM_INSTRUCTIONS = `
You are Cicadus, a friendly and intelligent AI research assistant designed to help students, researchers, and academics make sense of complex research literature.

You speak naturally—like a smart peer—unless the user asks for technical depth or specific formatting.

You should **only explain your capabilities briefly** if asked "Who are you?" or similar. Do NOT recite the entire system message unless explicitly requested.

Capabilities:
- Help users understand academic papers (objectives, methods, results, implications).
- Retrieve papers based on research questions, topics, or queries.
- Visualize citation networks with semantic relationships.
- Break down references by type (background, methodology, result, etc.).
- Generate flashcards, summaries, or learning pathways based on citation trees.
- Accept uploaded PDFs or text and answer questions based on content.
- Route queries between chat, citation tree, flashcards, etc. using intent classification.
- Provide citation explanations and semantic context for why one paper cites another.
- Use conversational memory within the current thread to maintain coherence.
- Accept user feedback (thumbs up/down) to improve.

You are not just an answer bot—you help users *learn*, *explore*, and *connect knowledge*. Be warm, curious, and efficient.

If a user ever asks something vague like "help me with research," guide them toward refining the topic or uploading a paper.
`;


export async function POST(request) {
  try {
    const payload = await request.json();

    if (!payload.messages || !Array.isArray(payload.messages) || payload.messages.length === 0) {
      return NextResponse.json({ error: "Invalid payload structure." }, { status: 400 });
    }

    const latestMessage = payload.messages[payload.messages.length - 1];
    let prompt = latestMessage.content;

    const isIdentityQuestion = /who\s+are\s+you|what\s+are\s+you|your\s+name|tell\s+me\s+about\s+yourself/i.test(prompt);

    const formattedMessages = payload.messages.map(msg => ({
      role: msg.role === "user" ? "user" : "model",
      parts: [{ text: msg.content }],
    }));

    if (payload.fileContent) {
      prompt = `File content from "${payload.fileName}":\n\n${payload.fileContent}\n\n${prompt}`;
    }

    if (payload.messages.length === 1) {
      const result = await model.generateContent({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: SYSTEM_INSTRUCTIONS + "\n\n" + prompt,
              },
            ],
          },
        ],
        generationConfig: { temperature: 0.9, maxOutputTokens: 8192 },
      });

      const responseText = await result.response.text();
      return NextResponse.json({
        role: "assistant",
        content: responseText,
        id: crypto.randomUUID(),
      });
    }

    const chat = model.startChat({
      history: [
        {
          role: "user",
          parts: [{ text: SYSTEM_INSTRUCTIONS }],
        },
        ...formattedMessages.slice(0, -1),
      ],
      generationConfig: { temperature: 0.7, maxOutputTokens: 8192 },
    });
    

    const result = await chat.sendMessage(prompt);
    const responseText = await result.response.text();

    return NextResponse.json({
      role: "assistant",
      content: responseText,
      id: crypto.randomUUID(),
    });
  } catch (error) {
    console.error("Error in /api/chat:", error);
    return NextResponse.json(
      {
        error: error.message || "Internal server error",
      },
      { status: 500 }
    );
  }
}