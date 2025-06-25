import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-lite" });

export async function POST(req) {
  try {
    const { prompt, type } = await req.json();
    
    // Adjust prompt based on request type
    const finalPrompt = type === 'tree' 
      ? `${prompt}. Please provide a detailed citation tree showing how this paper has influenced subsequent research and its key citations. Focus on the most important papers that built upon this work.`
      : prompt;

    const result = await model.generateContent(finalPrompt);
    const response = result.response.text().trim();

    return new Response(JSON.stringify({
      analysis: response
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error generating content:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
