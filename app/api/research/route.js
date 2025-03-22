import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { extractTopic } from "@/lib/topicExtractor";
import { searchArxiv } from "@/lib/paper_search/arxiv";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { supabase } from "@/lib/supabase";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

// Helper to format a single paper's information
function formatPaper(paper, index) {
  const title = paper.title || "No Title";
  const authors = Array.isArray(paper.authors)
    ? paper.authors.join(", ")
    : "Unknown Authors";
  const abstract = paper.abstract || "No abstract available.";
  const year = paper.year || "Unknown Year";
  const citations = paper.citations || "N/A";
  let link = "No link available";

  if (paper.source === "Arxiv") {
    if (paper.doi) {
      link = paper.doi.startsWith("http")
        ? paper.doi
        : `https://arxiv.org/abs/${paper.doi}`;
    }
  } else {
    if (paper.doi) {
      link = `${paper.doi}`;
    }
  }
  return `Paper ${index + 1}:
Title: ${title}
Authors: ${authors}
Year: ${year}
Abstract: ${abstract}
Citations: ${citations}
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


    // Upsert each paper into Supabase
    for (const paper of papers) {
      const { title, authors, abstract, year, citations, references, doi, source } = paper;
      let link = "No link available";
      if (source === "Arxiv") {
        if (doi) {
          link = doi.startsWith("http") ? doi : `https://arxiv.org/abs/${doi}`;
        }
      } else {
        if (doi) {
          link = `https://doi.org${doi}`;
        }
      }
      const payload = {
        id: paper.id, // use the internal paper identifier if available
        title,
        authors: Array.isArray(authors) ? authors.join(", ") : (authors || "Unknown Authors"),
        abstract,
        year,
        citations,
        references, // Ensure this is JSON-serializable
        link,
        topic,
      };

      const { data, error } = await supabase
        .from("research_papers")
        .upsert(payload, {
          onConflict: "title",
          ignoreDuplicates: true,
        })
        .select("*");

      if (error) {
        console.error("Upsert error:", error);
      } else {
        console.log("Inserted or skipped paper:", data);
      }
    }

    // Build the final prompt for Gemini
    const finalPrompt = `User Query: ${message}\n\nRetrieved Research Papers:\n${paperDataString}\n\nUsing the above research data, please generate a comprehensive answer that includes the actual title, authors, a simplified abstract, and link for each paper. Also, provide suggestions on which papers might best support further research on this topic.`;
    console.log("Constructed final prompt for Gemini:", finalPrompt);

    // Call Gemini's generative model with the final prompt
    const result = await model.generateContent(finalPrompt);
    const responseText = await result.response.text();
    console.log("Received response from Gemini:", responseText);

    // Build citation tree using the first paper as the root (using id or doi)
    const rootIdentifier = papers[0].id || papers[0].doi;
    const citationTree = buildCitationTree(rootIdentifier, papers);
    console.log("Built citation tree:", citationTree);

    // Return the research response along with the citation tree data
    return NextResponse.json({
      content: responseText,
      id: crypto.randomUUID(),
      citationTree,
    });
  } catch (error) {
    console.error("Research API Error:", error);
    return NextResponse.json(
      { error: error.message || "Internal server error" },
      { status: 500 }
    );
  }
}
