import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { extractTopic } from "@/lib/topicExtractor";
import { searchArxiv } from "@/lib/paper_search/arxiv";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { supabase } from "@/lib/supabase";
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

// Helper to format a single paper's information
function formatPaper(paper, index) {
  const title = paper.title || "No Title";
  const authors = Array.isArray(paper.authors)
    ? paper.authors.join(", ")
    : "Unknown Authors";
  const abstract = paper.abstract || "No abstract available.";
  let link = "No link available";
  if (paper.source === "Arxiv") {
    if (paper.doi) {
      link = paper.doi.startsWith("http") ? paper.doi : `https://arxiv.org/abs/${paper.doi}`;
    }
  } else {
  
    if (paper.doi) {
      link = `${paper.doi}`;
    }
    
  }
  return `Paper ${index + 1}:
Title: ${title}
Authors: ${authors}
Abstract: ${abstract}
Link: ${link}`;
}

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

    // Build the prompt from user query (and file content if available)
    let prompt = message;
    if (fileContent) {
      prompt = `File content from "${fileName}":\n\n${fileContent}\n\n${message}`;
    }
    console.log("Constructed prompt:", prompt);

    // Extract topic from the prompt
    const topic = extractTopic(prompt);
    console.log("Extracted topic:", topic);

    // Query arXiv first
    let papers = await searchArxiv(topic);
    console.log("arXiv results:", papers);

    // If arXiv returns no results, fall back to the aggregator
    if (!papers || papers.length === 0) {
      console.log("No arXiv results; using fallback sources.");
      papers = await getPaperResults(topic);
    } else {
      console.log("Using arXiv results exclusively.");
    }

    // If no papers found at all, return a simple message.
    if (!papers || papers.length === 0) {
      return NextResponse.json({
        content: `No papers found for "${topic}".`,
        id: crypto.randomUUID(),
      });
    }

    // Format paper data: list all papers with details.
    const paperDataString = papers
      .map((paper, idx) => formatPaper(paper, idx))
      .join("\n\n");
    console.log("Formatted paper data string:", paperDataString);
    
    for (const paper of papers) {
      const { title, authors, abstract, link } = paper;
    
      const { data, error } = await supabase
        .from("research_papers")
        .upsert(
          {
            title,
            authors,
            abstract,
            link,
          },
          {
            onConflict: "title", 
            ignoreDuplicates: true, 
          }
        )
        .select("*");
    
      if (error) {
        console.error("Upsert error:", error);
      } else {
        console.log("Inserted or skipped paper:", data);
      }
    }
    

    // Build the final prompt for Gemini
    const finalPrompt = `User Query: ${message}\n\nRetrieved Research Papers:\n${paperDataString}\n\nUsing the above research data, please generate a comprehensive answer that includes the actual title, authors,a simplified abstract and link for each paper. Also, provide suggestions on which papers might best support further research on this topic.`;
    console.log("Constructed final prompt for Gemini:", finalPrompt);

    // Call Gemini's generative model with the final prompt
    const result = await model.generateContent(finalPrompt);
    const responseText = await result.response.text();
    console.log("Received response from Gemini:", responseText);

    return NextResponse.json({
      content: responseText,
      id: crypto.randomUUID(),
    });
  } catch (error) {
    console.error("Research API Error:", error);
    return NextResponse.json(
      { error: error.message || "Internal server error" },
      { status: 500 }
    );
  }
}
