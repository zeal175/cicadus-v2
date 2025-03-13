import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

export async function POST(request) {
    try{
        const { content } = await request.json();
        if(!content || typeof content !== "string") {
            return NextResponse.json(
                { error: "A valid content is required." },
                { status: 400 }
            );
        }

        const prompt = `Generate a concise conversation summarizing the following content:\n\n${content}`;
        const result = await model.generateContent(prompt);
        const title = (await result.response.text()).trim();
        return NextResponse.json({ title });
    } catch(error) {
        console.error("Failed to generate title:", error);
        return NextResponse.json(
            { error: error.message || "Internal server error" },
            { status: 500 }
        );
    }
}