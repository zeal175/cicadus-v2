import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { isResearchQuery } from "@/lib/queryClassifier";
import { extractTopic } from "@/lib/topicExtractor";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { generateResponse } from "@/lib/responseGenerator";


const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

export async function POST(request) {
  try {
    console.log("Request received.");
    const { message, fileContent, fileName } = await request.json();
    

    if (!message || typeof message !== "string") {
      return NextResponse.json(
        { error: "A valid message is required." },
        { status: 400 }
      );
    }

    let prompt = message;
    if (fileContent) {
      prompt = `File content from "${fileName}":\n\n${fileContent}\n\n${message}`;
    }
    console.log("Constructed prompt:", prompt);

    const topic = extractTopic(prompt);
    console.log("Extracted topic:", topic);
    const papers = await getPaperResults(topic);
    console.log("Retrieved papers:", papers);

    let paperDataString = "";
    if (papers && papers.length > 0) {
      paperDataString = papers
      .slice(0,3)
      .map((paper, index) => {
        const title = paper.title || "No Title";
        const authors = paper.authors && paper.authors.length > 0 ? paper.authors.join(", ") : "Unknown Authors";
        const abstract = paper.abstract ||  "No Abstract";
        return `Paper ${index + 1}:\nTitle: ${title}\nAuthors: ${authors}\nAbstract: ${abstract}\n`;
      })
      .join("\n");
    } else {
      paperDataString = `No results found for "${topic}".`;
    }
    console.log("Formatted paper data string:", paperDataString);

    const finalPrompt = `User Query: ${message}\n\nRetrieved Research Papers:\n${paperDataString}\n\n${message}`;
    console.log("Constructed final prompt for Gemini:", finalPrompt);


    const result = await model.generateContent(finalPrompt);
    const responseText = await result.response.text();
    console.log("Received response from Gemini:", responseText);

    return NextResponse.json({
      content: responseText,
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