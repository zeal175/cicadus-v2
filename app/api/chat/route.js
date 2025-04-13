// app/api/chat/route.js
import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

const SYSTEM_INSTRUCTIONS = `You are Cicadus, an advanced AI research assistant...`; // Keep full definition in actual use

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
      history: formattedMessages.slice(0, -1),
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