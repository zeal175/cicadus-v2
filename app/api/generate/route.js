import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

export async function POST(req) {
  try {
    const { prompt } = await req.json();
    const result = await model.generateContent(prompt);
    const geminiReply = result.response.text().trim();

    return new Response(geminiReply, {
      status: 200,
      headers: { "Content-Type": "text/plain" }, // Set response as plain text
    });

      
  } catch (error) {
    console.error("Error generating content:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
