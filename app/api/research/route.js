import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { extractTopic } from "@/lib/topicExtractor";
import { searchArxiv } from "@/lib/paper_search/arxiv";
import { searchCrossref } from "@/lib/paper_search/crossref";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { supabase } from "@/lib/supabase";
import { cachePapers } from "@/lib/utils/paperLookup";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-lite" });

async function generateWithRetry(model, prompt, retries = 3, delay = 2000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const result = await model.generateContent(prompt);
      return result;
    } catch (err) {
      if (err.message?.includes("503") && attempt < retries) {
        console.warn(`Gemini overload, retrying in ${delay}ms (attempt ${attempt})...`);
        await new Promise(res => setTimeout(res, delay));
        delay *= 2;
      } else {
        throw err;
      }
    }
  }
}

function normalizeAuthors(authors) {
  if (Array.isArray(authors)) {
    if (authors.every(a => typeof a === "string")) return authors;
    if (authors.every(a => typeof a === "object" && a?.name)) return authors.map(a => a.name);
  }
  if (typeof authors === "string") {
    return authors.split(/[,;]/).map(a => a.trim()).filter(Boolean);
  }
  return ["Unknown Author"];
}

export async function POST(request) {
  console.time("🔄 /api/research");

  try {
    const requestBody = await request.json();
    const count = Math.min(requestBody.count || 5, 5);
    const { message, topic: passedTopic, fileContent, fileName } = requestBody;

    if (!message || typeof message !== "string") {
      return NextResponse.json({ error: "A valid message is required." }, { status: 400 });
    }

    let prompt = message;
    if (fileContent) {
      prompt = `File content from "${fileName}":\n\n${fileContent}\n\n${message}`;
    }

    const topic = passedTopic || await extractTopic(prompt);
    console.log("🧠 Extracted topic:", topic);

    let papers = [];
    const arxivPapers = await searchArxiv(topic, count);
    if (arxivPapers?.length) {
      papers = arxivPapers;
    } else {
      const crossrefPapers = await searchCrossref(topic);
      if (crossrefPapers?.length) {
        papers = crossrefPapers;
      } else {
        papers = await getPaperResults(topic);
      }
    }

    if (!papers?.length) {
      const fallback = await generateWithRetry(model, "No papers could be found for this query.");
      return NextResponse.json({
        content: await fallback.response.text(),
        id: crypto.randomUUID(),
        intent: "research"
      });
    }

    cachePapers(papers);

    // ⏩ Parallel Supabase upserts
    await Promise.all(
      papers.map(async (paper) => {
        const id = paper.id || paper.doi || crypto.randomUUID();
        const authors = normalizeAuthors(paper.authors);
        const doi = paper.doi || id;

        const payload = {
          id,
          doi,
          title: paper.title || "Untitled",
          authors: authors.join(", "),
          abstract: paper.abstract?.slice(0, 1000) || "No abstract provided",
          year: isNaN(new Date(paper.year)) ? paper.year : new Date(paper.year).toLocaleDateString("en-US", {
            year: "numeric", month: "short", day: "numeric"
          }),
          citations: paper.citations || null,
          reference_data: paper.references || null,
          link: paper.doi?.startsWith("http") ? paper.doi : `https://doi.org/${paper.doi || id}`,
          topic
        };

        const { error } = await supabase.from("research_papers").upsert(payload, { onConflict: "id" });
        if (error) console.error("❌ Upsert error:", error);
      })
    );

    const finalPrompt = `You are Cicadus, an advanced research assistant. The user asked: "${message}".

Based on their query, you have found the following relevant research papers.

Your task is to generate a JSON response with two fields: "prelude" and "conclusion".

1.  **prelude**: A 1-2 sentence introduction to the papers. It should directly address the user's query: "${message}".
2.  **conclusion**: A 1-2 sentence conclusion that summarizes the findings and suggests a clear next step, like asking to explain a concept or generate a citation tree for a specific paper.

Do not include the paper summaries in your response. Only provide the JSON object.

Example response:
{
  "prelude": "I found several papers on using reinforcement learning for chatbot development that should help you.",
  "conclusion": "These papers cover the fundamentals of the topic. Would you like me to elaborate on any of them, or perhaps create a citation tree for one?"
}`;
    
    const result = await generateWithRetry(model, finalPrompt);
    const text = await result.response.text();
    const cleanedText = text.replace(/```json/g, "").replace(/```/g, "").trim();
    const generatedResponse = JSON.parse(cleanedText);

    console.timeEnd("🔄 /api/research");

    return NextResponse.json({
      ...generatedResponse,
      id: crypto.randomUUID(),
      papers,
      topic,
      intent: "research"
    });

  } catch (error) {
    console.error("❌ Research API Error:", error);
    return NextResponse.json({
      error: {
        message: error.message || "Internal server error",
        type: error.name || "UnknownError",
        details: {
          timestamp: new Date().toISOString(),
          requestId: crypto.randomUUID()
        }
      }
    }, { status: 500 });
  }
}
