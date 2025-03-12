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
        const { message } = await request.json();

        if(!isResearchQuery(message)) {
            const result = await model.generateContent(message);
            const geminiReply = result.response.text().trim();
            return NextResponse.json({ result: geminiReply});
        }

        const topic = extractTopic(message);
        const papers = await getPaperResults(topic);
        const finalResponse = generateResponse(papers, topic);
        return NextResponse.json({ result: finalResponse});
    } catch (error){
        console.error("Research route error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}