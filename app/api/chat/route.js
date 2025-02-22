import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

// Move API key check outside of the route handler
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  throw new Error("GEMINI_API_KEY is not configured in environment variables");
}

const genAI = new GoogleGenerativeAI(apiKey);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" }); // Note: changed to gemini-pro as gemini-2.0-flash might not be correct

export async function POST(req) {
  try {
    // Extract messages from request body
    const { messages } = await req.json();
    
    // Get the last user message
    const lastUserMessage = messages
      ?.filter((msg) => msg.role === "user")
      .pop()?.content;

    if (!lastUserMessage) {
      return NextResponse.json(
        { error: "No user message found" },
        { status: 400 }
      );
    }

    // Generate response
    const result = await model.generateContent(lastUserMessage);
    const geminiReply = await result.response.text();

    // Return in the format expected by useChat
    return NextResponse.json({
      role: "assistant",
      content: geminiReply.trim(),
      id: Date.now().toString(),
    });

  } catch (error) {
    console.error("Error generating content:", error);
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }
}