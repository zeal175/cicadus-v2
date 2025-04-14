import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { extractTopic } from "@/lib/topicExtractor";
import { searchArxiv } from "@/lib/paper_search/arxiv";
import { searchCrossref } from "@/lib/paper_search/crossref";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { supabase } from "@/lib/supabase";
import { cachePapers } from "@/lib/utils/paperLookup"; // cache helper

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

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

function formatPaper(paper, index) {
  return `Paper ${index + 1}:
Title: ${paper.title || "No Title"}
Authors: ${Array.isArray(paper.authors) ? paper.authors.join(", ") : "Unknown Authors"}
Year: ${paper.year || "Unknown"}
Abstract: ${paper.abstract || "No abstract available"}
Citations: ${paper.citations || "N/A"}
Link: ${paper.doi?.startsWith("http") ? paper.doi : `https://doi.org/${paper.doi || ""}`}`.trim();
}

export async function POST(request) {
  let requestBody;
  try {
    requestBody = await request.json();
    const count = requestBody.count || 5;

    const { message, topic: passedTopic, needsClarification, fileContent, fileName } = requestBody;

    if (!message || typeof message !== "string") {
      return NextResponse.json({ error: "A valid message is required." }, { status: 400 });
    }

    let prompt = message;
    if (fileContent) {
      prompt = `File content from \"${fileName}\":\n\n${fileContent}\n\n${message}`;
    }

    const topic = passedTopic || await extractTopic(prompt);
    console.log("Extracted topic:", topic);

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

    for (const paper of papers) {
      const id = paper.id || paper.doi || crypto.randomUUID();
      const authors = normalizeAuthors(paper.authors);
      const doi = paper.doi || id;

      const payload = {
        id,
        doi,
        title: paper.title || "Untitled",
        authors: authors.join(", "),
        abstract: paper.abstract || "No abstract provided",
        year: isNaN(new Date(paper.year)) ? paper.year : new Date(paper.year).toLocaleDateString("en-US", {
          year: "numeric", month: "short", day: "numeric"
        }),
        citations: paper.citations || null,
        reference_data: paper.references || null,
        link: paper.doi?.startsWith("http") ? paper.doi : `https://doi.org/${paper.doi || id}`,
        topic
      };

      const { error } = await supabase.from("research_papers").upsert(payload, { onConflict: "id" });
      if (error) console.error("Upsert error:", error);
    }

    const paperData = papers.map(formatPaper).join("\n\n");
    const finalPrompt = `You're Cicadus, an advanced research assistant. The user asked:

    "${message}"
    
    Here are relevant research papers. For each one, return a human-friendly summary with:
    
    - **Title**
    - **Authors**
    - **Year**
    - **Abstract (simplified in 1–2 sentences)**
    
    Papers:
    ${papers
      .map((paper, index) => {
        const title = paper.title || "Untitled";
        const authors = Array.isArray(paper.authors) ? paper.authors.join(", ") : "Unknown Authors";
        const year = paper.year || "Unknown Year";
        const abstract = paper.abstract || "No abstract available";
    
        return `Paper ${index + 1}:
    Title: ${title}
    Authors: ${authors}
    Year: ${year}
    Abstract: ${abstract}`;
      })
      .join("\n\n")}
    
    Now summarize each abstract in simpler terms. Present your response clearly, and suggest a helpful follow-up — for example:
    
    > “Would you like me to generate a citation tree for one of these papers?”`;
    
    const result = await generateWithRetry(model, finalPrompt);
    const summary = await result.response.text();

    return NextResponse.json({
      content: summary,
      id: crypto.randomUUID(),
      papers,
      topic,
      intent: "research"
    });

  } catch (error) {
    console.error("Research API Error:", error);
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
