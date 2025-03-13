import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { isResearchQuery } from "@/lib/queryClassifier";
import { extractTopic } from "@/lib/topicExtractor";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { generateResponse } from "@/lib/responseGenerator";


const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash"});

export async function POST(request) {
    try{
      const { message, fileContent, fileName } = await request.json();

        if (!message || typeof message !== "string") {
            return NextResponse.json(
              { error: "A valid message is required." },
              { status: 400 }
            );
          }
        let prompt = message;
        if (fileContent) {
            prompt = `File content from "${fileName}":\n\n${fileContent}\n\n${prompt || 'Please analyze this file content and provide a comprehensive summary.'}`
        }   

        if(!isResearchQuery(message)) {
            const result = await model.generateContent(message);
            const geminiReply = result.response.text().trim();
            return NextResponse.json({ result: geminiReply});
        }

        const topic = extractTopic(message);
        const papers = await getPaperResults(topic);
        const finalResponse = generateResponse(papers, topic);

        return NextResponse.json({
          content: finalResponse,
          id: crypto.randomUUID(),
        });

    } catch (error) {
        console.error("API Error:", error);
        return NextResponse.json(
          { error: error.message || "Internal server error" },
          { status: 500 }
        );
      }
}