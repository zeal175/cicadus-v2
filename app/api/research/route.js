import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { extractTopic } from "@/lib/topicExtractor";
import { searchArxiv } from "@/lib/paper_search/arxiv";
import { searchCrossref } from "@/lib/paper_search/crossref";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { supabase } from "@/lib/supabase";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";
import { SemanticCitations } from "@/lib/paper_search/semanticCitations";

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

// Helper to extract a clean arXiv ID (supports new-style and old-style IDs)
function extractCleanArxivId(input) {
  if (typeof input !== "string") return input; // fallback

  if (input.startsWith("http")) {
    // Try new-style IDs: e.g. "2502.11312v1"
    let match = input.match(/abs\/(\d{4}\.\d{4,5}(v\d+)?)/);
    if (!match) {
      // Try old-style IDs: e.g. "quant-ph/0406129v1"
      match = input.match(/abs\/([a-z-]+\/\d{7}(v\d+)?)/i);
    }
    if (match) {
      return match[1]; // e.g. "2502.11312v1" or "quant-ph/0406129v1"
    }
  }
  // If there's an "ARXIV:" prefix, remove it
  if (input.startsWith("ARXIV:")) {
    input = input.substring(6);
  }
  return input;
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

    let prompt = message;
    if (fileContent) {
      prompt = `File content from "${fileName}":\n\n${fileContent}\n\n${message}`;
    }

    const topic = await extractTopic(prompt);
    console.log("Extracted topic:", topic);

    let papers = [];

    // Try arXiv first
    const arxivPapers = await searchArxiv(topic);

    if (arxivPapers && arxivPapers.length > 0) {
      console.log("Using arXiv papers.");
      papers = arxivPapers;
    } else {
      console.log("No arXiv results. Trying Crossref...");
      papers = await searchCrossref(topic);

      if (!papers || papers.length === 0) {
        console.log("No Crossref results. Trying Semantic Scholar...");
        papers = await getPaperResults(topic);
      }
    }

    // For each Arxiv paper, fetch citations using the clean arXiv ID
    for (const paper of papers) {
      if (paper.source === "Arxiv" && paper.doi && paper.doi.includes("arxiv.org")) {
        const cleanId = extractCleanArxivId(paper.doi);
        console.log(`Fetching citations for arXiv ID: ${cleanId}`);
        const semanticCitations = await SemanticCitations(cleanId);
        if (semanticCitations.length > 0) {
          console.log(`Found ${semanticCitations.length} citations for ${cleanId}`);
          paper.citations = semanticCitations.length;
          paper.references = semanticCitations;
        }
      }
    }

    // If no papers were found, return a fallback message.
    if (!papers || papers.length === 0) {
      const failMessage = "No papers could be found for this query, Please provide a more detailed context.";
      const result = await model.generateContent(failMessage);
      const fallbackText = await result.response.text();

      return NextResponse.json({
        content: fallbackText,
        id: crypto.randomUUID(),
      });
    }

    // Upsert each paper into Supabase (logic as before)
    for (const paper of papers) {
      const { title, authors, abstract, year, citations, references, doi, source } = paper;
      let link = "No link available";
      if (source === "Arxiv") {
        link = doi?.startsWith("http") ? doi : `https://arxiv.org/abs/${doi}`;
      } else {
        link = doi ? `https://doi.org${doi}` : "Unknown";
      }

      // Instead of .replace(), let's just store the clean ID from above or fallback
      // So let's extract the ID again (or reuse the one from above if needed).
      const cleanDoi = extractCleanArxivId(doi) || paper.id || crypto.randomUUID();
      const rootIdentifier = cleanDoi || paper.id;

      const payload = {
        id: rootIdentifier,
        doi: cleanDoi,
        title,
        authors: Array.isArray(authors) ? authors.join(", ") : (authors || "Unknown Authors"),
        abstract,
        year: new Date(year).toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        }),
        citations,
        reference_data: references,
        link,
        topic,
      };

      const { error } = await supabase
        .from("research_papers")
        .upsert(payload, {
          onConflict: "id",
          ignoreDuplicates: true,
        });

      if (error) {
        console.error("Upsert error:", error);
      }
    }

    const paperDataString = papers
      .map((paper, idx) => formatPaper(paper, idx))
      .join("\n\n");

    const finalPrompt = `User Query: ${message}\n\nRetrieved Research Papers:\n${paperDataString}\n\nUsing the above research data, please generate a comprehensive answer that includes the actual title, authors, a simplified abstract, and link for each paper. Also, provide suggestions on which papers might best support further research on this topic.`;

    const result = await model.generateContent(finalPrompt);
    const responseText = await result.response.text();

    // For the final tree building, we only build a citation tree for the first paper
    // This is optional, depending on your design
    const firstPaper = papers[0];
    const rootIdentifier = extractCleanArxivId(firstPaper.doi || firstPaper.id);

    const semanticData = await SemanticCitations(rootIdentifier);
    if(!semanticData || semanticData.length === 0) {
      console.warn("No semantic citation data found. Building an empty tree or skipping.");
      // Instead of throwing an error, you can skip or build an empty tree:
      return NextResponse.json({
        content: responseText,
        id: crypto.randomUUID(),
        citationTree: null,
        citationId: rootIdentifier
      });
    }

    const citationTree = await buildCitationTree(rootIdentifier, semanticData);
    console.log("Built citation tree:", citationTree);

    // Upsert the tree into your "citation_trees" table
    const { error: treeUpsertError } = await supabase
      .from("citation_trees")
      .upsert({
        paper_id: rootIdentifier,
        tree: citationTree,
        updated_at: new Date()
      }, { onConflict: "paper_id" });

    if (treeUpsertError) {
      console.error("Error upserting citation tree:", treeUpsertError);
    }

    return NextResponse.json({
      content: responseText,
      id: crypto.randomUUID(),
      citationTree,
      citationId: rootIdentifier
    });

  } catch (error) {
    console.error("Research API Error:", error);
    return NextResponse.json(
      { error: error.message || "Internal server error" },
      { status: 500 }
    );
  }
}
