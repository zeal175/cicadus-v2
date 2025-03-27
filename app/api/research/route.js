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

    // For each arXiv paper, try to fetch citations from Semantic Scholar
    // Helper function to extract a clean arXiv ID without the version
   // Helper to extract a clean arXiv ID without version info
function extractCleanArxivId(doi) {
  // This regex captures the numeric portion of the arXiv ID (e.g., "2203.06113") and ignores the version (e.g., "v1")
  const match = doi.match(/abs\/(\d{4}\.\d{4,5})(v\d+)?/);
  return match ? match[1] : doi.split("/").pop();
}

for (const paper of papers) {
  if (paper.source === "Arxiv" && paper.doi && paper.doi.includes("arxiv.org")) {
    const rawId = paper.doi.split("/").pop();  // e.g., "2203.06113v1"
    const cleanId = rawId.replace(/v\d+$/, "");  // e.g., "2203.06113"
    console.log(`Fetching citations for arXiv ID: ${cleanId}`);
    // Call SemanticCitations with just the clean numeric id (without prefix)
    const semanticCitations = await SemanticCitations(cleanId);
    if (semanticCitations.length > 0) {
      console.log(`Found ${semanticCitations.length} citations for ${cleanId}`);
      // Set citation count as the length and use semantic citations as children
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


    const paperDataString = papers
      .map((paper, idx) => formatPaper(paper, idx))
      .join("\n\n");

    // Upsert each paper into Supabase (logic as before)
    for (const paper of papers) {
      const { title, authors, abstract, year, citations, references, doi, source } = paper;
      let link = "No link available";
      if (source === "Arxiv") {
        link = doi?.startsWith("http") ? doi : `https://arxiv.org/abs/${doi}`;
      } else {
        link = doi ? `https://doi.org${doi}` : "Unknown";
      }
      const cleanDoi = doi?.replace("https://arxiv.org/abs/", "") || paper.id || crypto.randomUUID();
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

    const finalPrompt = `User Query: ${message}\n\nRetrieved Research Papers:\n${paperDataString}\n\nUsing the above research data, please generate a comprehensive answer that includes the actual title, authors, a simplified abstract, and link for each paper. Also, provide suggestions on which papers might best support further research on this topic.`;

    const result = await model.generateContent(finalPrompt);
    const responseText = await result.response.text();

    const rootIdentifier = papers[0].doi?.replace("https://arxiv.org/abs/", "") || papers[0].id;

    const { data: allResearchData, error: fetchError } = await supabase
      .from("research_papers")
      .select("*");

    if (fetchError || !allResearchData) {
      throw new Error("Failed to load research data");
    }

    const citationTree = await buildCitationTree(rootIdentifier, allResearchData);
    console.log("Built citation tree:", citationTree);

    const { error: treeUpsertError } = await supabase
      .from("citation_trees")
      .upsert({
        paper_id: rootIdentifier,  // Use your rootIdentifier as the key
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
