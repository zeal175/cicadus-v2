import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { extractTopic } from "@/lib/topicExtractor";
import { searchArxiv } from "@/lib/paper_search/arxiv";
import { searchCrossref } from "@/lib/paper_search/crossref";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { supabase } from "@/lib/supabase";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";
import { SemanticCitations } from "@/lib/paper_search/semanticCitations";
import { analyzeRelationships, formatRelationshipsForTree } from "@/lib/paper_search/geminiRelationshipAnalyzer";

// Enhanced Author Normalization Utility
function normalizeAuthors(authors, options = {}) {
  const {
    debug = false,
    separator = /[,;]/,
    maxAuthors = 10,
    fallbackName = 'Unknown Author'
  } = options;

  const log = (message, data) => {
    if (debug) {
      console.group('Author Normalization Log');
      console.log(message);
      if (data !== undefined) {
        console.log('Data:', 
          typeof data === 'object' 
            ? JSON.stringify(data, null, 2) 
            : data
        );
      }
      console.groupEnd();
    }
  };

  log('Input authors', authors);
  log('Input type', typeof authors);

  // Null or undefined handling
  if (authors === null || authors === undefined) {
    log('Null/undefined authors, returning fallback');
    return [fallbackName];
  }

  // Already an array of strings - quick return
  if (Array.isArray(authors) && authors.every(a => typeof a === 'string')) {
    log('Already a valid string array', authors);
    return authors.slice(0, maxAuthors);
  }

  // Handle array of objects with name property
  if (Array.isArray(authors) && authors.every(a => a && typeof a === 'object' && a.name)) {
    log('Array of author objects', authors);
    return authors
      .map(a => a.name)
      .filter(Boolean)
      .slice(0, maxAuthors);
  }

  // String handling (split by separators)
  if (typeof authors === 'string') {
    const splitAuthors = authors
      .split(separator)
      .map(a => a.trim())
      .filter(Boolean);
    
    log('String split into authors', splitAuthors);
    return splitAuthors.slice(0, maxAuthors);
  }

  // Object with authors or names property
  if (typeof authors === 'object') {
    if (authors.authors && Array.isArray(authors.authors)) {
      log('Object with authors array', authors.authors);
      return authors.authors.slice(0, maxAuthors);
    }

    if (authors.names && Array.isArray(authors.names)) {
      log('Object with names array', authors.names);
      return authors.names.slice(0, maxAuthors);
    }

    // Single author object with name
    if (authors.name) {
      log('Single author object', authors.name);
      return [authors.name];
    }
  }

  // Fallback conversion strategy
  try {
    const fallbackConversion = String(authors)
      .split(separator)
      .map(a => a.trim())
      .filter(Boolean);
    
    log('Fallback string conversion', fallbackConversion);
    return fallbackConversion.length > 0 
      ? fallbackConversion.slice(0, maxAuthors)
      : [fallbackName];
  } catch (error) {
    log('Conversion error', error);
    return [fallbackName];
  }
}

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

    // Upsert each paper into Supabase
    for (const paper of papers) {
      const { title, authors, abstract, year, citations, references, doi, source } = paper;
      let link = "No link available";
      if (source === "Arxiv") {
        link = doi?.startsWith("http") ? doi : `https://arxiv.org/abs/${doi}`;
      } else {
        link = doi ? `https://doi.org${doi}` : "Unknown";
      }

      const cleanDoi = extractCleanArxivId(doi) || paper.id || crypto.randomUUID();
      const rootIdentifier = cleanDoi || paper.id;

      // Use normalizeAuthors for robust author handling
      const normalizedAuthors = normalizeAuthors(authors, { debug: true });

      const payload = {
        id: rootIdentifier,
        doi: cleanDoi,
        title,
        authors: normalizedAuthors.join(", "),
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
    const firstPaper = papers[0];
    const rootIdentifier = extractCleanArxivId(firstPaper.doi || firstPaper.id);

    const semanticData = await SemanticCitations(rootIdentifier);
    let citationTree = null;

    if (!semanticData || semanticData.length === 0) {
      console.warn("No semantic citation data found. Building an empty tree or skipping.");
      // Return response without citation tree
      return NextResponse.json({
        content: responseText,
        id: crypto.randomUUID(),
        citationTree: null,
        citationId: rootIdentifier
      });
    }

    // Find the root paper in the semantic data
    const rootPaper = semanticData.find(paper =>
      paper.id === rootIdentifier ||
      paper.paperId === rootIdentifier ||
      (paper.externalIds?.DOI && paper.externalIds.DOI.includes(rootIdentifier))
    );

    if (!rootPaper) {
      console.warn("Root paper not found in semantic data. Creating basic tree with first paper as root.");

      // Create a basic root paper object from the first paper we have
      const basicRootPaper = {
        id: rootIdentifier,
        title: firstPaper.title,
        authors: normalizeAuthors(firstPaper.authors),
        year: firstPaper.year,
        abstract: firstPaper.abstract,
        citations: firstPaper.citations,
        url: firstPaper.doi?.startsWith("http") ? firstPaper.doi : `https://arxiv.org/abs/${firstPaper.doi}`,
        isParent: true,
        children: []
      };

      // Get the most relevant papers from semantic data
      const relatedPapers = semanticData.slice(0, 15).map(paper => ({
        id: paper.id || paper.paperId,
        title: paper.title || "Unknown Title",
        // Use normalizeAuthors for safe author handling
        authors: normalizeAuthors(paper.authors),
        year: paper.year,
        abstract: paper.abstract,
        citations: paper.citationCount,
        url: paper.url,
        isParent: false
      }));

      try {
        // Try to use Gemini for relationship analysis
        console.log("Using Gemini AI for relationship analysis with basic root paper");
        const enhancedPapers = await analyzeRelationships(basicRootPaper, relatedPapers);
        citationTree = formatRelationshipsForTree(basicRootPaper, enhancedPapers);
      } catch (error) {
        console.error("Error using Gemini for relationship analysis:", error);

        // Create a basic tree without Gemini analysis
        citationTree = {
          ...basicRootPaper,
          children: relatedPapers.map(paper => ({
            ...paper,
            relationship: {
              type: "background",
              reason: "Related research paper"
            }
          })),
        };

        // Add links
        citationTree.links = citationTree.children.map(child => ({
          source: citationTree.id,
          target: child.id,
          relationship: { type: "background", reason: "Related research paper" },
          type: "background"
        }));
      }
    } else {
      // Root paper found - proceed with normal process
      console.log("Root paper found in semantic data. Processing with full relationship analysis.");

      // Get the most relevant child papers
      const relatedPapers = semanticData
        .filter(paper => paper.id !== rootIdentifier)
        .slice(0, 15); // Limit to 15 papers

      try {
        // Use Gemini for relationship analysis
        console.log("Using Gemini AI for relationship analysis");
        const enhancedPapers = await analyzeRelationships(rootPaper, relatedPapers);
        citationTree = formatRelationshipsForTree(rootPaper, enhancedPapers);
      } catch (error) {
        console.error("Error using Gemini for relationship analysis:", error);
        // Fallback to the original method
        console.log("Falling back to original citation tree builder");
        citationTree = await buildCitationTree(rootIdentifier, semanticData);
      }
    }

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
    
    // Log detailed error information
    console.group("Detailed Error Information");
    console.error("Error Name:", error.name);
    console.error("Error Message:", error.message);
    console.error("Error Stack:", error.stack);
    
    // Log request details for debugging
    try {
      const requestBody = await request.json();
      console.error("Request Body:", JSON.stringify(requestBody, null, 2));
    } catch (parseError) {
      console.error("Could not parse request body:", parseError);
    }
    console.groupEnd();

    // Structured error response
    return NextResponse.json(
      {
        error: {
          message: error.message || "Internal server error",
          type: error.name || "UnknownError",
          details: {
            timestamp: new Date().toISOString(),
            requestId: crypto.randomUUID()
          }
        }
      },
      { status: 500 }
    );
  }
}

// Optional: Add logging middleware or error tracking service integration
function logErrorToService(error, context = {}) {
  // Implement error logging to your preferred service (e.g., Sentry, LogRocket)
  console.log("Logging error to external service", {
    error: error.message,
    context
  });
}