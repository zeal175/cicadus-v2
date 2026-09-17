import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getPaperResults, getAdvancedPaperResults } from "@/lib/paper_search/aggregator";
import { successiveSearch } from "@/lib/paper_search/successiveSearch";
import { JOB_CONFIG, getJobTimeout } from "@/lib/jobConfig";
import { getMemoryConfig, validateMemoryConfig, getMemoryStats } from "@/lib/chatMemoryConfig";
import { uploadPDFToStorage } from "@/lib/storage";
import { getCanonicalPaperId, extractDoiFromPaper, extractArxivIdFromPaper, titlesLikelySamePaper } from "@/lib/paperIdResolver";
import { calculateNetworkRelevanceScore, generateReadingReasonsForEssentialPapers, generateActionItems, discoverPapersFromCitationNetworks, generateFallbackReasons } from "@/lib/enhancedNetworkScoring";
import { parsePdfToPages, scorePageRelevance, buildExcerptFromPages } from "@/lib/pageIndexingService";
import { resolvePaperPdf } from "@/lib/paper_search/pdfResolver";
import { getQuerySignals, getRecencyBiasScore } from "@/lib/paper_search/querySignals";
import { enrichPaperWithPublisher, getPreferredPublisherScore } from "@/lib/paper_search/publisherUtils";
import { enrichAndGatePapers } from "@/lib/paper_search/journalQuality";

import { GoogleGenerativeAI } from "@google/generative-ai";

/** Exclusion-reason calls are many per job; use Flash by default to avoid 503 from hammering Pro. Override with GEMINI_EXCLUSION_MODEL. */
const GEMINI_EXCLUSION_MODEL =
  process.env.GEMINI_EXCLUSION_MODEL || "gemini-2.5-flash";
/** Max parallel exclusion LLM calls (default 4). */
const EXCLUSION_LLM_CONCURRENCY = Math.max(
  1,
  Math.min(12, Number.parseInt(process.env.GEMINI_EXCLUSION_CONCURRENCY || "4", 10) || 4)
);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry transient Gemini failures (503 high demand, 429, overload).
 * @param {() => Promise<import("@google/generative-ai").GenerateContentResult>} fn
 */
async function withGeminiRetry(fn, { maxAttempts = 4, baseDelayMs = 600 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const msg = String(e?.message || e || "");
      const retryable = /503|429|UNAVAILABLE|overloaded|high demand|Resource exhausted|try again later/i.test(
        msg
      );
      if (!retryable || attempt === maxAttempts - 1) throw e;
      const delay = baseDelayMs * 2 ** attempt + Math.random() * 250;
      await sleep(delay);
    }
  }
  throw lastErr;
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function normalizeResultText(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") {
    return String(value).replace(/\s+/g, " ").trim();
  }
  if (Array.isArray(value)) {
    return value.map(normalizeResultText).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }
  if (typeof value === "object") {
    if (value._ != null) return normalizeResultText(value._);
    if (value["#text"] != null) return normalizeResultText(value["#text"]);
    if (value.text != null) return normalizeResultText(value.text);
    if (value.value != null) return normalizeResultText(value.value);
    if (value.title != null) return normalizeResultText(value.title);
    if (value.name != null) return normalizeResultText(value.name);
    return Object.entries(value)
      .filter(([key]) => key !== "$" && key !== "attributes")
      .map(([, nestedValue]) => normalizeResultText(nestedValue))
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

function normalizePaperResult(paper = {}) {
  const authors = Array.isArray(paper.authors)
    ? paper.authors.map(normalizeResultText).filter(Boolean)
    : normalizeResultText(paper.authors)
      ? [normalizeResultText(paper.authors)]
      : [];
  return {
    ...paper,
    title: normalizeResultText(paper.title) || "Untitled",
    abstract: normalizeResultText(paper.abstract),
    author: normalizeResultText(paper.author),
    authors,
    publisher: normalizeResultText(paper.publisher),
    venue: normalizeResultText(paper.venue),
    journal: normalizeResultText(paper.journal),
    source: normalizeResultText(paper.source),
  };
}

// Helper function to check if job is cancelled
async function isJobCancelled(jobId) {
  try {
    const { data, error } = await supabaseAdmin
      .from('citation_jobs')
      .select('status')
      .eq('id', jobId)
      .single();
    
    if (error || !data) {
      return false; // If we can't check, assume not cancelled
    }
    
    return data.status === 'cancelled';
  } catch (error) {
    console.error(`Error checking job cancellation status for ${jobId}:`, error);
    return false;
  }
}

// Helper function to update job progress
async function updateJobProgress(jobId, progress, message) {
  try {
    // Check if job was cancelled before updating progress
    const cancelled = await isJobCancelled(jobId);
    if (cancelled) {
      console.log(`⚠️ Job ${jobId} was cancelled, stopping processing`);
      throw new Error('Job was cancelled');
    }
    
    console.log(`📊 Job ${jobId} progress: ${progress}% - ${message}`);
    
    // Update progress in database (with fallback if columns don't exist)
    const { error } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        progress: progress,
        progress_message: message,
        updated_at: new Date().toISOString()
      })
      .eq('id', jobId);
    
    if (error) {
      console.warn(`⚠️ Failed to update job progress for job ${jobId}:`, error.message);
      // Fallback: just update the updated_at timestamp
      const { error: fallbackError } = await supabaseAdmin
        .from('citation_jobs')
        .update({
          updated_at: new Date().toISOString()
        })
        .eq('id', jobId);
      
      if (fallbackError) {
        console.warn(`⚠️ Fallback update also failed:`, fallbackError.message);
      }
    }
    
    // Update status if job is complete
    if (progress === 100) {
      const { error: statusError } = await supabaseAdmin
        .from('citation_jobs')
        .update({
          status: 'complete'
        })
        .eq('id', jobId);
      
      if (statusError) {
        console.warn(`⚠️ Failed to update job status for job ${jobId}:`, statusError.message);
      }
    }
  } catch (error) {
    if (error.message === 'Job was cancelled') {
      throw error; // Re-throw cancellation errors
    }
    console.warn(`⚠️ Error updating job progress:`, error.message);
  }
}

// Helper function to process large citation trees in chunks
async function processLargeCitationTree(citationTree, jobId) {
  const citations = citationTree.children || [];
  const chunkSize = 20; // Process 20 citations at a time
  const chunks = [];
  
  // Split citations into chunks
  for (let i = 0; i < citations.length; i += chunkSize) {
    chunks.push(citations.slice(i, i + chunkSize));
  }
  
  console.log(`📦 Processing ${citations.length} citations in ${chunks.length} chunks of ${chunkSize}`);
  
  const processedCitations = [];
  
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const progress = 85 + Math.floor((i / chunks.length) * 10); // Progress from 85% to 95%
    
    await updateJobProgress(jobId, progress, `Processing chunk ${i + 1}/${chunks.length} (${chunk.length} citations)...`);
    
    // Process each chunk - PRESERVE existing relationships
    const processedChunk = chunk.map(citation => ({
      ...citation,
      // PRESERVE existing relationships - don't overwrite them!
      // Only add relationship if it doesn't exist
      relationship: citation.relationship || {
        type: 'unknown',
        description: 'Basic analysis - detailed analysis skipped for large citation trees',
        confidence: 0.3,
        method: 'basic_processing'
      }
    }));
    
    processedCitations.push(...processedChunk);
    
    // Small delay between chunks to prevent overwhelming the system
    if (i < chunks.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  
  // Return the processed tree with chunked citations
  return {
    ...citationTree,
    children: processedCitations,
    metadata: {
      ...citationTree.metadata,
      processingMethod: 'chunked',
      chunkCount: chunks.length,
      chunkSize: chunkSize
    }
  };
}

// Helper function to sanitize Unicode characters that cause JSON issues
function sanitizeUnicodeForJSON(obj) {
  if (typeof obj === 'string') {
    return obj
      // Remove null bytes first (critical - these cause PostgreSQL errors)
      .replace(/\u0000/g, '')
      .replace(/\\u0000/g, '')
      // Remove problematic Unicode escape sequences
      .replace(/\\u([0-9a-fA-F]{4})/g, (match, hex) => {
        try {
          const charCode = parseInt(hex, 16);
          // Skip null bytes and other problematic control characters
          if (charCode === 0 || (charCode >= 1 && charCode <= 31 && charCode !== 9 && charCode !== 10 && charCode !== 13)) {
            return '';
          }
          return String.fromCharCode(charCode);
        } catch {
          return '';
        }
      })
      // Replace problematic mathematical symbols with safe alternatives
      .replace(/[∞∈∆∇∑∏∫≤≥≈≠⊗⊕⟨⟩]/g, ' ')
      // Remove control characters (including null bytes again for safety)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, ' ')
      // Clean up multiple spaces
      .replace(/\s+/g, ' ')
      .trim();
  } else if (Array.isArray(obj)) {
    return obj.map(item => sanitizeUnicodeForJSON(item));
  } else if (obj && typeof obj === 'object') {
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
      sanitized[key] = sanitizeUnicodeForJSON(value);
    }
    return sanitized;
  }
  return obj;
}

// Helper function to sanitize strings for API prompts (removes problematic Unicode characters)
function sanitizeStringForPrompt(str) {
  if (!str || typeof str !== 'string') {
    return str || '';
  }
  return str
    // Remove null bytes first (critical - these cause API failures)
    .replace(/\u0000/g, '')
    .replace(/\\u0000/g, '')
    // Remove control characters (but preserve newlines, tabs, and carriage returns)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, ' ')
    // Normalize whitespace (preserve intentional line breaks)
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .trim();
}

async function enrichShortlistWithPageContext(papers, query, options = {}) {
  const {
    shortlistSize = Math.min(24, Math.max(12, papers.length)),
    concurrency = 3,
    pdfTimeoutMs = 12000,
    maxWallMs = 45000,
  } = options;

  const enrichedPapers = papers.map((paper) => ({ ...paper }));
  const shortlist = enrichedPapers.slice(0, Math.min(shortlistSize, enrichedPapers.length));
  const deadline = Date.now() + maxWallMs;
  const stats = {
    attempted: 0,
    extracted: 0,
    timedOut: 0,
    failed: 0,
  };

  const enrichOne = async (paper) => {
    if (Date.now() >= deadline) {
      stats.timedOut += 1;
      return {
        ...paper,
        contentScore: paper.contentScore ?? 0,
        contentScoreDetails: {
          ...(paper.contentScoreDetails || {}),
          skipped: 'deadline',
        },
      };
    }

    stats.attempted += 1;

    try {
      const pdfResult = await resolvePaperPdf(paper, { download: true, timeout: pdfTimeoutMs });
      if (!pdfResult.buffer) {
        return {
          ...paper,
          contentScore: paper.contentScore ?? 0,
          contentScoreDetails: {
            resolvedVia: pdfResult.resolvedVia,
            pdfUrl: pdfResult.pdfUrl || null,
            extracted: false,
          },
        };
      }

      const pages = await parsePdfToPages(pdfResult.buffer);
      if (!pages.length) {
        stats.failed += 1;
        return {
          ...paper,
          contentScore: paper.contentScore ?? 0,
          contentScoreDetails: {
            resolvedVia: pdfResult.resolvedVia,
            pdfUrl: pdfResult.pdfUrl || null,
            extracted: false,
            pageCount: 0,
          },
        };
      }

      const pageScore = scorePageRelevance(pages, query);
      const excerpt = buildExcerptFromPages(pages, query, 500);
      stats.extracted += 1;

      return {
        ...paper,
        contentScore: Math.max(0, Math.min(1, pageScore.score || 0)),
        contentScoreDetails: {
          resolvedVia: pdfResult.resolvedVia,
          pdfUrl: pdfResult.pdfUrl || null,
          bestPageIdx: pageScore.bestPageIdx,
          pageCount: pages.length,
          extracted: true,
        },
        excerpt: excerpt ? sanitizeStringForPrompt(excerpt) : paper.excerpt || null,
        excerptSource: excerpt ? `page_indexed_prescreen_${pdfResult.resolvedVia}` : paper.excerptSource,
        extractionStatus: excerpt ? 'full-text' : paper.extractionStatus || 'partial',
        hasFullText: pages.some((page) => (page.content || '').length > 100) || paper.hasFullText || false,
      };
    } catch (error) {
      stats.failed += 1;
      console.warn(`⚠️ [CONTEXT PRESCREEN] Failed for "${paper.title}":`, error.message);
      return {
        ...paper,
        contentScore: paper.contentScore ?? 0,
        contentScoreDetails: {
          ...(paper.contentScoreDetails || {}),
          extracted: false,
          error: error.message,
        },
      };
    }
  };

  for (let i = 0; i < shortlist.length; i += concurrency) {
    if (Date.now() >= deadline) {
      stats.timedOut += shortlist.length - i;
      break;
    }

    const batch = shortlist.slice(i, i + concurrency);
    const batchResults = await Promise.all(batch.map(enrichOne));
    batchResults.forEach((paper, batchIndex) => {
      enrichedPapers[i + batchIndex] = paper;
    });
  }

  return { papers: enrichedPapers, stats };
}

// Use service role client for background processing
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(request) {
  try {
    // Verify this is an internal call (basic auth check)
    const authHeader = request.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ') || 
        authHeader.slice(7) !== process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { jobId, jobType, title, paperId, messagePayload } = await request.json();

    if (!jobId || !jobType || !title) {
      return NextResponse.json({ 
        error: "Job ID, job type, and title are required" 
      }, { status: 400 });
    }

    if (!['research', 'citation_tree', 'chat'].includes(jobType)) {
      return NextResponse.json({ 
        error: "Invalid job type" 
      }, { status: 400 });
    }

    console.log(`🚀 Starting background processing for ${jobType} job ${jobId}: "${title}"`);

    // Update job status to processing
    const { error: updateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({ status: 'processing' })
      .eq('id', jobId);

    if (updateError) {
      console.error("Error updating job status to processing:", updateError);
      return NextResponse.json({ error: "Failed to update job status" }, { status: 500 });
    }

    // Start processing in the background (don't await)
    // Use setImmediate to ensure it runs after the response is sent
    setImmediate(() => {
      if (jobType === 'research') {
        processResearchJobInBackground(jobId, title).catch(error => {
          console.error(`Research job processing failed for job ${jobId}:`, error);
        });
      } else if (jobType === 'citation_tree') {
        processCitationTreeJobInBackground(jobId, title, paperId).catch(error => {
          console.error(`Citation tree job processing failed for job ${jobId}:`, error);
        });
      } else if (jobType === 'chat') {
        processChatJobInBackground(jobId, title, messagePayload).catch(error => {
          console.error(`Chat job processing failed for job ${jobId}:`, error);
        });
      }
    });

    return NextResponse.json({ 
      message: "Background processing started", 
      jobId 
    });

  } catch (error) {
    console.error("Error in citation job processor:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * Process research job in background with successive search
 * Uses enhanced multi-source search with iterative refinement
 */
async function processResearchJobInBackground(jobId, title) {
  const startTime = Date.now();
  console.log(`📊 Processing research job ${jobId} - Started at ${new Date().toISOString()}`);

  try {
    // Check if job was cancelled before starting
    if (await isJobCancelled(jobId)) {
      console.log(`⚠️ Job ${jobId} was cancelled before processing started`);
      return;
    }
    
    console.log(`🔍 Researching papers for "${title}" using successive search`);
    
    // #region agent log
    // #endregion
    
    // Always use comprehensive successive search for maximum coverage
    const shouldUseSuccessiveSearch = true;
    
    let researchResults;
    let searchMetadata = {};
    let intentSignature = null; // Initialize outside block scope
    const querySignals = getQuerySignals(title);
    console.log(`🎛️ Research query signals:`, querySignals);
    
    if (shouldUseSuccessiveSearch) {
      console.log("🚀 Using successive search for comprehensive results");
      
    // Update progress before starting search
    await updateJobProgress(jobId, 0, 'Starting comprehensive research...');
    
    // Add a small delay to ensure the frontend gets the 0% progress
    await new Promise(resolve => setTimeout(resolve, 100));
      
      // Progress callback for real-time updates
      const progressCallback = async (progress, message) => {
        await updateJobProgress(jobId, progress, message);
      };
      
      // Use comprehensive successive search for maximum coverage
      const successiveResults = await successiveSearch(title, {
        maxResults: 100, // Increased to extract more quality papers
        useAdvancedSources: true,
        onProgress: progressCallback,
        recencyIntent: querySignals.recency
      });
      
      // #region agent log
      // #endregion
      
      researchResults = successiveResults.results;
      intentSignature = successiveResults.intentSignature || null; // Extract here
      searchMetadata = {
        searchType: 'successive',
        iterations: successiveResults.iterations,
        totalResults: successiveResults.totalResults,
        searchHistory: successiveResults.searchHistory,
        finalSummary: successiveResults.finalSummary,
        insights: successiveResults.insights,
        querySignals
      };
      
      // #region agent log
      // #endregion
      
      console.log(`✅ Successive search found ${researchResults.length} papers across ${successiveResults.iterations} iterations`);
      
      // Update progress after search completion
      await updateJobProgress(jobId, 80, 'Research complete, processing results...');
    } else {
      console.log("📚 Using advanced single search for simple query");
      
      // Use advanced single search for comprehensive coverage
      researchResults = await getAdvancedPaperResults(title, {
        sources: ['semanticScholar', 'crossref'],
        maxResults: 50, // Increased for comprehensive search
        sortBy: 'relevance'
      });
      
      searchMetadata = {
        searchType: 'advanced_single',
        sources: ['semanticScholar', 'crossref']
      };
      
      console.log(`✅ Advanced search found ${researchResults.length} papers`);
    }
    
    if (!researchResults || researchResults.length === 0) {
      console.log("⚠️ No papers found, creating informative response...");
      
      // Create a helpful response even when no papers are found
      const noResultsResponse = {
        papers: [],
        query: title,
        processingTime: Date.now() - startTime,
        completedAt: new Date().toISOString(),
        searchMetadata: {
          searchType: searchMetadata.searchType || 'successive',
          iterations: searchMetadata.iterations || 0,
          totalResults: 0,
          searchHistory: searchMetadata.searchHistory || [],
          finalSummary: searchMetadata.finalSummary || "No papers found for this query.",
          insights: searchMetadata.insights || {},
          querySignals
        },
        querySignals,
        enhancedSummary: {
          prelude: `I searched extensively for papers related to "${title}" but couldn't find any relevant results.`,
          keyFindings: "This could be due to: 1) Very specific or niche topic, 2) Recent research not yet indexed, 3) Different terminology used in the field, or 4) API rate limits affecting the search.",
          conclusion: "Try rephrasing your query with different keywords, broader terms, or specific authors/institutions you know work in this area.",
          fullSummary: `No papers found for "${title}". Consider trying alternative search terms or broader topics.`
        },
        metadata: {
          paperCount: 0,
          sources: [],
          searchType: searchMetadata.searchType || 'successive',
          error: 'No papers found',
          suggestions: [
            "Try broader search terms",
            "Use different keywords",
            "Check spelling",
            "Try related topics"
          ]
        }
      };

      const { error: finalUpdateError } = await supabaseAdmin
        .from('citation_jobs')
        .update({
          status: 'complete',
          result_json: noResultsResponse
        })
        .eq('id', jobId);

      if (finalUpdateError) {
        throw new Error(`Failed to save no-results response: ${finalUpdateError.message}`);
      }

      console.log(`✅ No-results response saved for job ${jobId}`);
      return;
    }

    // Update progress for deduplication
    await updateJobProgress(jobId, 82, 'Deduplicating and scoring papers...');
    
    // Deduplicate papers before scoring
    const normalizedResearchResults = researchResults.map(normalizePaperResult);
    const publisherEnriched = deduplicatePapers(normalizedResearchResults.map(enrichPaperWithPublisher));
    console.log(`🔄 Deduplication: ${researchResults.length} → ${publisherEnriched.length} papers`);
    const qualityGated = await enrichAndGatePapers(publisherEnriched);
    const deduplicatedPapers = qualityGated.papers;
    console.log(`🎚️ Journal quality gate: ${publisherEnriched.length} → ${deduplicatedPapers.length} papers${qualityGated.relaxed ? ' (quartile relaxed)' : ''}`);
    
    // Update progress for network-based scoring
    await updateJobProgress(jobId, 85, 'Analyzing paper relevance with network-based scoring...');
    
    // REVAMPED: Filter accessible papers first
    console.log(`🔍 Filtering accessible papers...`);
    const accessiblePapers = deduplicatedPapers.filter(paper => {
      // Check if paper has full text already extracted
      if (paper.hasFullText) return true;
      
      // Check if paper has PDF URL
      if (paper.pdfUrl) return true;
      
      // Check if paper is from arXiv - these are always accessible
      // Check multiple ways: isArxiv flag, arxivId field, id field pattern, or URL
      const isArxivPaper = paper.isArxiv || 
                          paper.arxivId || 
                          (paper.id && /^\d{4}\.\d{4,5}(v\d+)?$/.test(paper.id)) ||
                          (paper.url && paper.url.includes('arxiv.org'));
      
      if (isArxivPaper) {
        return true;
      }
      
      // Check if paper has DOI and substantial abstract
      if (paper.doi && paper.abstract && paper.abstract.length > 200) {
        return true;
      }
      
      return false;
    });
    console.log(`✅ Accessibility filtering: ${deduplicatedPapers.length} → ${accessiblePapers.length} accessible papers`);
    
    // Log arxiv paper count for debugging
    const arxivCount = accessiblePapers.filter(p => 
      p.isArxiv || p.arxivId || (p.url && p.url.includes('arxiv.org'))
    ).length;
    if (arxivCount > 0) {
      console.log(`📄 Found ${arxivCount} arXiv papers in accessible set`);
    }
    
    // REVAMPED: Calculate network-based relevance scores
    console.log(`🎯 Calculating network-based relevance scores...`);
    
    // #region agent log
    // #endregion
    
    // Use intentSignature extracted earlier or create fallback
    if (!intentSignature) {
      intentSignature = {
        keyTerms: title.split(' ').slice(0, 3),
        intentType: 'specific_topic',
        originalQuery: title
      };
      // #region agent log
      // #endregion
    }
    
    // #region agent log
    // #endregion
    
    const papersWithNetworkScores = await Promise.all(
      accessiblePapers.map(async (paper) => {
        try {
          const networkRelevance = await calculateNetworkRelevanceScore(
            paper,
            title,
            intentSignature,
            accessiblePapers
          );
          
          // Keep raw score for sorting, but normalize for display
          // Network scores can be 0-1000+, normalize to 0-1 range using 150 as factor
          const rawScore = networkRelevance.score;
          const normalizedScore = Math.max(0, Math.min(1, rawScore / 150));
          
          return {
            ...paper,
            networkRelevance: {
              ...networkRelevance,
              rawScore: rawScore, // Keep raw score for reference
              score: rawScore // Keep raw for sorting
            },
            valueScore: rawScore, // Use raw score for sorting
            relevanceScore: normalizedScore // Normalized (0-1) for UI display
          };
        } catch (error) {
          console.error(`Error scoring paper ${paper.title}:`, error);
          // #region agent log
          // #endregion
          return {
            ...paper,
            networkRelevance: {
              score: 0,
              connectionDistance: 3,
              connectionType: 'distant'
            },
            valueScore: 0,
            relevanceScore: 0 // Normalized score for display
          };
        }
      })
    );
    
    // #region agent log
    // #endregion
    
    console.log(`✅ Network-based scoring complete`);
    
    // REVAMPED: Sort by connection distance, then value score (using raw scores for sorting)
    const sortedPapers = [...papersWithNetworkScores].sort((a, b) => {
      // Primary: Connection distance (closer = better)
      if (a.networkRelevance.connectionDistance !== b.networkRelevance.connectionDistance) {
        return a.networkRelevance.connectionDistance - b.networkRelevance.connectionDistance;
      }
      // Secondary: Value score (raw score for proper sorting)
      return b.valueScore - a.valueScore;
    });
    
    console.log(`📊 Sorted papers by network relevance:`, {
      directConnections: sortedPapers.filter(p => p.networkRelevance.connectionDistance === 1).length,
      indirectConnections: sortedPapers.filter(p => p.networkRelevance.connectionDistance === 2).length,
      distantConnections: sortedPapers.filter(p => p.networkRelevance.connectionDistance === 3).length
    });
    
    // NEW: Discover papers from citation networks of relevant papers
    await updateJobProgress(jobId, 87, 'Discovering papers from citation networks...');
    
    // Get top relevant papers (direct connections with high scores)
    const topRelevantPapers = sortedPapers
      .filter(p => p.networkRelevance.connectionDistance === 1 && p.valueScore > 50)
      .slice(0, 3); // Match discoverPapersFromCitationNetworks seed cap (fewer API + LLM calls)
    
    if (topRelevantPapers.length > 0) {
      console.log(`🔍 Analyzing citation networks of ${topRelevantPapers.length} top relevant papers...`);
      
      try {
        // Add timeout wrapper to prevent infinite running (max 2 minutes)
        const CITATION_DISCOVERY_TIMEOUT = 2 * 60 * 1000; // 2 minutes
        const discoveryPromise = discoverPapersFromCitationNetworks(
          topRelevantPapers,
          title,
          intentSignature,
          accessiblePapers,
          jobId, // Pass jobId for cancellation checks
          CITATION_DISCOVERY_TIMEOUT
        );
        
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Citation discovery timeout')), CITATION_DISCOVERY_TIMEOUT)
        );
        
        const discoveredPapers = await Promise.race([discoveryPromise, timeoutPromise]).catch(error => {
          if (error.message === 'Citation discovery timeout') {
            console.warn(`⏱️ Citation network discovery timed out after ${CITATION_DISCOVERY_TIMEOUT/1000}s, continuing with existing papers`);
            return []; // Return empty array on timeout
          }
          throw error; // Re-throw other errors
        });
        
        if (discoveredPapers.length > 0) {
          console.log(`✅ Discovered ${discoveredPapers.length} new papers from citation networks`);
          
          // Score discovered papers
          const discoveredWithScores = await Promise.all(
            discoveredPapers.map(async (paper) => {
              try {
                const networkRelevance = await calculateNetworkRelevanceScore(
                  paper,
                  title,
                  intentSignature,
                  [...accessiblePapers, ...discoveredPapers]
                );
                
                const rawScore = networkRelevance.score;
                const normalizedScore = Math.max(0, Math.min(1, rawScore / 150));
                
                // Boost score slightly for citation network discovery
                const boostedScore = rawScore * 1.1; // 10% boost for being discovered via citation network
                
                return {
                  ...enrichPaperWithPublisher(paper),
                  networkRelevance: {
                    ...networkRelevance,
                    rawScore: boostedScore,
                    score: boostedScore
                  },
                  valueScore: boostedScore,
                  relevanceScore: normalizedScore,
                  discoveredViaCitationNetwork: true
                };
              } catch (error) {
                console.error(`Error scoring discovered paper ${paper.title}:`, error);
                return {
                  ...enrichPaperWithPublisher(paper),
                  networkRelevance: {
                    score: 0,
                    connectionDistance: 3,
                    connectionType: 'distant'
                  },
                  valueScore: 0,
                  relevanceScore: 0,
                  discoveredViaCitationNetwork: true
                };
              }
            })
          );
          
          const gatedDiscovered = await enrichAndGatePapers(discoveredWithScores);
          sortedPapers.push(...gatedDiscovered.papers);
          
          // Re-sort with discovered papers included
          sortedPapers.sort((a, b) => {
            if (a.networkRelevance.connectionDistance !== b.networkRelevance.connectionDistance) {
              return a.networkRelevance.connectionDistance - b.networkRelevance.connectionDistance;
            }
            return b.valueScore - a.valueScore;
          });
          
          console.log(`📊 After citation network discovery: ${sortedPapers.length} total papers (${gatedDiscovered.papers.length}/${discoveredPapers.length} newly discovered passed quality gate)`);
        }
      } catch (error) {
        console.warn(`⚠️ Citation network discovery failed, continuing with original papers:`, error.message);
      }
    }
    
    // Configuration
    const MIN_ESSENTIAL_COUNT = querySignals.essentialCounts.min;
    const MAX_ESSENTIAL_COUNT = querySignals.essentialCounts.max;
    const HIGH_RELEVANCE_THRESHOLD = MAX_ESSENTIAL_COUNT > 6
      ? 0.80
      : 0.85; // Slightly lowered to include more accessible papers
    console.log(`🎛️ Essential paper target:`, {
      min: MIN_ESSENTIAL_COUNT,
      max: MAX_ESSENTIAL_COUNT,
      vagueness: querySignals.vagueness,
      highRelevanceThreshold: HIGH_RELEVANCE_THRESHOLD
    });

    await updateJobProgress(jobId, 88, 'Reading candidate paper context...');
    const { papers: contextEnrichedPapers, stats: contextScoringStats } = await enrichShortlistWithPageContext(
      sortedPapers,
      title,
      {
        shortlistSize: Math.min(24, Math.max(12, MAX_ESSENTIAL_COUNT * 3)),
        concurrency: 3,
        pdfTimeoutMs: 12000,
        maxWallMs: 45000,
      }
    );
    console.log(`📄 Context pre-screen complete:`, contextScoringStats);
    querySignals.contextScoring = contextScoringStats;

    // REVAMPED: Select essential papers with verified content context where available
    // Prioritize papers with query-relevant full-text excerpts while maintaining accessibility and quality.
    await updateJobProgress(jobId, 89, 'Selecting essential papers...');
    
    // Helper function to calculate accessibility score
    const getAccessibilityScore = (paper) => {
      // Verified full text/page context extracted = highest priority (1.0)
      if (paper.hasFullText || paper.contentScoreDetails?.extracted) return 1.0;
      
      // ArXiv papers = very high priority (0.95) - always free
      const isArxiv = paper.isArxiv || 
                      paper.arxivId || 
                      (paper.id && /^\d{4}\.\d{4,5}(v\d+)?$/.test(paper.id)) ||
                      (paper.url && paper.url.includes('arxiv.org'));
      if (isArxiv) return 0.95;
      
      // Has PDF URL = high priority (0.85)
      if (paper.pdfUrl) return 0.85;
      
      // Has open access indicator = good priority (0.75)
      if (paper.openAccess || paper.isOpenAccess) return 0.75;
      
      // PMC/PubMed Central papers are often free (0.70)
      if (paper.url && (paper.url.includes('ncbi.nlm.nih.gov/pmc') || paper.url.includes('pubmed'))) return 0.70;
      
      // Has any URL (might have abstract at least) = medium priority (0.5)
      if (paper.url || paper.link) return 0.5;
      
      // No accessibility info = low priority (0.2)
      return 0.2;
    };

    const wantsRecent = Boolean(querySignals.recency?.wantsRecent);
    const getRecencyScore = (paper) =>
      getRecencyBiasScore(paper.year, { wantsRecent });
    
    // Calculate combined score: relevance stays dominant; recency is a default nudge
    // (stronger when the query explicitly asks for recent work).
    const papersWithCombinedScore = contextEnrichedPapers.map(paper => {
      const relevanceScore = paper.relevanceScore !== undefined 
        ? paper.relevanceScore 
        : Math.min(paper.valueScore / 150, 1.0);
      const accessibilityScore = getAccessibilityScore(paper);
      const publisherScore = getPreferredPublisherScore(paper);
      const recencyScore = getRecencyScore(paper);
      const contentScore = Math.max(0, Math.min(1, paper.contentScore ?? 0));
      
      const combinedScore = wantsRecent
        ? (relevanceScore * 0.45) + (contentScore * 0.25) + (accessibilityScore * 0.10) + (publisherScore * 0.10) + (recencyScore * 0.10)
        : (relevanceScore * 0.46) + (contentScore * 0.24) + (accessibilityScore * 0.14) + (publisherScore * 0.08) + (recencyScore * 0.08);

      
      return {
        ...paper,
        relevanceScore,
        contentScore,
        accessibilityScore,
        publisherScore,
        recencyScore,
        combinedScore,
        accessibilityType: accessibilityScore >= 0.95 ? 'full-free' :
                          accessibilityScore >= 0.85 ? 'pdf-available' :
                          accessibilityScore >= 0.70 ? 'open-access' :
                          accessibilityScore >= 0.50 ? 'link-available' : 'limited'
      };
    });
    
    // Sort by combined score (best first)
    papersWithCombinedScore.sort((a, b) => b.combinedScore - a.combinedScore);
    
    // Log accessibility distribution
    const accessibilityStats = {
      fullFree: papersWithCombinedScore.filter(p => p.accessibilityType === 'full-free').length,
      pdfAvailable: papersWithCombinedScore.filter(p => p.accessibilityType === 'pdf-available').length,
      openAccess: papersWithCombinedScore.filter(p => p.accessibilityType === 'open-access').length,
      linkAvailable: papersWithCombinedScore.filter(p => p.accessibilityType === 'link-available').length,
      limited: papersWithCombinedScore.filter(p => p.accessibilityType === 'limited').length
    };
    console.log(`📊 Accessibility distribution:`, accessibilityStats);
    
    // First, get high-relevance AND accessible papers
    const highRelevanceAccessible = papersWithCombinedScore.filter(p => 
      p.relevanceScore >= HIGH_RELEVANCE_THRESHOLD && p.accessibilityScore >= 0.5
    );
    
    // Also get very high relevance papers regardless of accessibility (for quality)
    const veryHighRelevance = papersWithCombinedScore.filter(p => 
      p.relevanceScore >= 0.95
    );
    const verifiedFullTextCandidates = papersWithCombinedScore.filter(p =>
      (p.hasFullText || p.contentScoreDetails?.extracted) &&
      p.accessibilityScore >= 0.5 &&
      (p.contentScore >= 0.05 || p.relevanceScore >= HIGH_RELEVANCE_THRESHOLD)
    );
    
    console.log(`📊 High relevance + accessible papers: ${highRelevanceAccessible.length}`);
    console.log(`📊 Very high relevance papers (any access): ${veryHighRelevance.length}`);
    console.log(`📄 Verified full-text candidates: ${verifiedFullTextCandidates.length}`);
    
    // #region agent log
    // #endregion
    
    const essentialPapers = [];
    const addedPaperIds = new Set();
    
    // Helper to add paper if not already added
    const addPaper = (paper) => {
      const paperId = paper.paperId || paper.doi || paper.title;
      if (!addedPaperIds.has(paperId) && essentialPapers.length < MAX_ESSENTIAL_COUNT) {
        addedPaperIds.add(paperId);
        essentialPapers.push({
          ...paper,
          position: essentialPapers.length + 1,
          isEssential: true
        });
        return true;
      }
      return false;
    };

    // Nudge a couple of last-2-year papers into essentials. Explicit "recent"
    // queries keep the stronger 3-slot newest-year reservation.
    const recentSlotLimit = wantsRecent
      ? Math.min(3, Math.ceil(MAX_ESSENTIAL_COUNT / 3))
      : Math.min(2, Math.max(1, Math.ceil(MAX_ESSENTIAL_COUNT / 5)));
    const currentYear = new Date().getFullYear();
    const recentCandidates = papersWithCombinedScore
      .filter((p) => {
        const year = Number(p.year);
        return Number.isFinite(year) && year > 1900 && currentYear - year <= 2;
      })
      .filter((p) =>
        (p.contentScore >= (wantsRecent ? 0.15 : 0.08) || p.relevanceScore >= HIGH_RELEVANCE_THRESHOLD) &&
        p.accessibilityScore >= 0.5
      )
      .slice(0, recentSlotLimit);

    for (const paper of recentCandidates) {
      addPaper(paper);
    }
    if (recentCandidates.length > 0) {
      console.log(`🆕 Recency nudge: added ${recentCandidates.length} paper(s) from the last 2 years before standard fill`);
    }

    // Strategy 0: Prefer papers whose PDF/full text was actually downloaded and scanned.
    // Metadata-only papers can still fill gaps, but they should not outrank a strong
    // verified full-text match.
    for (const paper of verifiedFullTextCandidates) {
      if (essentialPapers.length >= MAX_ESSENTIAL_COUNT) break;
      addPaper(paper);
    }
    console.log(`📄 After verified full-text matches: ${essentialPapers.length} essential papers`);
    
    // Strategy 1: Add all very high relevance papers first (quality guarantee)
    // These are must-haves regardless of accessibility
    for (const paper of veryHighRelevance) {
      addPaper(paper);
    }
    console.log(`📝 After very high relevance: ${essentialPapers.length} essential papers`);
    
    // Strategy 2: Fill remaining slots with high-relevance accessible papers
    // Sorted by combined score (relevance + accessibility)
    for (const paper of highRelevanceAccessible) {
      if (essentialPapers.length >= MAX_ESSENTIAL_COUNT) break;
      addPaper(paper);
    }
    console.log(`📝 After high relevance + accessible: ${essentialPapers.length} essential papers`);
    
    // Strategy 3: If still need more, add top papers by combined score
    const SEMANTIC_SIMILARITY_FLOOR = 55;
    if (essentialPapers.length < MIN_ESSENTIAL_COUNT) {
      for (const paper of papersWithCombinedScore) {
        if (essentialPapers.length >= MIN_ESSENTIAL_COUNT) break;
        const similarity = paper.networkRelevance?.semanticAnalysis?.similarity;
        if (typeof similarity === 'number' && similarity < SEMANTIC_SIMILARITY_FLOOR) {
          continue;
        }
        addPaper(paper);
      }
    }
    
    // Log final selection stats
    const selectedStats = {
      total: essentialPapers.length,
      fullFree: essentialPapers.filter(p => p.accessibilityType === 'full-free').length,
      pdfAvailable: essentialPapers.filter(p => p.accessibilityType === 'pdf-available').length,
      openAccess: essentialPapers.filter(p => p.accessibilityType === 'open-access').length,
      avgRelevance: (essentialPapers.reduce((sum, p) => sum + (p.relevanceScore || 0), 0) / essentialPapers.length * 100).toFixed(1),
      avgContent: (essentialPapers.reduce((sum, p) => sum + (p.contentScore || 0), 0) / essentialPapers.length * 100).toFixed(1),
      avgAccessibility: (essentialPapers.reduce((sum, p) => sum + (p.accessibilityScore || 0), 0) / essentialPapers.length * 100).toFixed(1)
    };
    console.log(`✅ Selected ${essentialPapers.length} essential papers with accessibility priority:`, selectedStats)
    
    // Filter additional papers: exclude essential papers (include ALL remaining papers)
    // Note: We include ALL non-essential papers here; UI can filter by relevance if needed
    // FIX: Only compare fields that have actual values (not undefined/null)
    const additionalPapers = contextEnrichedPapers.filter(p => {
      // Exclude if it's an essential paper - must have matching non-empty fields
      return !essentialPapers.find(ep => {
        // Check paperId match (only if both have values)
        const paperIdMatch = ep.paperId && p.paperId && ep.paperId === p.paperId;
        // Check doi match (only if both have values)
        const doiMatch = ep.doi && p.doi && ep.doi === p.doi;
        // Check title match (only if both have values)
        const titleMatch = ep.title && p.title && ep.title === p.title;
        
        // Paper is excluded if ANY of the identifiers match (when both have values)
        return paperIdMatch || doiMatch || titleMatch;
      });
    });
    
    console.log(`📊 Additional papers: ${additionalPapers.length} papers (all non-essential papers from ${sortedPapers.length} total, ${essentialPapers.length} essential)`);
    
    // #region agent log
    // #endregion
    
    console.log(`✅ Selected ${essentialPapers.length} essential papers from ${sortedPapers.length} total papers`);

    // PAGE-INDEXED EXTRACTION: Download PDFs and parse into structured pages
    console.log(`📄 [PAGE INDEXING] Parsing PDFs for ${essentialPapers.length} essential papers...`);
    await updateJobProgress(jobId, 90, 'Parsing PDFs into structured pages...');

    const papersWithExcerpts = await Promise.all(
      essentialPapers.map(async (paper) => {
        if (paper.excerpt && paper.excerptSource?.startsWith('page_indexed_prescreen')) {
          return {
            ...paper,
            hasFullText: paper.hasFullText || false,
            extractionStatus: paper.extractionStatus || 'full-text',
            excerptSource: paper.excerptSource,
            excerpt: paper.excerpt,
            contentScore: paper.contentScore ?? 0,
            contentScoreDetails: paper.contentScoreDetails || null,
          };
        }

        let excerpt = null;
        let fullText = null;
        let hasFullText = false;
        let extractionStatus = 'abstract-only';
        let excerptSource = 'none';

        try {
          // Unified PDF resolution: tries arXiv, Semantic Scholar OA, OpenAlex OA,
          // CORE, Unpaywall, and direct links in priority order.
          console.log(`📥 [PDF RESOLVER] Resolving PDF for: "${paper.title}"`);
          const pdfResult = await resolvePaperPdf(paper, { download: true, timeout: 15000 });

          if (pdfResult.buffer) {
            const pdfBuffer = pdfResult.buffer;
            console.log(`📄 [PDF RESOLVER] Got PDF via ${pdfResult.resolvedVia} (${pdfBuffer.length} bytes)`);

            const pages = await parsePdfToPages(pdfBuffer);

            if (pages.length > 0) {
              fullText = pages.map(p => p.content).join('\n\n');
              hasFullText = fullText.length > 100;

              const pageExcerpt = buildExcerptFromPages(pages, title, 500);
              if (pageExcerpt) {
                excerpt = sanitizeStringForPrompt(pageExcerpt);
                excerptSource = `page_indexed_${pdfResult.resolvedVia}`;
                extractionStatus = 'full-text';
                console.log(`✅ [PDF RESOLVER] Extracted page-based excerpt (${excerpt.length} chars, ${pages.length} pages) via ${pdfResult.resolvedVia} for: "${paper.title}"`);
              }
            }
          } else if (pdfResult.pdfUrl) {
            console.log(`⚠️ [PDF RESOLVER] Found PDF URL but download failed: ${pdfResult.pdfUrl} (via ${pdfResult.resolvedVia})`);
          } else {
            console.log(`⚠️ [PDF RESOLVER] No PDF source found for: "${paper.title}" (resolved: ${pdfResult.resolvedVia})`);
          }
        } catch (err) {
          console.warn(`⚠️ [PDF RESOLVER] PDF resolution failed for "${paper.title}": ${err.message}`);
        }

        // Fallback to abstract if page parsing didn't produce an excerpt
        if (!excerpt && paper.abstract && paper.abstract.length > 100) {
          excerpt = sanitizeStringForPrompt(paper.abstract.substring(0, 500));
          excerptSource = 'abstract';
        } else if (!excerpt && paper.abstract) {
          excerpt = sanitizeStringForPrompt(paper.abstract);
          excerptSource = 'abstract';
        }

        return {
          ...paper,
          fullText: fullText || null,
          hasFullText,
          excerpt: excerpt || null,
          excerptSource,
          extractionStatus
        };
      })
    );

    // Tier A: persist partial result_json while status stays processing so the UI can show essentials
    // before exclusion reasons, reading reasons, action items, and full summary (slow steps).
    try {
      const totalPapers = deduplicatedPapers.length;
      const partialResult = {
        essentialPapers: papersWithExcerpts,
        additionalPapers: [],
        query: title,
        processingTime: Date.now() - startTime,
        completedAt: null,
        searchMetadata,
        querySignals,
        summary: {
          title: `Your ${papersWithExcerpts.length} essential papers (preliminary)`,
          declaration:
            'Core papers are ready with excerpts where available. We are still adding reading notes, the full paper list with exclusions, and the complete summary.',
          authority: 'Start with these papers while we finish the rest.',
          essentialCount: papersWithExcerpts.length,
          additionalCount: 0,
          totalPapers,
          keyTerms: intentSignature.keyTerms || []
        },
        intentSignature: {
          keyTerms: intentSignature.keyTerms,
          intentType: intentSignature.intentType
        },
        metadata: {
          paperCount: totalPapers,
          sources: [...new Set(deduplicatedPapers.map((p) => p.source || (p.isArxiv ? 'arxiv' : 'other')))],
          searchType: searchMetadata.searchType,
          essentialCount: papersWithExcerpts.length,
          additionalCount: 0,
          querySignals,
          contextScoring: contextScoringStats,
          isPartial: true,
          ...(searchMetadata.insights && { insights: searchMetadata.insights })
        }
      };
      const sanitizedPartial = sanitizeUnicodeForJSON(partialResult);
      const { error: partialErr } = await supabaseAdmin
        .from('citation_jobs')
        .update({
          result_json: sanitizedPartial,
          progress: 91,
          progress_message: 'Core papers ready — finishing reading notes and full list…',
          updated_at: new Date().toISOString()
        })
        .eq('id', jobId)
        .eq('status', 'processing');

      if (partialErr) {
        console.warn(`⚠️ Failed to save partial research snapshot for ${jobId}:`, partialErr.message);
      } else {
        console.log(`📤 Partial research snapshot saved for job ${jobId}`);
      }
    } catch (e) {
      console.warn(`⚠️ Partial research snapshot error for ${jobId}:`, e?.message || e);
    }

    // REVAMPED: Process additional papers with basic info and generate exclusion reasons
    // Ensure all papers have relevanceScore for UI display (0-1 range for percentage display)
    await updateJobProgress(jobId, 94, 'Generating exclusion reasons for additional papers...');
    
    console.log(
      `📋 Generating exclusion reasons for ${additionalPapers.length} additional papers (model=${GEMINI_EXCLUSION_MODEL}, concurrency=${EXCLUSION_LLM_CONCURRENCY})...`
    );

    const exclusionGenAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const exclusionModel = exclusionGenAI.getGenerativeModel({ model: GEMINI_EXCLUSION_MODEL });

    const processAdditionalPaperForExclusion = async (paper) => {
        // Calculate relevance score properly - use existing normalized score if available
        let relevanceScore = paper.relevanceScore;
        
        // If not already normalized, calculate it from raw scores
        if (relevanceScore === undefined || relevanceScore > 1.0) {
          if (paper.networkRelevance?.score !== undefined) {
            // Network score normalization: normalize by 150 to handle high scores
            const rawScore = paper.networkRelevance.score;
            relevanceScore = Math.min(rawScore / 150, 1.0);
          } else if (paper.valueScore !== undefined) {
            // Value score normalization (similar range)
            relevanceScore = Math.min(paper.valueScore / 150, 1.0);
          } else {
            // Fallback: use a default based on position in sorted list
            // Papers earlier in sorted list are more relevant
            const index = contextEnrichedPapers.findIndex(p => 
              (p.paperId === paper.paperId || p.doi === paper.doi || p.title === paper.title)
            );
            // Map position to relevance: top papers get higher scores
            relevanceScore = Math.max(0.1, Math.min(0.9, 1 - (index / contextEnrichedPapers.length) * 0.8));
          }
        }
        
        // Double-check: ensure it's always 0-1
        relevanceScore = Math.max(0, Math.min(1, relevanceScore));
        
        // Stage 7: Exclusion reason = exactly one dimension + short "useful for instead"
        const EXCLUSION_DIMENSIONS = ['domain mismatch', 'population mismatch', 'method mismatch', 'outcome mismatch', 'too broad / too narrow', 'outdated compared to essential set'];
        let exclusionReason = null;
        let exclusionDimension = null;
        let exclusionUsefulFor = null;
        try {
          const essentialTitles = essentialPapers.slice(0, 6).map(p => `"${p.title}"`).join(', ');
          const exclusionPrompt = `You must explain why this paper was NOT selected as essential using exactly ONE dimension from this list, plus one short "useful for instead" phrase.

ALLOWED DIMENSIONS (use exactly one):
- domain mismatch
- population mismatch
- method mismatch
- outcome mismatch
- too broad / too narrow
- outdated compared to essential set

USER'S RESEARCH QUERY:
"${title}"

ESSENTIAL PAPERS SELECTED (${essentialPapers.length} papers):
${essentialTitles}

ADDITIONAL PAPER (not selected):
Title: "${paper.title || 'Unknown'}"
${paper.year ? `Year: ${paper.year}` : ''}
Abstract: "${(paper.abstract || '').substring(0, 800)}"

TASK:
1. Pick exactly ONE dimension from the list above that best explains why this paper was not chosen as essential.
2. Write one short phrase (under 10 words) for "what it's useful for instead" (e.g. "background on related field", "different population context", "methodological comparison").

Respond with valid JSON only, no markdown or extra text:
{ "dimension": "<exactly one dimension from the list>", "usefulFor": "<short phrase under 10 words>" }`;
          const exclusionResult = await withGeminiRetry(() =>
            exclusionModel.generateContent(exclusionPrompt)
          );
          const exclusionText = exclusionResult.response.text().trim().replace(/^```json?\s*|\s*```$/g, '').trim();
          const parsed = JSON.parse(exclusionText);
          const dim = (parsed.dimension || '').toLowerCase().trim();
          const normalizedDim = dim.replace(/\s*\/\s*/g, ' / ');
          exclusionDimension = EXCLUSION_DIMENSIONS.find(d => normalizedDim === d || normalizedDim.includes(d.split(' / ')[0]) || normalizedDim.includes(d.split(' / ')[1])) || EXCLUSION_DIMENSIONS[0];
          exclusionUsefulFor = (parsed.usefulFor || '').trim().replace(/\s+/g, ' ').substring(0, 80) || 'additional context';
          exclusionReason = `${exclusionDimension.charAt(0).toUpperCase() + exclusionDimension.slice(1)}. Useful for: ${exclusionUsefulFor}.`;
        } catch (error) {
          console.warn(`⚠️ Failed to generate exclusion reason for "${paper.title}":`, error.message);
          exclusionDimension = 'domain mismatch';
          exclusionUsefulFor = 'additional context';
          exclusionReason = `Domain mismatch. Useful for: additional context.`;
        }
        return {
          ...paper,
          excerpt: null,
          excerptSource: 'none',
          extractionStatus: 'not-extracted',
          relevanceScore: relevanceScore,
          exclusionReason,
          exclusionDimension,
          exclusionUsefulFor
        };
    };

    const additionalPapersProcessed = [];
    for (const batch of chunkArray(additionalPapers, EXCLUSION_LLM_CONCURRENCY)) {
      const batchResults = await Promise.all(batch.map((p) => processAdditionalPaperForExclusion(p)));
      additionalPapersProcessed.push(...batchResults);
    }
    
    console.log(`✅ Exclusion reasons generated for additional papers`);

    // Log excerpt statistics
    const pdfExcerpts = papersWithExcerpts.filter(p => p.excerptSource === 'pdf_text').length;
    const abstractExcerpts = papersWithExcerpts.filter(p => p.excerptSource === 'abstract').length;
    console.log(`📊 Excerpt extraction summary: ${pdfExcerpts} from PDF text, ${abstractExcerpts} from abstracts (essential papers only)`);

    // REVAMPED: Generate unique reading reasons for essential papers
    await updateJobProgress(jobId, 93, 'Generating reading recommendations...');
    
    // Ensure essential papers have normalized relevanceScore (should already be set, but double-check)
    const papersWithRelevanceScore = papersWithExcerpts.map(paper => {
      // If relevanceScore not set or > 1.0, normalize it
      if (paper.relevanceScore === undefined || paper.relevanceScore > 1.0) {
        const rawScore = paper.networkRelevance?.rawScore || paper.networkRelevance?.score || paper.valueScore || 0;
        paper.relevanceScore = Math.max(0, Math.min(1, rawScore / 150));
      }
      // Ensure it's always 0-1
      paper.relevanceScore = Math.max(0, Math.min(1, paper.relevanceScore));
      return paper;
    });
    
    console.log(`🎯 Generating unique reading reasons for ${essentialPapers.length} essential papers...`);
    
    // Add timeout wrapper to prevent infinite hanging (max 5 minutes for reading reasons)
    const READING_REASONS_TIMEOUT = 5 * 60 * 1000; // 5 minutes
    let essentialPapersWithReasons;
    
    try {
      const readingReasonsPromise = generateReadingReasonsForEssentialPapers(
        papersWithRelevanceScore,
        title,
        intentSignature
      );
      
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Reading reasons generation exceeded timeout')), READING_REASONS_TIMEOUT)
      );
      
      essentialPapersWithReasons = await Promise.race([readingReasonsPromise, timeoutPromise]);
      console.log(`✅ Reading reasons generated for essential papers`);
    } catch (error) {
      if (error.message === 'Reading reasons generation exceeded timeout') {
        console.error(`⏱️ Reading reasons generation timed out after ${READING_REASONS_TIMEOUT/1000}s. Using fallback reasons for all papers.`);
        // Use fallback reasons for all papers if timeout
        essentialPapersWithReasons = papersWithRelevanceScore.map(paper => ({
          ...paper,
          readingReasons: generateFallbackReasons(paper, { query: title, keyTerms: intentSignature.keyTerms, intentType: intentSignature.intentType })
        }));
      } else {
        // Re-throw other errors
        throw error;
      }
    }
    
    // REVAMPED: Generate action items for each essential paper (now async with AI)
    console.log(`📋 Generating action items for essential papers...`);
    const essentialPapersWithActions = await Promise.all(
      essentialPapersWithReasons.map(async (paper) => {
        const actionItems = await generateActionItems(paper, title, intentSignature, paper.position);
        return {
          ...paper,
          actionItems: actionItems
        };
      })
    );
    
    console.log(`✅ Action items generated for essential papers`);

    // Stage 6: Classify essential papers (evidence role, reading priority) and set-level limits
    await updateJobProgress(jobId, 95, 'Classifying evidence roles and reading priorities...');
    let essentialPapersWithRoles = essentialPapersWithActions;
    let evidenceLimits = { canSupport: [], cannotSupport: [] };
    try {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: 'gemini-2.5-pro' });
      const paperListForRole = essentialPapersWithActions.map((p, i) =>
        `${i + 1}. "${p.title}" (${p.year || 'Unknown'}): ${(p.abstract || '').substring(0, 300)}`
      ).join('\n');
      const rolePrompt = `You are classifying a set of essential papers for a research query.

USER'S RESEARCH QUERY:
"${title}"

ESSENTIAL PAPERS (in order):
${paperListForRole}

TASK 1 - For EACH paper, assign exactly one value for:
- evidenceRole: "primary_evidence" | "context" | "counterexample"
  - primary_evidence: direct empirical or theoretical support for the query's core claims
  - context: background, definitions, or framing that supports understanding (not the main evidence)
  - counterexample: presents contrasting evidence, limitations, or alternative views the user should know
- readingPriority: "must_read" | "safe_to_skim"
  - must_read: core arguments, methods, or findings that are necessary to answer the query
  - safe_to_skim: useful but secondary; can skim for key points if time is limited

TASK 2 - For the SET as a whole, list:
- canSupport: 3-5 short phrases describing what claims or conclusions this set CAN support (e.g. "causal effect of X on Y in population Z", "prevalence of phenomenon P").
- cannotSupport: 2-4 short phrases describing what this set CANNOT support or its limits (e.g. "generalization beyond domain D", "temporal trends after 2020", "mechanism-level explanation").

Respond with valid JSON only, no markdown or extra text:
{
  "papers": [
    { "position": 1, "evidenceRole": "primary_evidence", "readingPriority": "must_read" },
    ...
  ],
  "evidenceLimits": {
    "canSupport": ["claim 1", "claim 2", ...],
    "cannotSupport": ["limit 1", "limit 2", ...]
  }
}`;
      const roleResult = await model.generateContent(rolePrompt);
      const roleText = roleResult.response.text().trim().replace(/^```json?\s*|\s*```$/g, '').trim();
      const parsed = JSON.parse(roleText);
      if (parsed.papers && Array.isArray(parsed.papers)) {
        const byPosition = Object.fromEntries((parsed.papers || []).map(p => [p.position, p]));
        essentialPapersWithRoles = essentialPapersWithActions.map((p, i) => {
          const pos = i + 1;
          const r = byPosition[pos] || {};
          return {
            ...p,
            evidenceRole: r.evidenceRole === 'primary_evidence' || r.evidenceRole === 'context' || r.evidenceRole === 'counterexample' ? r.evidenceRole : 'primary_evidence',
            readingPriority: r.readingPriority === 'must_read' || r.readingPriority === 'safe_to_skim' ? r.readingPriority : 'must_read'
          };
        });
      }
      if (parsed.evidenceLimits && typeof parsed.evidenceLimits === 'object') {
        evidenceLimits = {
          canSupport: Array.isArray(parsed.evidenceLimits.canSupport) ? parsed.evidenceLimits.canSupport : [],
          cannotSupport: Array.isArray(parsed.evidenceLimits.cannotSupport) ? parsed.evidenceLimits.cannotSupport : []
        };
      }
      console.log(`✅ Evidence roles and limits classified`);
    } catch (error) {
      console.warn(`⚠️ Evidence role/limits classification failed, using defaults:`, error.message);
      essentialPapersWithRoles = essentialPapersWithActions.map(p => ({
        ...p,
        evidenceRole: 'primary_evidence',
        readingPriority: 'must_read'
      }));
    }

    // REVAMPED: Generate simplified, authoritative summary
    await updateJobProgress(jobId, 96, 'Creating research recommendations...');
    
    const finalEssentialCount = essentialPapersWithRoles.length;
    const finalAdditionalCount = additionalPapersProcessed.length;
    // Total papers available overall = essential + additional (so declaration sums correctly, e.g. "analyzed 70, selected these 5")
    const totalPapers = finalEssentialCount + finalAdditionalCount;
    const keyTerms = intentSignature.keyTerms.slice(0, 3).join(' and ');
    
    const confidenceLevel = finalEssentialCount >= 5 ? 'comprehensive' : 
                           finalEssentialCount >= 3 ? 'strong' : 'careful';
    
    // Generate concise title from query using gemini-2.5-flash
    let conciseTitle = title;
    try {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
      const titlePrompt = `Generate a concise, informative research title (maximum 12 words) from this research query. The title should capture the core research question or topic without being too verbose.

Query: "${title}"

Return ONLY the title, nothing else. Make it specific and clear.`;
      
      const titleResult = await model.generateContent(titlePrompt);
      const generatedTitle = titleResult.response.text().trim();
      // Clean up the title (remove quotes, extra whitespace)
      conciseTitle = generatedTitle.replace(/^["']|["']$/g, '').trim();
      // Fallback if title is too long or empty
      if (conciseTitle.length > 120 || conciseTitle.length < 10) {
        conciseTitle = title.length > 100 ? title.substring(0, 100) + '...' : title;
      }
      console.log(`✅ Generated concise title: "${conciseTitle}"`);
    } catch (error) {
      console.warn(`⚠️ Failed to generate concise title, using original:`, error.message);
      conciseTitle = title.length > 100 ? title.substring(0, 100) + '...' : title;
    }
    
    const summaryTitle = `Your ${finalEssentialCount} Essential Papers for "${conciseTitle}"`;
    const declaration = `I've analyzed ${totalPapers} papers and selected these ${finalEssentialCount} as your starting point for what to read and how to use each paper.`;
    const authority = finalEssentialCount >= 5 
      ? `These ${finalEssentialCount} papers provide comprehensive coverage. Read them in order.${finalAdditionalCount > 0 ? ` ${finalAdditionalCount} more papers are available if you need deeper coverage.` : ''}`
      : finalEssentialCount >= 3 
      ? `Start with these ${finalEssentialCount} papers. They directly address your research needs.${finalAdditionalCount > 0 ? ` ${finalAdditionalCount} more papers are available if you need more depth.` : ''}`
      : `These are the most relevant papers available for your intent. Begin here.${finalAdditionalCount > 0 ? ` ${finalAdditionalCount} more papers are available.` : ''}`;
    
    // Generate "How to Proceed" guidance dynamically using AI
    let howToProceed = null;
    try {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
      
      const paperSummaries = essentialPapersWithRoles.slice(0, 6).map((paper, idx) => 
        `${idx + 1}. "${paper.title}" (${paper.year || 'Unknown'}): ${paper.abstract?.substring(0, 200) || 'No abstract'}`
      ).join('\n');
      
      const proceedPrompt = `Generate a "How to Proceed" guide for a research query based on the selected essential papers.

USER'S RESEARCH QUERY:
"${title}"

ESSENTIAL PAPERS SELECTED (${finalEssentialCount} papers):
${paperSummaries}

TASK:
Generate a "How to Proceed" section with 4-6 bullet points that gives the user a headstart on:
1. How to approach reading these papers (reading order, strategy)
2. What important content to look for within each paper
3. How the papers connect to each other and to the research query
4. Specific insights or methods to extract from each paper

CRITICAL FORMATTING REQUIREMENTS:
- Use markdown bullet points (start each line with "- " or "* ")
- Each bullet point should be 2-3 sentences
- Use **bold** for emphasis on key terms, paper titles, or important concepts
- Separate each bullet point with a blank line for readability
- Be specific about paper content and how it relates to the query

Example format:
- **Start with [Paper Title]** - [2-3 sentences explaining why and what to look for]

- **Then read [Paper Title]** - [2-3 sentences explaining the connection and what to extract]

- **Focus on [specific concept/method]** - [2-3 sentences explaining how it relates to the query]

Return ONLY the bullet point list in markdown format, nothing else. Make it easy to read with proper spacing.`;
      
      const proceedResult = await model.generateContent(proceedPrompt);
      howToProceed = proceedResult.response.text().trim();
      console.log(`✅ Generated "How to Proceed" guidance`);
    } catch (error) {
      console.warn(`⚠️ Failed to generate "How to Proceed", using fallback:`, error.message);
      // Fallback to basic guidance with bullet points
      howToProceed = `- **Start with the prioritized papers above** - Read them in the order shown. Each has been selected for specific relevance to your query.

- **Follow the reading guidance** - Use the "What to do" instructions to focus on the most relevant sections of each paper.

- **Explore the full list below** - After the priority papers, browse the complete list for additional context and depth.

- **Pay attention to connections** - Papers marked as "Foundational" provide core concepts that support other papers in your results.`;
    }
    
    // Generate selection criteria explaining what was excluded and why these papers were selected
    let selectionCriteria = null;
    const excludedCount = totalPapers - finalEssentialCount - finalAdditionalCount;
    try {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
      
      const essentialTitles = essentialPapersWithRoles.slice(0, 6).map((paper, idx) => 
        `${idx + 1}. "${paper.title}" (${paper.year || 'Unknown'})`
      ).join('\n');
      
      const criteriaPrompt = `Generate a brief "Selection Criteria" explanation for a research query.

USER'S RESEARCH QUERY:
"${title}"

TOTAL PAPERS ANALYZED: ${totalPapers}
ESSENTIAL PAPERS SELECTED: ${finalEssentialCount}
ADDITIONAL PAPERS AVAILABLE: ${finalAdditionalCount}
EXCLUDED PAPERS: ${excludedCount}

ESSENTIAL PAPERS SELECTED:
${essentialTitles}

TASK:
Generate a concise 2-3 sentence explanation that:
1. Briefly explains what types of papers were excluded (e.g., papers without direct relevance, outdated methods, papers superseded by reviews, papers lacking key context)
2. Explains why these specific ${finalEssentialCount} papers were selected over other candidates (e.g., direct connection to query, specific methods/findings, foundational importance, recent and relevant)

Be specific but concise. Focus on decision logic that builds trust.

Example format:
"Papers without direct experimental validation, purely computational studies lacking biological context, and older methods superseded by recent reviews were excluded. These ${finalEssentialCount} papers were selected because they directly address [key aspect] with [specific methods/findings], making them ideal for [specific use case] despite [acknowledge any limitations]."

Return ONLY the 2-3 sentence explanation, nothing else.`;
      
      const criteriaResult = await model.generateContent(criteriaPrompt);
      selectionCriteria = criteriaResult.response.text().trim();
      console.log(`✅ Generated selection criteria`);
    } catch (error) {
      console.warn(`⚠️ Failed to generate selection criteria, using fallback:`, error.message);
      selectionCriteria = excludedCount > 0
        ? `From ${totalPapers} papers analyzed, ${excludedCount} were excluded due to lack of direct relevance, outdated methods, or insufficient context. These ${finalEssentialCount} papers were selected for their direct connection to your query and actionable insights.`
        : `From these ${totalPapers} papers, ${finalEssentialCount} were selected as essential for their direct connection to your query and actionable insights${finalAdditionalCount > 0 ? `; ${finalAdditionalCount} additional papers are available for deeper exploration` : ''}.`;
    }
    
    // Generate explicit exclusion section
    let exclusionNote = null;
    try {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
      
      const exclusionPrompt = `Generate a brief "Not Included" section explaining what types of papers were excluded.

USER'S RESEARCH QUERY:
"${title}"

KEY TERMS: ${keyTerms.join(', ')}

TOTAL PAPERS ANALYZED: ${totalPapers}
ESSENTIAL PAPERS SELECTED: ${finalEssentialCount}

TASK:
Generate a single sentence (or two short sentences) that explicitly states what was NOT included and why, to build trust and transparency.

Format:
"Not Included: [specific types of papers] were deprioritized [reason] to keep the reading set focused and actionable."

Be specific about what was excluded (e.g., "Purely computational papers without experimental validation", "Older studies superseded by recent reviews", "Papers lacking [specific context]"). 

Example:
"Not Included: Purely computational off-target prediction papers without neuronal context and older Cas9 specificity studies superseded by recent reviews were deprioritized to keep the reading set focused and actionable."

Return ONLY the exclusion sentence(s), nothing else.`;
      
      const exclusionResult = await model.generateContent(exclusionPrompt);
      exclusionNote = exclusionResult.response.text().trim();
      console.log(`✅ Generated exclusion note`);
    } catch (error) {
      console.warn(`⚠️ Failed to generate exclusion note, using fallback:`, error.message);
      exclusionNote = `Not Included: Papers without direct relevance to your query or lacking sufficient context were deprioritized to keep the reading set focused and actionable.`;
    }
    
    const enhancedSummary = {
      title: summaryTitle,
      declaration: declaration,
      selectionCriteria: selectionCriteria,
      authority: authority,
      confidence: confidenceLevel,
      essentialCount: finalEssentialCount,
      additionalCount: finalAdditionalCount,
      totalPapers: totalPapers,
      keyTerms: keyTerms,
      howToProceed: howToProceed,
      exclusionNote: exclusionNote,
      evidenceLimits: evidenceLimits // What claims this set can/cannot support (limits)
    };
    
    console.log(`✅ Simplified summary generated:`, enhancedSummary);
    
    // Update progress to 100%
    await updateJobProgress(jobId, 100, 'Finalizing research recommendations...');

    // REVAMPED: Assemble final result with essential and additional papers
    const finalResult = {
      essentialPapers: essentialPapersWithRoles,
      additionalPapers: additionalPapersProcessed,
      query: title,
      processingTime: Date.now() - startTime,
      completedAt: new Date().toISOString(),
      searchMetadata,
      querySignals,
      summary: enhancedSummary,
      intentSignature: {
        keyTerms: intentSignature.keyTerms,
        intentType: intentSignature.intentType
      },
      metadata: {
        paperCount: totalPapers,
        sources: [...new Set(deduplicatedPapers.map(p => p.source || (p.isArxiv ? 'arxiv' : 'other')))],
        searchType: searchMetadata.searchType,
        essentialCount: finalEssentialCount,
        additionalCount: finalAdditionalCount,
        querySignals,
        contextScoring: contextScoringStats,
        ...(searchMetadata.insights && { insights: searchMetadata.insights })
      }
    };

    console.log(`📊 Final result structure for job ${jobId}:`, {
      essentialPapers: finalResult.essentialPapers.length,
      additionalPapers: finalResult.additionalPapers.length,
      totalPapers: finalResult.metadata.paperCount,
      hasSummary: !!finalResult.summary,
      searchType: finalResult.searchMetadata?.searchType
    });

    // Sanitize the final result to remove problematic Unicode characters before saving
    console.log(`🧹 Sanitizing research results to remove problematic Unicode characters...`);
    const sanitizedResult = sanitizeUnicodeForJSON(finalResult);
    console.log(`✅ Research results sanitized successfully`);

    const { error: finalUpdateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: sanitizedResult
      })
      .eq('id', jobId);

    if (finalUpdateError) {
      console.error(`❌ Failed to save research results:`, finalUpdateError);
      throw new Error(`Failed to save research results: ${finalUpdateError.message}`);
    }

    console.log(`🎉 Research job ${jobId} completed successfully in ${Date.now() - startTime}ms`);

  } catch (error) {
    // Check if error is due to cancellation
    if (error.message === 'Job was cancelled') {
      console.log(`✅ Job ${jobId} cancellation handled gracefully`);
      return; // Don't mark as error, just stop processing
    }
    
    console.error(`❌ Research job ${jobId} failed:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Extract full text from PDF URL for a paper
 * @param {Object} paper - Paper object with url, arxivId, or doi
 * @returns {Promise<string|null>} - Extracted full text or null if extraction fails
 */
async function extractFullTextFromPaper(paper) {
  const extractionStartTime = Date.now();
  const paperTitle = paper.title || 'Unknown';
  const paperYear = paper.year || 'Unknown';
  
  try {
    console.log(`📄 [FULL TEXT EXTRACTION] Starting extraction for: "${paperTitle}" (${paperYear})`);
    
    let pdfUrl = null;
    let urlSource = 'none';
    
    // Determine PDF URL from paper data
    if (paper.url && paper.url.includes('arxiv.org')) {
      // Extract arXiv ID and construct PDF URL
      const arxivMatch = paper.url.match(/arxiv\.org(?:\/abs|\/pdf)?\/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
      if (arxivMatch) {
        pdfUrl = `https://arxiv.org/pdf/${arxivMatch[1]}.pdf`;
        urlSource = 'arxiv_url';
        console.log(`🔗 [FULL TEXT EXTRACTION] Found arXiv URL from paper.url: ${pdfUrl}`);
      } else if (paper.arxivId) {
        pdfUrl = `https://arxiv.org/pdf/${paper.arxivId}.pdf`;
        urlSource = 'arxiv_id';
        console.log(`🔗 [FULL TEXT EXTRACTION] Using arxivId: ${pdfUrl}`);
      }
    } else if (paper.arxivId) {
      pdfUrl = `https://arxiv.org/pdf/${paper.arxivId}.pdf`;
      urlSource = 'arxiv_id_direct';
      console.log(`🔗 [FULL TEXT EXTRACTION] Using direct arxivId: ${pdfUrl}`);
    } else if (paper.links?.urls) {
      // Check for PDF URLs in links
      const pdfLink = paper.links.urls.find(url => url.includes('.pdf'));
      if (pdfLink) {
        pdfUrl = pdfLink;
        urlSource = 'links_urls';
        console.log(`🔗 [FULL TEXT EXTRACTION] Found PDF URL in links: ${pdfUrl}`);
      }
    }
    
    if (!pdfUrl) {
      console.log(`⚠️ [FULL TEXT EXTRACTION] No PDF URL found for "${paperTitle}" - skipping full text extraction`);
      console.log(`   [FULL TEXT EXTRACTION] Available data:`, {
        hasUrl: !!paper.url,
        hasArxivId: !!paper.arxivId,
        hasLinks: !!paper.links,
        url: paper.url,
        arxivId: paper.arxivId
      });
      return null;
    }
    
    console.log(`📥 [FULL TEXT EXTRACTION] Downloading PDF from: ${pdfUrl} (source: ${urlSource})`);
    const downloadStartTime = Date.now();
    
    // Download and extract text from PDF
    const pdfResponse = await fetch(pdfUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      signal: AbortSignal.timeout(15000) // 15 second timeout
    });
    
    const downloadTime = Date.now() - downloadStartTime;
    
    if (!pdfResponse.ok) {
      console.warn(`⚠️ [FULL TEXT EXTRACTION] Failed to download PDF (${pdfResponse.status} ${pdfResponse.statusText}) in ${downloadTime}ms`);
      return null;
    }
    
    console.log(`✅ [FULL TEXT EXTRACTION] PDF downloaded successfully in ${downloadTime}ms`);
    
    const parseStartTime = Date.now();
    const pdfBuffer = Buffer.from(await pdfResponse.arrayBuffer());
    console.log(`📦 [FULL TEXT EXTRACTION] PDF buffer size: ${pdfBuffer.length} bytes`);
    
    // Use pdf-parse for text extraction (same as paperContentService)
    const pdf = (await import('pdf-parse/lib/pdf-parse.js')).default;
    const data = await pdf(pdfBuffer);
    const parseTime = Date.now() - parseStartTime;
    
    console.log(`📝 [FULL TEXT EXTRACTION] PDF parsed in ${parseTime}ms (${data.numpages} pages)`);
    
    // Clean extracted text and remove problematic Unicode characters
    let extractedText = data.text
      // Remove null bytes and control characters first (critical for database storage)
      .replace(/\u0000/g, '') // Remove null bytes
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, ' ') // Remove control characters
      // Normalize whitespace
      .replace(/\s+/g, ' ')
      .replace(/\n\s*\n/g, '\n')
      // Remove problematic Unicode escape sequences
      .replace(/\\u0000/g, '') // Remove escaped null bytes
      .trim();
    
    if (extractedText.length < 100) {
      console.warn(`⚠️ [FULL TEXT EXTRACTION] Extracted text too short: ${extractedText.length} characters (minimum: 100)`);
      return null;
    }
    
    const totalTime = Date.now() - extractionStartTime;
    console.log(`✅ [FULL TEXT EXTRACTION] Successfully extracted ${extractedText.length} characters from "${paperTitle}" in ${totalTime}ms`);
    console.log(`   [FULL TEXT EXTRACTION] Breakdown: download=${downloadTime}ms, parse=${parseTime}ms, total=${totalTime}ms`);
    
    return extractedText;
    
  } catch (error) {
    const totalTime = Date.now() - extractionStartTime;
    console.error(`❌ [FULL TEXT EXTRACTION] Error extracting full text from "${paperTitle}" after ${totalTime}ms:`, {
      error: error.message,
      errorType: error.constructor.name,
      stack: error.stack?.split('\n')[0]
    });
    return null;
  }
}

/**
 * Extract full text from multiple papers with time-based adaptation
 * @param {Array} papers - Array of papers sorted by recency
 * @param {number} maxPapers - Maximum number of papers to process (default: 6)
 * @param {number} maxTimeMs - Maximum time to spend on extraction in milliseconds (default: 30000)
 * @returns {Promise<Array>} - Array of papers with fullText property added
 */
async function extractFullTextFromTopPapers(papers, maxPapers = 6, maxTimeMs = 30000) {
  const startTime = Date.now();
  const papersWithFullText = [];
  
  console.log(`🚀 [HYBRID EXTRACTION] Starting hybrid full text extraction process`);
  console.log(`   [HYBRID EXTRACTION] Input: ${papers.length} total papers`);
  console.log(`   [HYBRID EXTRACTION] Configuration: maxPapers=${maxPapers}, maxTime=${maxTimeMs}ms`);
  
  // Sort papers by year (most recent first), then by relevance score
  const sortedPapers = [...papers].sort((a, b) => {
    const yearA = a.year || 0;
    const yearB = b.year || 0;
    if (yearB !== yearA) {
      return yearB - yearA; // Most recent first
    }
    // Use valueScore for sorting (raw score), not relevanceScore (normalized)
    return (b.valueScore || b.networkRelevance?.score || 0) - (a.valueScore || a.networkRelevance?.score || 0);
  });
  
  // Log sorting results
  console.log(`📊 [HYBRID EXTRACTION] Papers sorted by recency and relevance:`);
  sortedPapers.slice(0, maxPapers).forEach((p, i) => {
    // Ensure relevanceScore is normalized (0-1) before displaying
    const normalizedScore = p.relevanceScore !== undefined 
      ? Math.max(0, Math.min(1, p.relevanceScore)) 
      : (p.networkRelevance?.score ? Math.min(p.networkRelevance.score / 150, 1.0) : 0);
    console.log(`   ${i + 1}. "${p.title}" (${p.year || 'Unknown'}) - Score: ${Math.round(normalizedScore * 100)}%`);
  });
  
  // Process top papers up to maxPapers or until time limit
  const papersToProcess = sortedPapers.slice(0, maxPapers);
  
  console.log(`📚 [HYBRID EXTRACTION] Processing top ${papersToProcess.length} papers for full text extraction`);
  
  for (let i = 0; i < papersToProcess.length; i++) {
    const paper = papersToProcess[i];
    const elapsedTime = Date.now() - startTime;
    const remainingTime = maxTimeMs - elapsedTime;
    
    console.log(`\n📄 [HYBRID EXTRACTION] Processing paper ${i + 1}/${papersToProcess.length}: "${paper.title}"`);
    console.log(`   [HYBRID EXTRACTION] Elapsed: ${elapsedTime}ms, Remaining: ${remainingTime}ms`);
    
    // Check if we've exceeded time limit
    if (elapsedTime > maxTimeMs) {
      console.log(`⏱️ [HYBRID EXTRACTION] Time limit reached (${elapsedTime}ms > ${maxTimeMs}ms), stopping extraction`);
      console.log(`   [HYBRID EXTRACTION] Processed ${i}/${papersToProcess.length} papers before time limit`);
      break;
    }
    
    // Check if paper already has fullText extracted - skip re-extraction to avoid losing valid content
    if (paper.fullText && paper.hasFullText) {
      console.log(`✅ [HYBRID EXTRACTION] Paper ${i + 1} already has fullText (${paper.fullText.length} chars), skipping extraction`);
      papersWithFullText.push({
        ...paper,
        // Preserve existing fullText and hasFullText
        fullText: paper.fullText,
        hasFullText: true
      });
      continue;
    }
    
    const paperExtractionStart = Date.now();
    
    // Extract full text only if not already extracted
    const fullText = await extractFullTextFromPaper(paper);
    
    const paperExtractionTime = Date.now() - paperExtractionStart;
    
    papersWithFullText.push({
      ...paper,
      fullText: fullText || null,
      hasFullText: !!fullText
    });
    
    if (fullText) {
      console.log(`✅ [HYBRID EXTRACTION] Paper ${i + 1} completed successfully in ${paperExtractionTime}ms`);
    } else {
      console.log(`⚠️ [HYBRID EXTRACTION] Paper ${i + 1} extraction failed in ${paperExtractionTime}ms`);
    }
    
    // Small delay between extractions to avoid overwhelming the system
    if (i < papersToProcess.length - 1) {
      console.log(`   [HYBRID EXTRACTION] Waiting 500ms before next extraction...`);
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  
  const totalTime = Date.now() - startTime;
  const successCount = papersWithFullText.filter(p => p.hasFullText).length;
  const failureCount = papersWithFullText.length - successCount;
  
  console.log(`\n📊 [HYBRID EXTRACTION] Extraction Summary:`);
  console.log(`   ✅ Success: ${successCount}/${papersWithFullText.length} papers`);
  console.log(`   ❌ Failed: ${failureCount}/${papersWithFullText.length} papers`);
  console.log(`   ⏱️ Total time: ${totalTime}ms (${(totalTime / 1000).toFixed(2)}s)`);
  console.log(`   📈 Success rate: ${Math.round((successCount / papersWithFullText.length) * 100)}%`);
  
  if (successCount > 0) {
    const avgTextLength = papersWithFullText
      .filter(p => p.hasFullText)
      .reduce((sum, p) => sum + (p.fullText?.length || 0), 0) / successCount;
    console.log(`   📝 Average extracted text length: ${Math.round(avgTextLength)} characters`);
  }
  
  return papersWithFullText;
}

/**
 * Generate enhanced summary using AI with hybrid full text extraction
 */
async function generateEnhancedSummary(query, papers, searchMetadata) {
  const summaryStartTime = Date.now();
  
  try {
    // Initialize GoogleGenerativeAI
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    // Use gemini-2.5-pro for content generation (enhanced summary)
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });
    
    // Extract full text from top 15 most recent papers (for literature review)
    // These papers will have their parsed PDF text used in the summary
    const maxFullTextPapers = 15;
    const maxExtractionTime = 35000; // 35 seconds max for extraction
    
    console.log(`\n🔍 [SUMMARY GENERATION] Starting hybrid full text extraction for research query: "${query}"`);
    console.log(`   [SUMMARY GENERATION] Total papers available: ${papers.length}`);
    console.log(`   [SUMMARY GENERATION] Extraction config: maxPapers=${maxFullTextPapers}, maxTime=${maxExtractionTime}ms`);
    
    // Check if papers already have fullText extracted (to avoid redundant extraction)
    const sortedTopPapers = [...papers]
      .sort((a, b) => {
        const yearA = a.year || 0;
        const yearB = b.year || 0;
        if (yearB !== yearA) return yearB - yearA;
        // Use valueScore for sorting (raw score), not relevanceScore (normalized)
        return (b.valueScore || b.networkRelevance?.score || 0) - (a.valueScore || a.networkRelevance?.score || 0);
      })
      .slice(0, maxFullTextPapers);
    
    const alreadyExtractedCount = sortedTopPapers.filter(p => p.fullText && p.hasFullText).length;
    console.log(`   [SUMMARY GENERATION] Papers with existing fullText: ${alreadyExtractedCount}/${sortedTopPapers.length}`);
    
    const extractionStartTime = Date.now();
    // extractFullTextFromTopPapers will skip re-extraction for papers that already have fullText
    const papersWithFullText = await extractFullTextFromTopPapers(
      papers, 
      maxFullTextPapers, 
      maxExtractionTime
    );
    const extractionTime = Date.now() - extractionStartTime;
    
    // Separate papers with and without full text
    const papersWithText = papersWithFullText.filter(p => p.hasFullText);
    const papersWithoutText = papersWithFullText.filter(p => !p.hasFullText);
    
    console.log(`\n📋 [SUMMARY GENERATION] Papers categorized:`);
    console.log(`   ✅ With full text: ${papersWithText.length} papers`);
    console.log(`   📄 With abstracts only: ${papersWithoutText.length} papers`);
    
    // Get additional papers that weren't processed for full text (for abstracts only)
    const sortedAllPapers = [...papers].sort((a, b) => {
      const yearA = a.year || 0;
      const yearB = b.year || 0;
      if (yearB !== yearA) return yearB - yearA;
      // Use valueScore for sorting (raw score), not relevanceScore (normalized)
      return (b.valueScore || b.networkRelevance?.score || 0) - (a.valueScore || a.networkRelevance?.score || 0);
    });
    
    const additionalPapers = sortedAllPapers
      .slice(maxFullTextPapers)
      .slice(0, 4); // Add 4 more papers with abstracts only
    
    console.log(`   📚 Additional papers (abstracts only): ${additionalPapers.length} papers`);
    
    const sources = [...new Set(papers.map(p => sanitizeStringForPrompt(p.source || 'unknown')))];
    console.log(`   🔗 Sources: ${sources.join(', ')}`);
    
    // Build prompt with hybrid approach: full text for top 8 recent papers, abstracts for others
    // Sanitize query to prevent any potential issues with user input
    const sanitizedQuery = sanitizeStringForPrompt(query);
    let prompt = `Based on this research query: "${sanitizedQuery}"

Found ${papers.length} papers from ${sources.join(', ')} sources (prioritizing recent evidence from 2020+):

**Top 15 Recent Papers with Full PDF Text Extracted** (${papersWithText.length} papers):
These papers have been parsed from their PDFs and contain the actual full text content. Use this parsed text as the primary source for your literature review, as it contains detailed methodology, results, and findings not fully captured in abstracts.

${papersWithText.map((p, i) => {
  // Use the actual parsed PDF text - show more context for better literature review
  const fullTextExcerpt = p.fullText 
    ? p.fullText.substring(0, 3000) + (p.fullText.length > 3000 ? '...' : '')
    : 'Full text extraction failed';
  
  // Include the excerpt that was extracted from the parsed text (for reference)
  const excerptNote = p.excerpt && p.excerptSource === 'pdf_text' 
    ? `\n   [Relevant Excerpt from Parsed Text]: ${sanitizeStringForPrompt(p.excerpt).substring(0, 500)}...`
    : '';
  
  // Sanitize all string fields from external APIs before including in prompt
  const sanitizedTitle = sanitizeStringForPrompt(p.title);
  const sanitizedSource = sanitizeStringForPrompt(p.source || 'unknown');
  const sanitizedAuthor = p.author 
    ? sanitizeStringForPrompt(p.author)
    : p.authors?.map(a => sanitizeStringForPrompt(a)).join(', ') || 'Unknown';
  const sanitizedAbstract = p.abstract 
    ? sanitizeStringForPrompt(p.abstract).substring(0, 400) + '...'
    : 'No abstract available';
  
  return `${i+1}. ${sanitizedTitle} (${p.year || 'Unknown'}) - ${sanitizedSource}
   Authors: ${sanitizedAuthor}
   Abstract: ${sanitizedAbstract}
   Full PDF Text (first 3000 chars from parsed PDF): ${fullTextExcerpt}${excerptNote}
   Relevance Score: ${Math.round(Math.max(0, Math.min(1, p.relevanceScore || 0)) * 100)}%`;
}).join('\n\n')}`;

    // Add papers without full text (but with abstracts)
    if (papersWithoutText.length > 0 || additionalPapers.length > 0) {
      const papersForAbstracts = [...papersWithoutText, ...additionalPapers].slice(0, 6);
      prompt += `\n\n**Additional Papers with Abstracts Only** (${papersForAbstracts.length} papers):
${papersForAbstracts.map((p, i) => {
        // Sanitize all string fields from external APIs before including in prompt
        const sanitizedTitle = sanitizeStringForPrompt(p.title);
        const sanitizedSource = sanitizeStringForPrompt(p.source || 'unknown');
        const sanitizedAuthor = p.author 
          ? sanitizeStringForPrompt(p.author)
          : p.authors?.map(a => sanitizeStringForPrompt(a)).join(', ') || 'Unknown';
        const sanitizedAbstract = p.abstract 
          ? sanitizeStringForPrompt(p.abstract).substring(0, 500) + '...'
          : 'No abstract available';
        
        return `${i+1}. ${sanitizedTitle} (${p.year || 'Unknown'}) - ${sanitizedSource}
   Authors: ${sanitizedAuthor}
   Abstract: ${sanitizedAbstract}
   Relevance Score: ${Math.round(Math.max(0, Math.min(1, p.relevanceScore || 0)) * 100)}%`;
      }).join('\n\n')}`;
    }

    if (searchMetadata.searchType === 'successive') {
      prompt += `\n\nSearch evolution:
${searchMetadata.searchHistory.map(h => {
        const sanitizedSummary = sanitizeStringForPrompt(h.summary || '');
        return `Iteration ${h.iteration}: ${h.results.length} papers - ${sanitizedSummary}`;
      }).join('\n')}`;
    }

    prompt += `\n\n**CRITICAL INSTRUCTIONS FOR LITERATURE REVIEW**:
- The top 15 papers above have been parsed from their actual PDF files. The "Full PDF Text" shown is the REAL extracted text from the PDF documents.
- You MUST use the actual parsed PDF text as your primary source for the literature review, NOT just the abstracts.
- Quote directly from the parsed PDF text when discussing methodology, results, findings, and conclusions.
- The excerpts shown are extracted from the parsed PDF text and highlight the most relevant sections.
- For these top 15 papers, the parsed PDF text is the authoritative source - it contains the complete paper content.
- When citing these papers, reference specific sections, methodologies, or findings from the parsed PDF text.
- The abstracts are provided for context, but the parsed PDF text should take precedence for detailed analysis.

Generate a comprehensive research summary that follows Cicadus core principles: clarity, explanation, and user value. The summary should help users understand WHY this research matters and HOW it connects to their needs.

**CICADUS CORE PRINCIPLES FOR THIS SUMMARY**:
- Explain WHY this research exists and what problems it solves
- Make complex concepts accessible without dumbing them down
- Show HOW findings connect to real-world applications
- Help users understand the bigger picture and implications
- Be warm, curious, and efficient like a smart peer
- Focus on learning, exploration, and knowledge connection
- Avoid repetition and formatting bugs
- Use clear, concise language without buzzword overload
- Focus on recent, relevant evidence (prioritize 2020+ papers)
- Provide specific, actionable future directions

**FORMAT** (follow this structure precisely):

[TITLE - One compelling, clear sentence that captures the main research theme and explains its significance. 8-15 words that make users want to learn more.]

[PRELUDE - 2-3 sentences that explain the research landscape in accessible terms, why this topic matters, and what we discovered. End with superscript references like ¹ ² ³]

## What We Found

(explain the key discoveries in clear, accessible language):

1. **[Main Category 1 - Use clear, descriptive names]**:

[Explain the finding in plain language, then provide technical details. Show WHY this matters and HOW it works. Include specific data points and end with superscript references like ¹ ² ³. Avoid buzzword overload - use clear, specific language instead of abstract terms like "ubiquitous computing" or "network-centric systems"]

[Another finding explained clearly with context and implications, ending with superscript references]

2. **[Main Category 2 - Use clear, descriptive names]**:

[Explain the approach/mechanism in accessible terms, then dive into technical details. Show the practical significance and end with superscript references]

[Another mechanism explained with real-world context and supporting evidence, ending with superscript references]

3. **[Main Category 3 - Use clear, descriptive names]**:

[Explain comparisons/analysis in clear terms, showing what this means for the field. Include specific data and end with superscript references]

[Explain theoretical implications in accessible language, showing how this advances understanding, ending with superscript references]

## Challenges & Limitations

(be honest and concise):

**MARKDOWN MARKER REFERENCE - USE THESE EXACT MARKERS WITH MANDATORY LINE BREAKS:**

The following markers MUST be followed by a newline character. These markers are used to parse and format your output:

**MARKER: ## (Double Hash - Section Heading)**
- **Usage:** ## Section Name
- **Line Break Rule:** MUST be on its own line with a line break BEFORE it. If there's a word with "##" in front of it, that's a subtopic/section heading and MUST have a line break before the "##". Then followed by a blank line after the heading.
- **Example:**
## Challenges & Limitations

- **WRONG:** ## Challenges & Limitations- **Item:** (no line break after ##)
- **WRONG:** Previous text## Challenges & Limitations (no line break before ##)

**MARKER: ** (Double Asterisk - Bold/Subtopic Title)**
- **Usage:** **Subtopic Name:**
- **Line Break Rule:** When used as a subtopic title in a bullet list, MUST be followed by a newline, then description text on next line with 2-space indent
- **Example:**
- **Computational Cost:**
  Description text here with superscripts¹.

- **WRONG:** - **Computational Cost:** Description text here... (description on same line)

**MARKER: - (Hyphen Space - Bullet Point)**
- **Usage:** - **Item:** or - Description
- **Line Break Rule:** MUST start on a new line. If followed by **Subtopic:**, description MUST be on next line. NEVER concatenate with previous text, citations, or superscripts.
- **Example:**
- **Main Subtopic:**
  Description text here with superscripts¹.

- **WRONG:** Previous text- **Item:** (no line break before -)
- **WRONG:** text[2]- **Enhanced Transfer Learning:** (no line break before -)
- **WRONG:** text¹²- **Topic:** (no line break before -)

**MARKER:   - (Two Spaces + Hyphen - Nested Bullet)**
- **Usage:**   - **Sub-subtopic:**
- **Line Break Rule:** MUST start on a new line with 2-space indent. Description MUST be on next line with 4-space indent
- **Example:**
- **Main Subtopic:**
  Description text here with superscripts¹.
  - **Sub-subtopic:**
    Nested detail text here with superscripts².

- **WRONG:** - **Main:** Text  - **Sub:** Text (no line breaks)

**CRITICAL MARKDOWN FORMATTING - FOLLOW THIS EXACT STRUCTURE (SAME AS "WHAT WE FOUND"):**

You MUST format like this (note the line breaks - use NUMBERED LIST format like "What We Found"):

## Challenges & Limitations

1. **Computational Cost:**
   Traditional architectures face scalability issues when processing large datasets, requiring significant computational resources¹⁰.

2. **Data Scarcity:**
   Limited training data availability poses challenges for model generalization, particularly in specialized domains².

3. **Interpretability Gaps:**
   Understanding model decision-making processes remains difficult, limiting clinical adoption³.

**NEVER format like this (WRONG - text on same line):**
- **Computational Cost:** Traditional architectures face scalability issues... (WRONG - description must be on NEW LINE)
1. **Computational Cost:** Traditional architectures face scalability issues... (WRONG - description must be on NEW LINE)

**IMPORTANT: Use numbered list format (1., 2., 3.) just like "What We Found" section, NOT bullet points (-).**

## Future Directions

(Show the path forward):

**REMEMBER: Use the markdown markers (##, **, -,   -) with mandatory line breaks as defined above.**

**CRITICAL MARKDOWN FORMATTING - FOLLOW THIS EXACT STRUCTURE (SAME AS "WHAT WE FOUND"):**

You MUST format like this (note the line breaks - use NUMBERED LIST format like "What We Found"):

## Future Directions

1. **Hybrid Architectures:**
   Develop sophisticated hybrid models that combine the strengths of different approaches, focusing on lightweight designs for real-time applications¹.

2. **Explainable AI:**
   Research novel interpretability techniques that explicitly link model decisions to clinical relevance, improving trust and adoption².

3. **Task-Specific Optimization:**
   Conduct systematic comparisons across various architectures to provide clearer guidelines for practitioners³.

**NEVER format like this (WRONG - text on same line):**
- **Hybrid Architectures:** Develop sophisticated hybrid models... (WRONG - description must be on NEW LINE)
1. **Hybrid Architectures:** Develop sophisticated hybrid models... (WRONG - description must be on NEW LINE)

**IMPORTANT: Use numbered list format (1., 2., 3.) just like "What We Found" section, NOT bullet points (-).**

## Why This Matters

(conclusion that explains the bigger picture):

**REMEMBER: Use the markdown markers (##, **, -,   -) with mandatory line breaks as defined above.**

**CRITICAL MARKDOWN FORMATTING - FOLLOW THIS EXACT STRUCTURE:**

You MUST format like this (note the line breaks):

## Why This Matters

This research reveals a nuanced picture of architectural trade-offs, showing how different approaches excel in different contexts. The findings provide actionable insights for researchers selecting appropriate models for their specific use cases, ultimately advancing the field through informed architectural choices¹²³.

**OR use numbered list format (PREFERRED - SAME AS "WHAT WE FOUND"):**

## Why This Matters

1. **Research Impact:**
   These findings help researchers make informed decisions about model selection based on their specific requirements and constraints¹.

2. **Practical Applications:**
   The comparative analysis reveals practical trade-offs that directly impact real-world deployment scenarios².

3. **Field Advancement:**
   Understanding these architectural nuances enables more efficient resource allocation and better performance optimization³.

**NEVER format like this (WRONG - text on same line):**
- **Impact:** This research reveals... (WRONG - description must be on NEW LINE)
1. **Impact:** This research reveals... (WRONG - description must be on NEW LINE)

**IMPORTANT: Use numbered list format (1., 2., 3.) just like "What We Found" section for consistency.**

**CRITICAL REQUIREMENTS**:
- ALWAYS provide a TITLE as the first line - this is MANDATORY
- Use superscript numbers (¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ¹⁰) to reference papers throughout
- Each paragraph should end with superscript references
- Explain WHY things matter before diving into technical details
- Use clear, accessible language that doesn't dumb down the science
- Show connections to real-world applications and implications
- Make users feel like they're learning from a smart, helpful peer
- Include specific quantitative data from abstracts
- Reference actual methodologies and results mentioned in papers
- Follow the exact structure shown above
- Do NOT use **TITLE**: or **PRELUDE**: formatting - just the content
- TITLE must be 8-15 words and capture the main research theme

**MANDATORY MARKDOWN MARKER RULES (CRITICAL FOR PARSING):**
- **## Marker:** MUST be on its own line with a line break before it. If you see "##" in front of a word, that's a section heading/subtopic and MUST have a line break before it. Section heading must be on its own line, then blank line, then content
- **Double Asterisk (**) Marker:** When used as **Subtopic:** in a bullet, MUST be followed by a newline, then description on next line with 2-space indent
- **- Marker:** MUST start on a new line. Never concatenate with previous text. If you see "- **Topic:**" pattern, it MUST have a line break before the "-". Examples: "text[2]- **Topic:**" is WRONG, should be "text[2]\n- **Topic:**"
- **  - Marker:** MUST start on a new line with 2-space indent. Description on next line with 4-space indent
- **MANDATORY: For ALL bullet points with subtopics (- **Subtopic:**), the description text MUST be on a NEW LINE after the colon. NEVER put description text on the same line as the bullet point title.**
- **MANDATORY: For nested subtopics (sub-subtopics), use 2 spaces of indentation before the "- " (  - **Sub-subtopic:**) and put description on a NEW LINE after the colon with 4-space indent.**
- **MANDATORY: Every markdown marker (##, **, -,   -) MUST be followed by appropriate line breaks as specified in the MARKDOWN MARKER REFERENCE section above.**

**PRE-SUBMISSION VALIDATION CHECKLIST:**
Before finalizing your response, verify:
1. ✅ Every ## heading is on its own line, followed by a blank line
2. ✅ Every - **Subtopic:** has description text on the NEXT LINE (not same line)
3. ✅ Every - bullet point starts on a NEW LINE (not concatenated with previous text)
4. ✅ Every nested   - **Sub-subtopic:** has description on NEXT LINE with 4-space indent
5. ✅ No markdown markers are concatenated with text (e.g., ##Heading- **Item:** is WRONG)
6. ✅ All sections (Challenges & Limitations, Future Directions, Why This Matters) use proper ## headings

**CRITICAL: When citing a paper, use ACTUAL QUOTES and EXCERPTS from the full text (if available) or abstracts. Do NOT simplify or paraphrase the paper's claims. If a paper says "X uses Y to claim Z", state it exactly as the paper states it. Include the specific methodology, findings, or claims as written in the paper's full text or abstract.**
- **When referencing unique contributions, methodologies, or findings, quote the exact language from the paper's full text (preferred) or abstract. This allows users to verify claims by clicking on citations.**
- **For papers with full text extracted, use detailed information from the full text including specific experimental results, methodologies, and findings that may not be in the abstract.**

**QUALITY CONTROL REQUIREMENTS**:
- NO repetition between title and prelude - each should be unique
- The prelude should NOT repeat the title - it should provide different information
- Avoid buzzword overload - use clear, specific language instead of jargon
- Prioritize recent papers (2020+) when discussing "recent evidence"
- Make future directions specific and actionable, not generic
- Keep sentences focused and readable - avoid cramming too many concepts
- Use concrete examples and specific technologies rather than abstract terms
- Ensure each section adds unique value without redundancy
- Title should be 8-15 words, prelude should be 2-3 sentences with different content`;

    console.log(`\n🤖 [SUMMARY GENERATION] Building prompt for AI summary generation...`);
    console.log(`   [SUMMARY GENERATION] Prompt includes:`);
    console.log(`      - ${papersWithText.length} papers with full text excerpts (2000 chars each)`);
    console.log(`      - ${papersWithoutText.length + additionalPapers.length} papers with abstracts only`);
    console.log(`      - Total prompt length: ~${Math.round(prompt.length / 1000)}k characters`);
    
    const generationStartTime = Date.now();
    console.log(`\n🤖 [SUMMARY GENERATION] Sending prompt to Gemini API...`);
    
    const result = await model.generateContent(prompt);
    let summary = result.response.text().trim();
    
    // Fix markdown formatting: ensure proper line breaks, bold text, and structure
    console.log(`🔧 [SUMMARY GENERATION] Fixing markdown formatting...`);
    const originalLength = summary.length;
    summary = fixMarkdownFormatting(summary);
    const fixedLength = summary.length;
    console.log(`   [SUMMARY GENERATION] Markdown fix complete: ${originalLength} → ${fixedLength} chars`);
    
    const generationTime = Date.now() - generationStartTime;
    const totalSummaryTime = Date.now() - summaryStartTime;
    
    console.log(`\n✅ [SUMMARY GENERATION] Summary generation completed:`);
    console.log(`   ⏱️ Total time: ${totalSummaryTime}ms (${(totalSummaryTime / 1000).toFixed(2)}s)`);
    console.log(`   📄 Extraction time: ${extractionTime}ms (${(extractionTime / 1000).toFixed(2)}s)`);
    console.log(`   🤖 AI generation time: ${generationTime}ms (${(generationTime / 1000).toFixed(2)}s)`);
    console.log(`   📝 Summary length: ${summary.length} characters`);
    console.log(`   📊 Time breakdown: extraction=${Math.round((extractionTime / totalSummaryTime) * 100)}%, generation=${Math.round((generationTime / totalSummaryTime) * 100)}%`);
    
    // Extract components
    const title = extractTitle(summary);
    let prelude = extractPrelude(summary);
    
    // Clean up prelude to remove any title repetition
    if (title && prelude) {
      // Remove the title from prelude if it appears there
      const titleWords = title.toLowerCase().split(/\s+/);
      const preludeWords = prelude.toLowerCase().split(/\s+/);
      
      // Check if title appears in prelude (allowing for some variation)
      const titleInPrelude = titleWords.every(word => 
        preludeWords.some(preludeWord => 
          preludeWord.includes(word) || word.includes(preludeWord)
        )
      );
      
      if (titleInPrelude && prelude.length > title.length) {
        // Try to find where the title ends in the prelude and remove it
        const titleIndex = prelude.toLowerCase().indexOf(title.toLowerCase());
        if (titleIndex === 0) {
          // Title is at the beginning of prelude, remove it
          prelude = prelude.substring(title.length).trim();
          // Remove any leading punctuation or spaces
          prelude = prelude.replace(/^[.,\s]+/, '');
        }
      }
    }
    
    return {
      title,
      prelude,
      keyFindings: extractKeyFindings(summary),
      challengesAndLimitations: extractChallengesAndLimitations(summary),
      futureDirections: extractFutureDirections(summary),
      whyThisMatters: extractWhyThisMatters(summary),
      conclusion: extractConclusion(summary),
      fullSummary: summary
    };
    
  } catch (error) {
    console.error("❌ Error generating enhanced summary:", error);
    
    // Define sources in the catch block to avoid reference error
    const sources = [...new Set(papers.map(p => p.source || 'unknown'))];
    
    // Create a fallback enhanced summary that still provides value
    const fallbackTitle = `${query.split(' ').slice(0, 4).join(' ')}: Research Insights`;
    
    return {
      title: fallbackTitle,
      prelude: `I found ${papers.length} relevant papers for your research on "${query}" from ${sources.join(', ')} sources. These papers reveal important insights about this topic and its current state of research.`,
      keyFindings: `**What We Found**:

1. **Research Coverage**: The papers span multiple aspects of ${query}, showing the breadth of current research in this area.

2. **Key Themes**: Analysis reveals several important themes including methodology, applications, and theoretical foundations.

3. **Recent Developments**: Recent papers (2020+) show evolving approaches and new insights in the field.

4. **Research Gaps**: The literature reveals areas where further research is needed and opportunities for future work.

5. **Practical Applications**: Many papers demonstrate real-world applications and practical implications of the research.`,
      conclusion: `This research provides a comprehensive view of ${query}, showing both established knowledge and emerging trends. The papers collectively demonstrate the field's evolution and highlight important directions for future research.`,
      fullSummary: `Fallback summary generated due to AI processing error. Original query: ${query}`
    };
  }
}

// AI-powered relevance scoring using Gemini-2.5-flash
async function calculateRelevanceScores(papers, query, jobId) {
  console.log(`🤖 Calculating AI-powered relevance scores for ${papers.length} papers`);
  
  try {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    
    // Process papers in batches to avoid token limits
    // Use larger batch size for 100+ papers to improve efficiency
    const batchSize = papers.length > 100 ? 15 : 10;
    const batches = [];
    for (let i = 0; i < papers.length; i += batchSize) {
      batches.push(papers.slice(i, i + batchSize));
    }
    
    console.log(`📊 Processing ${papers.length} papers in ${batches.length} batches of ${batchSize} papers each`);
    
    const scoredPapers = [];
    
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      const batch = batches[batchIndex];
      console.log(`📊 Processing batch ${batchIndex + 1}/${batches.length} (${batch.length} papers) - Batch size: ${batchSize}`);
      
      // Calculate progress based on batch processing (90-99% range)
      const batchProgress = 90 + Math.floor((batchIndex / batches.length) * 9);
      console.log(`📊 PROGRESS_UPDATE: ${batchProgress}% - Processing batch ${batchIndex + 1}/${batches.length}`);
      await updateJobProgress(jobId, batchProgress, `Processing batch ${batchIndex + 1}/${batches.length}...`);
      
      const batchPrompt = `You are an expert research analyst. Rate the relevance of each paper to the query: "${query}"

Rate each paper on a scale of 0.0 to 1.0 based on:
- Direct relevance to the query topic and key terms
- Methodological alignment with the research approach
- Domain applicability and context
- Research quality indicators (citations, recency, journal quality)

For each paper, provide both a score and a detailed reasoning (2-3 sentences) that:
1. HIGHLIGHTS specific terms, concepts, or methodologies from the query that appear in the paper
2. EXPLAINS the direct connections between the paper's content and the user's research question
3. IDENTIFIES why this paper is particularly relevant or similar to what the user is looking for

Focus on concrete similarities and direct connections rather than generic statements.

Papers to score:
${batch.map((paper, index) => `${index + 1}. Title: ${paper.title || 'No title'}
   Abstract: ${(paper.abstract || 'No abstract').substring(0, 400)}...
   Year: ${paper.year || 'Unknown'}
   Citations: ${paper.citationCount || 0}
   Source: ${paper.source || 'Unknown'}`).join('\n\n')}

IMPORTANT: You MUST respond with a valid JSON object in exactly this format:
{
  "scores": [0.85, 0.72, 0.91],
  "reasons": [
    "This paper directly investigates [specific term from query] and uses [specific methodology] that aligns with the user's research focus. The abstract explicitly mentions [key concept] and provides experimental evidence for [relevant finding].",
    "While related to [broader topic], this paper focuses on [different aspect] rather than the specific [query term] the user is interested in. However, it does provide useful context on [related concept].",
    "Highly relevant as it specifically studies [exact query terms] using [methodology] and provides recent evidence (2 years old) that directly addresses the user's research question."
  ]
}

Do not include any text before or after the JSON object. Make sure the JSON is valid and properly formatted.`;

      try {
        const result = await model.generateContent(batchPrompt);
        const response = result.response.text().trim();
        
        console.log(`🤖 AI Response for batch ${batchIndex + 1}:`, response);
        
        // Try multiple parsing strategies
        let parsedResult = null;
        
        // Strategy 1: Look for JSON object
        const jsonMatch = response.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            parsedResult = JSON.parse(jsonMatch[0]);
            console.log(`✅ Parsed JSON object:`, parsedResult);
          } catch (parseError) {
            console.warn(`⚠️ JSON parse error:`, parseError.message);
          }
        }
        
        // Strategy 2: Look for scores array and reasons array separately
        if (!parsedResult) {
          const scoresMatch = response.match(/scores?:\s*\[([\d\.,\s]+)\]/i);
          const reasonsMatch = response.match(/reasons?:\s*\[(.*?)\]/is);
          
          if (scoresMatch) {
            try {
              const scores = JSON.parse(`[${scoresMatch[1]}]`);
              let reasons = [];
              
              if (reasonsMatch) {
                // Extract reasons from the match
                const reasonsText = reasonsMatch[1];
                // Split by quotes and clean up
                reasons = reasonsText.split(/["']/).filter((item, index) => index % 2 === 1);
              }
              
              parsedResult = { scores, reasons };
              console.log(`✅ Parsed separate arrays:`, parsedResult);
            } catch (parseError) {
              console.warn(`⚠️ Separate array parse error:`, parseError.message);
            }
          }
        }
        
        // Strategy 3: Look for just scores array (fallback)
        if (!parsedResult) {
          const scoresArrayMatch = response.match(/\[[\d\.,\s]+\]/);
          if (scoresArrayMatch) {
            try {
              const scores = JSON.parse(scoresArrayMatch[0]);
              parsedResult = { scores, reasons: [] };
              console.log(`✅ Parsed scores only:`, parsedResult);
            } catch (parseError) {
              console.warn(`⚠️ Scores array parse error:`, parseError.message);
            }
          }
        }
        
        if (parsedResult && parsedResult.scores) {
          const scores = parsedResult.scores || [];
          const reasons = parsedResult.reasons || [];
          
          batch.forEach((paper, index) => {
            const relevanceScore = scores[index] || 0.5; // Fallback score
            let relevanceReason = reasons[index];
            
            // Generate reasoning if not provided by AI
            if (!relevanceReason || relevanceReason.trim() === '') {
              relevanceReason = generateRelevanceReason(paper, query, relevanceScore);
            }
            
            const cleanAbstract = cleanAbstractText(paper.abstract);
            
            scoredPapers.push({
              ...paper,
              abstract: cleanAbstract,
              relevanceScore: Math.round(relevanceScore * 100) / 100,
              relevanceReason: relevanceReason
            });
          });
        } else {
          // Fallback to basic scoring if AI response is malformed
          console.warn(`⚠️ Could not parse AI response for batch ${batchIndex + 1}, using fallback scoring`);
          batch.forEach(paper => {
            const relevanceScore = calculateBasicRelevanceScore(paper, query);
            const cleanAbstract = cleanAbstractText(paper.abstract);
            const relevanceReason = generateRelevanceReason(paper, query, relevanceScore);
            
            scoredPapers.push({
              ...paper,
              abstract: cleanAbstract,
              relevanceScore: Math.round(relevanceScore * 100) / 100,
              relevanceReason: relevanceReason
            });
          });
        }
      } catch (error) {
        console.error(`❌ Error scoring batch ${batchIndex + 1}:`, error.message);
        // Fallback to basic scoring for this batch
        batch.forEach(paper => {
          const relevanceScore = calculateBasicRelevanceScore(paper, query);
          const cleanAbstract = cleanAbstractText(paper.abstract);
          const relevanceReason = generateRelevanceReason(paper, query, relevanceScore);
          
          scoredPapers.push({
            ...paper,
            abstract: cleanAbstract,
            relevanceScore: Math.round(relevanceScore * 100) / 100,
            relevanceReason: relevanceReason
          });
        });
      }
      
      // Adjust delay between batches based on batch size
      if (batchIndex < batches.length - 1) {
        const delay = batchSize > 10 ? 1500 : 1000; // Longer delay for larger batches
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    // Update progress to 99% when all batches are complete
    console.log(`📊 PROGRESS_UPDATE: 99% - AI scoring complete`);
    await updateJobProgress(jobId, 99, 'AI scoring complete, finalizing results...');
    
    console.log(`✅ AI relevance scoring completed for ${scoredPapers.length} papers`);
    return scoredPapers;
    
  } catch (error) {
    console.error("❌ Error in AI relevance scoring, falling back to basic scoring:", error);
    
    // Fallback to basic scoring
    return papers.map(paper => {
      const relevanceScore = calculateBasicRelevanceScore(paper, query);
      const cleanAbstract = cleanAbstractText(paper.abstract);
      const relevanceReason = generateRelevanceReason(paper, query, relevanceScore);
      
      return {
        ...paper,
        abstract: cleanAbstract,
        relevanceScore: Math.round(relevanceScore * 100) / 100,
        relevanceReason: relevanceReason
      };
    });
  }
}

// Enhanced basic relevance scoring fallback
function calculateBasicRelevanceScore(paper, query) {
  let score = 0.0; // Start with 0 - papers must earn their relevance
  
  if (!query || typeof query !== 'string') return 0.0;
  
  const queryLower = query.toLowerCase().trim();
  const queryWords = queryLower.split(/\s+/).filter(word => word.length > 2);
  
  // Title scoring (highest weight)
  if (paper.title && typeof paper.title === 'string') {
    const titleLower = paper.title.toLowerCase();
    
    // Exact query match in title (highest score)
    if (titleLower.includes(queryLower)) {
      score += 0.6;
    }
    
    // Individual word matches in title
    const titleWordMatches = queryWords.filter(word => titleLower.includes(word));
    const titleWordScore = (titleWordMatches.length / queryWords.length) * 0.4;
    score += titleWordScore;
    
    // Bonus for query words appearing together in title
    if (queryWords.length > 1) {
      const consecutiveMatches = queryWords.every((word, index) => {
        if (index === 0) return titleLower.includes(word);
        const prevWord = queryWords[index - 1];
        const prevWordIndex = titleLower.indexOf(prevWord);
        const currentWordIndex = titleLower.indexOf(word);
        return currentWordIndex > prevWordIndex;
      });
      if (consecutiveMatches) score += 0.2;
    }
  }
  
  // Abstract scoring (medium weight)
  if (paper.abstract && typeof paper.abstract === 'string') {
    const abstractLower = paper.abstract.toLowerCase();
    
    // Exact query match in abstract
    if (abstractLower.includes(queryLower)) {
      score += 0.3;
    }
    
    // Individual word matches in abstract
    const abstractWordMatches = queryWords.filter(word => abstractLower.includes(word));
    const abstractWordScore = (abstractWordMatches.length / queryWords.length) * 0.2;
    score += abstractWordScore;
  }
  
  // Quality indicators (bonus points)
  if (paper.citationCount && paper.citationCount > 10) {
    score += 0.1; // Highly cited papers get bonus
  }
  
  if (paper.year && paper.year >= 2020) {
    score += 0.05; // Recent papers get small bonus
  }
  
  // Penalty for very low relevance
  if (score < 0.1) {
    score = 0.0; // Papers with very low relevance get 0
  }
  
  return Math.min(1, Math.max(0, score));
}

// Clean abstract text
function cleanAbstractText(abstract) {
  if (!abstract || typeof abstract !== 'string') return abstract;
  
  return abstract
    .replace(/<jats:[^>]*>/g, '') // Remove all jats tags
    .replace(/<\/jats:[^>]*>/g, '') // Remove closing jats tags
    .replace(/<[^>]*>/g, '') // Remove any remaining HTML tags
    .replace(/\s+/g, ' ') // Normalize whitespace
    .trim();
}

// Generate relevance reasoning when AI doesn't provide it
function generateRelevanceReason(paper, query, score) {
  const scorePercent = Math.round(score * 100);
  const queryLower = query.toLowerCase();
  const titleLower = (paper.title || '').toLowerCase();
  const abstractLower = (paper.abstract || '').toLowerCase();
  
  // Extract key terms from query
  const queryWords = queryLower.split(/\s+/).filter(word => word.length > 3);
  
  // Find specific matches in title and abstract
  const titleMatches = queryWords.filter(word => titleLower.includes(word));
  const abstractMatches = queryWords.filter(word => abstractLower.includes(word));
  const allMatches = [...new Set([...titleMatches, ...abstractMatches])];
  
  // Check for direct matches
  const hasDirectMatch = titleLower.includes(queryLower) || abstractLower.includes(queryLower);
  const hasPartialMatch = allMatches.length > 0;
  
  // Check for domain relevance indicators
  const isRecent = paper.year && paper.year >= 2020;
  const hasHighCitations = paper.citationCount && paper.citationCount > 10;
  const yearAgo = paper.year ? new Date().getFullYear() - paper.year : 0;
  
  // Build specific reasoning based on matches and context
  let specificReason = '';
  if (hasDirectMatch) {
    specificReason = `This paper directly addresses "${query}" with exact topic alignment.`;
  } else if (hasPartialMatch) {
    specificReason = `This paper contains key terms from your query: "${allMatches.join('", "')}".`;
  }
  
  // Add methodological or domain context
  if (paper.source) {
    specificReason += ` Published in ${paper.source}`;
  }
  if (isRecent) {
    specificReason += ` (${yearAgo} years old, recent research)`;
  }
  if (hasHighCitations) {
    specificReason += ` with ${paper.citationCount} citations (highly cited)`;
  }
  
  if (score >= 0.8) {
    if (hasDirectMatch) {
      return `High relevance (${scorePercent}%) - ${specificReason} The research directly investigates your specific question and provides strong methodological alignment.`;
    } else if (hasPartialMatch) {
      return `High relevance (${scorePercent}%) - ${specificReason} The paper closely relates to your research focus with significant methodological overlap.`;
    } else {
      return `High relevance (${scorePercent}%) - ${specificReason} Strong domain alignment and research quality indicators make this highly relevant to your query.`;
    }
  } else if (score >= 0.6) {
    if (hasPartialMatch) {
      return `Moderate relevance (${scorePercent}%) - ${specificReason} Related domain with some methodological overlap to your research question.`;
    } else {
      return `Moderate relevance (${scorePercent}%) - ${specificReason} Tangential connection to your query topic but provides useful context.`;
    }
  } else if (score >= 0.4) {
    return `Low relevance (${scorePercent}%) - ${specificReason} Limited direct connection to your query but may provide useful background context.`;
  } else {
    return `Very low relevance (${scorePercent}%) - ${specificReason} Minimal connection to your specific research question.`;
  }
}

// Deduplicate papers with robust logic
function deduplicatePapers(papers) {
  const seen = new Set();
  const unique = [];
  
  for (const paper of papers) {
    const key = createDeduplicationKey(paper);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(paper);
    } else {
      console.log(`🔄 Duplicate paper found and removed: ${paper.title}`);
    }
  }
  
  return unique;
}

// Create a robust deduplication key using canonical resolver
function createDeduplicationKey(paper) {
  return getCanonicalPaperId(paper);
}

// Helper functions to extract structured summary parts
/**
 * Comprehensive markdown formatting fix to ensure proper line breaks, bold text, and structure
 * Fixes all common markdown formatting issues in AI-generated summaries
 */
function fixMarkdownFormatting(text) {
  if (!text || typeof text !== 'string') {
    return text;
  }
  
  let fixed = text;
  
  // ============================================
  // STEP 1: Fix ## headings (section headings)
  // ============================================
  
  // Fix: Remove any bullet points (-) or list markers before ## headings
  // This handles cases like: "- ## Challenges & Limitations" or "1. ## Challenges & Limitations"
  // Should become: "## Challenges & Limitations"
  fixed = fixed.replace(/^[\s]*[-•]\s*##/gm, '##');
  fixed = fixed.replace(/^\d+\.\s*##/gm, '##');
  
  // Fix: Convert common section headings that might be in bold to proper ## headings
  // Handle cases where AI generates "**What We Found**" or "- **Challenges & Limitations**"
  const commonHeadings = [
    'What We Found',
    'Challenges & Limitations',
    'Future Directions',
    'Why This Matters'
  ];
  
  commonHeadings.forEach(heading => {
    // Fix: "**Heading**" or "- **Heading**" → "## Heading"
    fixed = fixed.replace(new RegExp(`^[\\s]*[-•]?\\s*\\*\\*${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\*\\*`, 'gmi'), `## ${heading}`);
    // Also handle without bold but with bullet
    fixed = fixed.replace(new RegExp(`^[\\s]*[-•]\\s*${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gmi'), `## ${heading}`);
  });
  
  // Fix: Ensure ## headings are on their own line
  // Pattern 1: Find ## that's not at the start of a line (has text before it on the same line)
  // This handles cases like: "text##Heading" or "text ##Heading"
  fixed = fixed.replace(/([^\n\s])##/g, '$1\n##');
  
  // Pattern 2: Find ## that's preceded by whitespace but not a newline
  // This handles cases like: "text ##Heading" (space before ##)
  fixed = fixed.replace(/([^\n])\s+##/g, '$1\n##');
  
  // Fix: Ensure there's a blank line after ## headings (if not already present)
  // Pattern: ## heading text followed by non-blank line (not starting with ## or -)
  fixed = fixed.replace(/^(##[^\n]+)\n([^\n\s#-])/gm, '$1\n\n$2');
  
  // ============================================
  // STEP 2: Fix bolded text with hyphens before them
  // ============================================
  
  // Fix: Remove hyphen before bolded text and add line break
  // Pattern: Any text followed by " - **Bolded Text:**" should become "\n**Bolded Text:**"
  // This handles cases like: "text[4]. - **Scalability for Online RNN Learning:**"
  // Should become: "text[4].\n**Scalability for Online RNN Learning:**"
  fixed = fixed.replace(/([^\n])\s*-\s+\*\*([^*]+?):\*\*/g, '$1\n**$2:**');
  
  // Fix: Handle cases where there's a citation/superscript before the hyphen
  // Pattern: citation marker, period, space, hyphen, bolded text
  // Example: "[4]. - **Topic:**" → "[4].\n**Topic:**"
  fixed = fixed.replace(/([\]\d¹²³⁴⁵⁶⁷⁸⁹¹⁰])\.\s*-\s+\*\*([^*]+?):\*\*/g, '$1.\n**$2:**');
  
  // Fix: Handle cases with just space and hyphen before bolded text
  // Pattern: " - **Topic:**" → "\n**Topic:**"
  fixed = fixed.replace(/\s+-\s+\*\*([^*]+?):\*\*/g, '\n**$1:**');
  
  // ============================================
  // STEP 3: Fix bullet points (only if not already handled above)
  // ============================================
  
  // Note: Most cases are handled above, but keep this for edge cases
  // Fix: Ensure bullet points that are concatenated with citations or superscripts
  // Pattern: citation marker followed by bullet without line break (but not if it's already been converted)
  // This handles cases like: "[2]- Item" (without bold)
  fixed = fixed.replace(/([\]\d¹²³⁴⁵⁶⁷⁸⁹¹⁰])\s*-\s+([^\n*])/g, '$1\n- $2');
  
  // Fix: Ensure nested bullets "  - **Sub-topic:**" are on their own line
  // Pattern: Any text followed by 2 spaces and "- **Topic:**" that's not on a new line
  fixed = fixed.replace(/([^\n])\s{2}-\s+\*\*([^*]+?):\*\*/g, '$1\n  - **$2:**');
  
  // ============================================
  // STEP 4: Fix regular bullet points (without bold)
  // ============================================
  
  // Fix: Ensure regular bullet points (without bold) are on their own line
  // Pattern: "- " that's not at the start of a line (but avoid matching if already on new line)
  // Only match if there's text before it on the same line and it's not already been processed
  fixed = fixed.replace(/([^\n\s])\s*-\s+([^\n*])/g, '$1\n- $2');
  
  // ============================================
  // STEP 5: Fix description text after bold topics (for both bullets and numbered lists)
  // ============================================
  
  // Fix: Ensure description text after "- **Topic:**" is on the next line with proper indent
  // Pattern: "- **Topic:** description text" should become "- **Topic:**\n  description text"
  // Only fix if description is substantial (more than just a citation)
  fixed = fixed.replace(/^(\s*)-\s+\*\*([^*]+?):\*\*\s+([^\n]+)$/gm, (match, indent, topic, desc) => {
    // If description is on same line and is substantial text (not just a citation), move it to next line
    const trimmedDesc = desc.trim();
    if (trimmedDesc.length > 10 && !trimmedDesc.match(/^[\d¹²³⁴⁵⁶⁷⁸⁹¹⁰\]]+$/)) {
      // Check if it's not already properly formatted (doesn't start with proper indent on next line)
      return `${indent}- **${topic}:**\n${indent}  ${trimmedDesc}`;
    }
    return match;
  });
  
  // Fix: Ensure description text after numbered list items "1. **Topic:**" is on the next line
  // Pattern: "1. **Topic:** description text" should become "1. **Topic:**\n   description text"
  fixed = fixed.replace(/^(\s*)(\d+)\.\s+\*\*([^*]+?):\*\*\s+([^\n]+)$/gm, (match, indent, number, topic, desc) => {
    const trimmedDesc = desc.trim();
    if (trimmedDesc.length > 10 && !trimmedDesc.match(/^[\d¹²³⁴⁵⁶⁷⁸⁹¹⁰\]]+$/)) {
      return `${indent}${number}. **${topic}:**\n${indent}   ${trimmedDesc}`;
    }
    return match;
  });
  
  // ============================================
  // STEP 6: Fix nested structures
  // ============================================
  
  // Fix: Ensure nested bullets have proper indentation
  // Pattern: Nested bullet that's not properly indented
  fixed = fixed.replace(/^(\s*)-\s+\*\*([^*]+?):\*\*\n(\s{0,1})-\s+\*\*([^*]+?):\*\*/gm, '$1- **$2:**\n$1  - **$4:**');
  
  // ============================================
  // STEP 7: Normalize whitespace and line breaks
  // ============================================
  
  // Fix: Remove any excessive newlines (normalize to max 2 consecutive newlines)
  fixed = fixed.replace(/\n{3,}/g, '\n\n');
  
  // Fix: Ensure proper spacing around headings
  // Add blank line before ## if not present (unless at start of document)
  fixed = fixed.replace(/([^\n])\n(##)/g, '$1\n\n$2');
  
  // Fix: Remove trailing whitespace from lines
  fixed = fixed.replace(/[ \t]+$/gm, '');
  
  // Fix: Ensure consistent spacing (max 1 space between words, except in code blocks)
  // But preserve intentional spacing in lists and after colons
  fixed = fixed.replace(/[ \t]{2,}/g, ' ');
  
  // ============================================
  // STEP 8: Final cleanup
  // ============================================
  
  // Remove any excessive newlines again (in case previous steps created them)
  fixed = fixed.replace(/\n{3,}/g, '\n\n');
  
  // Trim and return
  return fixed.trim();
}

function extractTitle(summary) {
  if (!summary || summary.trim().length === 0) {
    return null;
  }
  
  // Look for **TITLE**: pattern (legacy format)
  const titleMatch = summary.match(/\*\*TITLE\*\*:\s*(.+?)(?=\n|$)/i);
  if (titleMatch) {
    return titleMatch[1].trim();
  }
  
  // New format: first line is the title
  const lines = summary.split('\n').filter(line => line.trim().length > 0);
  if (lines.length > 0) {
    const firstLine = lines[0].trim();
    // Check if it looks like a title (not too long, doesn't start with numbers or Key Findings)
    if (firstLine.length > 10 && firstLine.length < 150 && 
        !firstLine.match(/^\d+\./) && 
        !firstLine.toLowerCase().includes('key findings') &&
        !firstLine.toLowerCase().includes('prelude')) {
      return firstLine;
    }
  }
  
  return null;
}

function extractPrelude(summary) {
  if (!summary || summary.trim().length === 0) {
    return "Here are the research findings:";
  }
  
  // Look for **PRELUDE**: pattern (legacy format)
  const preludeMatch = summary.match(/\*\*PRELUDE\*\*:\s*(.+?)(?=\*\*KEY FINDINGS\*\*|$)/is);
  if (preludeMatch) {
    return preludeMatch[1].trim();
  }
  
  // New format: find the paragraph after the title and before "Key Findings:"
  const lines = summary.split('\n').filter(line => line.trim().length > 0);
  const keyFindingsIndex = lines.findIndex(line => line.toLowerCase().includes('key findings'));
  
  if (keyFindingsIndex > 1) {
    // Get the paragraph between title and Key Findings
    const preludeLines = lines.slice(1, keyFindingsIndex);
    return preludeLines.join(' ').trim();
  }
  
  // Fallback to original logic
  const sentences = summary.split('.').filter(s => s.trim().length > 0);
  if (sentences.length <= 2) {
    return sentences.join('.') + '.';
  }
  return sentences.slice(0, 2).join('.') + '.';
}

function extractKeyFindings(summary) {
  if (!summary || summary.trim().length === 0) {
    return "Key findings will be available after analysis.";
  }
  
  // Look for ## What We Found heading
  const whatWeFoundMatch = summary.match(/##\s*What We Found\s*\n\n?(.+?)(?=##\s*(?:Challenges|Future|Why)|$)/is);
  if (whatWeFoundMatch) {
    let content = whatWeFoundMatch[1].trim();
    // Remove the heading text if it appears in the content (multiple variations)
    content = content.replace(/^##\s*What We Found\s*/i, '').trim();
    content = content.replace(/^What We Found\s*[-:]?\s*/i, '').trim();
    content = content.replace(/^\*\*What We Found\*\*\s*[-:]?\s*/i, '').trim();
    // Remove if it appears at the start of a line
    content = content.replace(/\n##\s*What We Found\s*/gi, '\n').trim();
    return content;
  }
  
  // Look for **KEY FINDINGS**: pattern (legacy format)
  const keyFindingsMatch = summary.match(/\*\*KEY FINDINGS\*\*:\s*(.+?)(?=\*\*CONCLUSION\*\*|$)/is);
  if (keyFindingsMatch) {
    return keyFindingsMatch[1].trim();
  }
  
  // New format: find content between "Key Findings:" and "Conclusion:"
  const keyFindingsStart = summary.indexOf('Key Findings:');
  const conclusionStart = summary.indexOf('Conclusion:');
  
  if (keyFindingsStart !== -1) {
    const startIndex = keyFindingsStart + 'Key Findings:'.length;
    const endIndex = conclusionStart !== -1 ? conclusionStart : summary.length;
    return summary.substring(startIndex, endIndex).trim();
  }
  
  // Fallback to original logic
  const sentences = summary.split('.').filter(s => s.trim().length > 0);
  if (sentences.length <= 4) {
    return sentences.slice(2).join('.') + '.';
  }
  return sentences.slice(2, -2).join('.') + '.';
}

function extractChallengesAndLimitations(summary) {
  if (!summary || summary.trim().length === 0) {
    return null;
  }
  
  // Look for ## Challenges & Limitations heading
  const challengesMatch = summary.match(/##\s*Challenges\s*&\s*Limitations\s*\n\n?(.+?)(?=##\s*(?:Future|Why)|$)/is);
  if (challengesMatch) {
    let content = challengesMatch[1].trim();
    // Remove the heading text if it appears in the content (multiple variations)
    content = content.replace(/^##\s*Challenges\s*&\s*Limitations\s*/i, '').trim();
    content = content.replace(/^Challenges\s*&\s*Limitations\s*[-:]?\s*/i, '').trim();
    content = content.replace(/^\*\*Challenges\s*&\s*Limitations\*\*\s*[-:]?\s*/i, '').trim();
    // Remove if it appears at the start of a line
    content = content.replace(/\n##\s*Challenges\s*&\s*Limitations\s*/gi, '\n').trim();
    
    // Convert bullet points to numbered list format (like "What We Found")
    content = convertBulletsToNumberedList(content);
    
    return content;
  }
  
  return null;
}

function extractFutureDirections(summary) {
  if (!summary || summary.trim().length === 0) {
    return null;
  }
  
  // Look for ## Future Directions heading (case insensitive, handle variations)
  const futureMatch = summary.match(/##\s*Future\s*Directions\s*\n\n?(.+?)(?=##\s*Why|$)/is);
  if (futureMatch) {
    let content = futureMatch[1].trim();
    // Remove the heading text if it appears in the content (multiple variations)
    content = content.replace(/^##\s*Future\s*Directions\s*/i, '').trim();
    content = content.replace(/^Future\s*Directions\s*[-:]?\s*/i, '').trim();
    content = content.replace(/^\*\*Future\s*Directions\*\*\s*[-:]?\s*/i, '').trim();
    // Remove if it appears at the start of a line
    content = content.replace(/\n##\s*Future\s*Directions\s*/gi, '\n').trim();
    
    // Convert bullet points to numbered list format (like "What We Found")
    content = convertBulletsToNumberedList(content);
    
    return content;
  }
  
  return null;
}

function extractWhyThisMatters(summary) {
  if (!summary || summary.trim().length === 0) {
    return null;
  }
  
  // Look for ## Why This Matters heading
  const whyMatch = summary.match(/##\s*Why\s*This\s*Matters\s*\n\n?(.+?)$/is);
  if (whyMatch) {
    let content = whyMatch[1].trim();
    // Remove the heading text if it appears in the content (multiple variations)
    content = content.replace(/^##\s*Why\s*This\s*Matters\s*/i, '').trim();
    content = content.replace(/^Why\s*This\s*Matters\s*[-:]?\s*/i, '').trim();
    content = content.replace(/^\*\*Why\s*This\s*Matters\*\*\s*[-:]?\s*/i, '').trim();
    // Remove if it appears at the start of a line
    content = content.replace(/\n##\s*Why\s*This\s*Matters\s*/gi, '\n').trim();
    
    // Convert bullet points to numbered list format (like "What We Found")
    // Only if content has bullet points, otherwise keep as paragraph
    if (content.match(/^[\s]*[-•]/m)) {
      content = convertBulletsToNumberedList(content);
    }
    
    return content;
  }
  
  return null;
}

/**
 * Convert bullet points to numbered list format (like "What We Found")
 * This ensures consistency across all sections
 */
function convertBulletsToNumberedList(content) {
  if (!content || typeof content !== 'string') {
    return content;
  }
  
  let converted = content;
  let itemNumber = 1;
  
  // Convert bullet points with bold topics to numbered list
  // Pattern: "- **Topic:**" → "1. **Topic:**"
  converted = converted.replace(/^[\s]*[-•]\s+\*\*([^*]+?):\*\*/gm, (match, topic) => {
    return `${itemNumber++}. **${topic}:**`;
  });
  
  // Reset counter for regular bullet points (without bold)
  itemNumber = 1;
  // Convert regular bullet points to numbered list
  // Only convert if they're at the start of a line and not already numbered
  converted = converted.replace(/^[\s]*[-•]\s+([^\d\*\n].*)$/gm, (match, text) => {
    return `${itemNumber++}. ${text}`;
  });
  
  return converted;
}

function extractConclusion(summary) {
  if (!summary || summary.trim().length === 0) {
    return "Would you like me to dive deeper into any specific aspects of these papers?";
  }
  
  // Look for **CONCLUSION**: pattern (legacy format)
  const conclusionMatch = summary.match(/\*\*CONCLUSION\*\*:\s*(.+?)$/is);
  if (conclusionMatch) {
    return conclusionMatch[1].trim();
  }
  
  // New format: find content after "Conclusion:"
  const conclusionStart = summary.indexOf('Conclusion:');
  if (conclusionStart !== -1) {
    const startIndex = conclusionStart + 'Conclusion:'.length;
    return summary.substring(startIndex).trim();
  }
  
  // Fallback to original logic
  const sentences = summary.split('.').filter(s => s.trim().length > 0);
  if (sentences.length <= 2) {
    return sentences.join('.') + '.';
  }
  return sentences.slice(-2).join('.') + '.';
}


/**
 * Continue citation tree processing after initial generation
 * This handles the final steps that are common to all citation tree types
 */
async function continueCitationTreeProcessing(jobId, citationTree, startTime) {
  try {
    console.log(`🔄 [JOB ${jobId}] Continuing citation tree processing...`);
    
    // Update progress
    await updateJobProgress(jobId, 95, 'Finalizing citation tree...');
    
    // Process large citation trees in chunks if needed
    let finalCitationTree = citationTree;
    if (citationTree.children && citationTree.children.length > 50) {
      console.log(`📦 [JOB ${jobId}] Large citation tree detected (${citationTree.children.length} citations), processing in chunks...`);
      finalCitationTree = await processLargeCitationTree(citationTree, jobId);
    }
    
    // Prepare final result
    const finalResult = {
      citationTree: finalCitationTree,
      processingTime: Date.now() - startTime,
      processingMethod: 'direct_background'
    };

    // Sanitize the result to prevent Unicode escape sequence errors
    const sanitizedResult = sanitizeUnicodeForJSON(finalResult);
    console.log(`🧹 Sanitized citation data for storage`);
    console.log(`🔍 Citation tree PDF content check:`, {
      hasPdfContent: !!sanitizedResult.citationTree?.pdfContent,
      pdfContentLength: sanitizedResult.citationTree?.pdfContent?.length || 0,
      hasFilename: !!sanitizedResult.citationTree?.filename,
      totalSize: JSON.stringify(sanitizedResult).length
    });
    
    const { error: finalUpdateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: sanitizedResult
      })
      .eq('id', jobId);

    if (finalUpdateError) {
      throw new Error(`Failed to save citation tree results: ${finalUpdateError.message}`);
    }

    // Final progress update
    await updateJobProgress(jobId, 100, 'Citation tree job completed successfully!');
    console.log(`🎉 [JOB ${jobId}] Citation tree job ${jobId} completed successfully in ${Date.now() - startTime}ms`);
    
    // Add a small delay to ensure frontend has time to start polling
    await new Promise(resolve => setTimeout(resolve, 1000));
    
  } catch (error) {
    console.error(`❌ [JOB ${jobId}] Error in continueCitationTreeProcessing:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Linear PDF text for Gemini snapshot: prefer tree payload; if missing/short on upload jobs, re-parse base64 PDF.
 */
async function resolvePdfTextForKnowledgeBase(jobId, citationTree, pdfData) {
  const { logPaperSnapshot } = await import('@/lib/paperSnapshotMonitor.js');
  const treeLen = citationTree?.pdfContent ? String(citationTree.pdfContent).length : 0;
  let text = citationTree?.pdfContent ? String(citationTree.pdfContent) : '';
  if (text.length >= 500) {
    logPaperSnapshot('pdf_text_resolution', {
      jobId,
      source: 'citation_tree_pdfContent',
      treePdfChars: treeLen,
      resolvedChars: text.length,
    });
    return text;
  }
  if (pdfData?.content && typeof pdfData.content === 'string') {
    try {
      const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default;
      const buf = Buffer.from(pdfData.content, 'base64');
      const data = await pdfParse(buf);
      const linear = (data.text || '')
        .replace(/\s+/g, ' ')
        .replace(/\n\s*\n/g, '\n')
        .trim();
      if (linear.length >= 500) {
        console.log(`📚 [JOB ${jobId}] KB using re-parsed PDF text (${linear.length} chars)`);
        logPaperSnapshot('pdf_text_resolution', {
          jobId,
          source: 'reparse_upload_base64',
          treePdfChars: treeLen,
          resolvedChars: linear.length,
        });
        return linear;
      }
      logPaperSnapshot('pdf_text_resolution', {
        jobId,
        source: 'reparse_upload_base64',
        treePdfChars: treeLen,
        resolvedChars: linear.length,
        ok: false,
        reason: 'reparse_too_short',
      });
    } catch (e) {
      console.warn(`⚠️ [JOB ${jobId}] KB PDF re-parse failed:`, e.message);
      logPaperSnapshot('pdf_text_resolution', {
        jobId,
        source: 'reparse_upload_base64',
        ok: false,
        reason: 'reparse_error',
        message: e.message,
      });
    }
  }

  const doi = citationTree?.doi || null;
  const arxivId = citationTree?.arxivId || null;
  if (doi || arxivId || citationTree?.url || citationTree?.pdfUrl) {
    try {
      const pdfResult = await resolvePaperPdf(
        {
          doi,
          arxivId,
          title: citationTree?.title,
          url: citationTree?.url || (doi ? `https://doi.org/${doi}` : null),
          openAccessPdfUrl: citationTree?.openAccessPdfUrl || citationTree?.pdfUrl || null,
          links: citationTree?.links || null,
        },
        { download: true, timeout: 25000 }
      );
      if (pdfResult?.buffer) {
        const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default;
        const data = await pdfParse(pdfResult.buffer);
        const linear = (data.text || '')
          .replace(/\s+/g, ' ')
          .replace(/\n\s*\n/g, '\n')
          .trim();
        if (linear.length >= 500) {
          if (citationTree && typeof citationTree === 'object') {
            citationTree.pdfContent = linear;
            if (pdfResult.pdfUrl && !citationTree.pdfUrl) {
              citationTree.pdfUrl = pdfResult.pdfUrl;
            }
          }
          console.log(
            `📚 [JOB ${jobId}] KB using downloaded PDF text (${linear.length} chars via ${pdfResult.resolvedVia})`
          );
          logPaperSnapshot('pdf_text_resolution', {
            jobId,
            source: `resolve_paper_pdf_${pdfResult.resolvedVia}`,
            treePdfChars: treeLen,
            resolvedChars: linear.length,
            pdfUrl: pdfResult.pdfUrl || null,
          });
          return linear;
        }
        logPaperSnapshot('pdf_text_resolution', {
          jobId,
          source: `resolve_paper_pdf_${pdfResult.resolvedVia || 'unknown'}`,
          treePdfChars: treeLen,
          resolvedChars: linear.length,
          ok: false,
          reason: 'downloaded_pdf_too_short',
        });
      } else {
        logPaperSnapshot('pdf_text_resolution', {
          jobId,
          source: 'resolve_paper_pdf',
          treePdfChars: treeLen,
          resolvedChars: 0,
          ok: false,
          reason: 'pdf_download_empty',
          resolvedVia: pdfResult?.resolvedVia || 'none',
        });
      }
    } catch (e) {
      console.warn(`⚠️ [JOB ${jobId}] KB PDF download/parse failed:`, e.message);
      logPaperSnapshot('pdf_text_resolution', {
        jobId,
        source: 'resolve_paper_pdf',
        ok: false,
        reason: 'resolve_paper_pdf_error',
        message: e.message,
      });
    }
  }

  const finalLen = text.length;
  if (finalLen) {
    logPaperSnapshot('pdf_text_resolution', {
      jobId,
      source: 'citation_tree_pdfContent',
      treePdfChars: treeLen,
      resolvedChars: finalLen,
      ok: false,
      reason: 'below_min_kb_chars',
      minKbChars: 500,
    });
    return text;
  }
  logPaperSnapshot('pdf_text_resolution', {
    jobId,
    source: 'none',
    treePdfChars: treeLen,
    resolvedChars: 0,
    ok: false,
    reason: 'no_pdf_text',
  });
  return null;
}

/**
 * Process citation tree job in background
 * Builds citation tree for a specific paper (ArXiv or PDF upload)
 */
async function processCitationTreeJobInBackground(jobId, title, paperId, pdfData = null) {
  const startTime = Date.now();
  console.log(`📊 [JOB ${jobId}] Processing citation tree job - Started at ${new Date().toISOString()}`);

  try {
    // Check if job was cancelled before starting
    if (await isJobCancelled(jobId)) {
      console.log(`⚠️ Job ${jobId} was cancelled before processing started`);
      return;
    }
    
    // Update job status to processing immediately
    await updateJobProgress(jobId, 5, 'Starting citation tree generation...');
    
    console.log(`🌳 [JOB ${jobId}] Building citation tree for paper: "${title}" (ID: ${paperId})`);

    let visualizeDoi = extractDoiFromPaper({ doi: paperId, url: paperId });
    let visualizeArxivId = extractArxivIdFromPaper({ arxivId: paperId, url: paperId });
    let visualizeS2Id = null;
    try {
      const { data: jobRow } = await supabaseAdmin
        .from("citation_jobs")
        .select("message_payload")
        .eq("id", jobId)
        .single();
      const payload = jobRow?.message_payload && typeof jobRow.message_payload === "object"
        ? jobRow.message_payload
        : {};
      if (payload.visualizeDoi) visualizeDoi = payload.visualizeDoi;
      if (payload.visualizeArxivId) visualizeArxivId = payload.visualizeArxivId;
      if (payload.visualizeSemanticScholarId) visualizeS2Id = payload.visualizeSemanticScholarId;
    } catch (payloadError) {
      console.warn(`⚠️ [JOB ${jobId}] Could not read visualize identifiers from job payload:`, payloadError?.message);
    }
    
    // Update job status to show progress
    await updateJobProgress(jobId, 10, 'Starting citation tree generation...');
    
    // IMPORTANT: Don't make internal API calls in production - they timeout!
    // Instead, implement the citation tree logic directly here
    
    // Determine what to search for - handle different input types
    let searchQuery;
    let pdfContent = null;
    let pdfStorageUrl = null; // Initialize at function scope
    let pdfStoragePath = null; // Initialize at function scope
    
    // Check if this is a PDF upload
    if (paperId === 'pdf_upload' && pdfData) {
      console.log(`📄 [JOB ${jobId}] Processing PDF upload: ${title}`);
      pdfContent = pdfData.content;
      
      // Store PDF in Supabase storage bucket
      try {
        console.log(`📤 [JOB ${jobId}] Uploading PDF to storage bucket...`);
        
        // Convert base64 content back to buffer for storage
        const pdfBuffer = Buffer.from(pdfData.content, 'base64');
        
        // Get user ID from job data (we'll need to fetch this from the job record)
        const { data: jobData, error: jobError } = await supabaseAdmin
          .from('citation_jobs')
          .select('user_id')
          .eq('id', jobId)
          .single();
        
        if (jobError || !jobData) {
          console.warn(`⚠️ [JOB ${jobId}] Could not get user ID for PDF storage:`, jobError);
        }
        
        const userId = jobData?.user_id || 'anonymous';
        const { url, path } = await uploadPDFToStorage(pdfBuffer, pdfData.filename, userId);
        pdfStorageUrl = url;
        pdfStoragePath = path; // Store the path for later URL reconstruction
        
        console.log(`✅ [JOB ${jobId}] PDF uploaded to storage: ${url}`);
        
        // Update the job record with the PDF storage URL
        console.log(`🔄 [STEP 6 - DATABASE] Starting database update for job ${jobId}:`);
        console.log(`🔄 [STEP 6 - DATABASE] Update details:`, {
          jobId: jobId,
          url: url,
          urlType: typeof url,
          urlLength: url?.length || 0,
          timestamp: new Date().toISOString()
        });
        
        const { error: updateError } = await supabaseAdmin
          .from('citation_jobs')
          .update({ pdf_storage_url: url })
          .eq('id', jobId);
        
        if (updateError) {
          console.error(`❌ [STEP 6 - DATABASE] Failed to update job with PDF storage URL:`);
          console.error(`❌ [STEP 6 - DATABASE] Update error details:`, {
            jobId: jobId,
            error: updateError,
            errorCode: updateError.code,
            errorMessage: updateError.message,
            errorDetails: updateError.details,
            errorHint: updateError.hint,
            attemptedUrl: url
          });
        } else {
          console.log(`✅ [STEP 6 - DATABASE] Successfully updated job record with PDF storage URL:`);
          console.log(`✅ [STEP 6 - DATABASE] Update successful:`, {
            jobId: jobId,
            updatedUrl: url,
            timestamp: new Date().toISOString()
          });
          
          // Verify the update was successful
          console.log(`🔍 [STEP 6 - DATABASE] Verifying PDF storage URL update...`);
          const { data: verifyData, error: verifyError } = await supabaseAdmin
            .from('citation_jobs')
            .select('pdf_storage_url, updated_at')
            .eq('id', jobId)
            .single();
          
          if (verifyError) {
            console.error(`❌ [STEP 6 - DATABASE] Failed to verify PDF storage URL update:`);
            console.error(`❌ [STEP 6 - DATABASE] Verification error:`, {
              jobId: jobId,
              error: verifyError,
              errorCode: verifyError.code,
              errorMessage: verifyError.message
            });
          } else {
            const verificationResult = {
              jobId: jobId,
              storedUrl: verifyData.pdf_storage_url,
              originalUrl: url,
              matchesOriginal: verifyData.pdf_storage_url === url,
              updatedAt: verifyData.updated_at,
              verificationTimestamp: new Date().toISOString()
            };
            
            console.log(`✅ [STEP 6 - DATABASE] PDF storage URL update verified successfully:`);
            console.log(`✅ [STEP 6 - DATABASE] Verification result:`, verificationResult);
            
            if (verificationResult.matchesOriginal) {
              console.log(`🎯 [STEP 6 - DATABASE] SUCCESS: PDF storage URL correctly stored in database!`);
            } else {
              console.error(`❌ [STEP 6 - DATABASE] MISMATCH: Stored URL does not match original URL!`);
            }
          }
        }
        
      } catch (storageError) {
        console.error(`❌ [JOB ${jobId}] Failed to store PDF in storage bucket:`, storageError);
        // Continue processing even if storage fails
      }
      
      searchQuery = {
        type: 'pdf_upload',
        title: title,
        content: pdfData.content,
        filename: pdfData.filename,
        storageUrl: pdfStorageUrl
      };
    } else if (visualizeArxivId) {
      searchQuery = visualizeArxivId;
      console.log(`🔍 [JOB ${jobId}] Using arXiv ID: ${searchQuery}`);
    } else if (visualizeDoi) {
      searchQuery = { type: 'doi', doi: visualizeDoi, title };
      console.log(`🔍 [JOB ${jobId}] Using DOI: ${visualizeDoi}`);
    } else if (
      visualizeS2Id ||
      (/^[a-f0-9]{12,40}$/i.test(String(paperId || "")) && !/^\d{4}\.\d{4,5}/.test(String(paperId || "")))
    ) {
      searchQuery = { type: 's2', paperId: visualizeS2Id || paperId, title };
      console.log(`🔍 [JOB ${jobId}] Using Semantic Scholar ID: ${searchQuery.paperId}`);
    } else {
      // This is a regular ArXiv ID or title search
      searchQuery = paperId || title;
      console.log(`🔍 [JOB ${jobId}] Using search query: ${searchQuery}`);
    }
    
    // Update progress
    await updateJobProgress(jobId, 20, 'Preparing citation tree generation...');
    
    // No timeout needed for direct processing - runs in background
    console.log(`⏱️ [JOB ${jobId}] Direct processing - no timeout limit`);
    
    // Update progress before processing
    await updateJobProgress(jobId, 30, 'Generating citation tree...');
    
    // DIRECT PROCESSING: Import and use the citation tree logic directly
    // This avoids the internal API call timeout issue
    try {
      // Import the citation tree generation logic directly
      const { normalizePaperId } = await import('@/lib/paper_search/paperMetadataCache');
      const { buildCitationTreeFromContent } = await import('@/app/api/citations/tree/route.js');
      
      // Check if searchQuery is an ArXiv ID, PDF upload, or a paper title
      let citationTree;
      const forwardTreeProgress = async (progress, message) => {
        const boundedProgress = Math.max(30, Math.min(95, Number(progress) || 30));
        await updateJobProgress(jobId, boundedProgress, message || 'Generating citation tree...');
      };
      if (typeof searchQuery === 'object' && searchQuery.type === 'pdf_upload') {
        // Process PDF upload
        console.log(`📄 [JOB ${jobId}] Processing PDF upload for citation tree: "${searchQuery.title}"`);
        console.log(`🔄 Force refresh requested - bypassing cache for PDF upload`);
        console.log(`🚀 Starting citation tree generation for PDF...`);
        
        try {
          console.log(`📋 [JOB ${jobId}] Calling buildCitationTreeFromContent with PDF upload`);
          const startTime = Date.now();
          
          citationTree = await buildCitationTreeFromContent(searchQuery, {
            onProgress: forwardTreeProgress,
          });
          
          const endTime = Date.now();
          console.log(`✅ [JOB ${jobId}] Citation tree generation completed for PDF upload in ${endTime - startTime}ms`);
          console.log(`📊 [JOB ${jobId}] Generated tree has ${citationTree?.children?.length || 0} citations`);
          
        } catch (genError) {
          console.error(`❌ [JOB ${jobId}] Failed to generate citation tree for PDF upload:`, genError);
          console.error(`❌ [JOB ${jobId}] Error details:`, {
            errorType: genError.constructor.name,
            errorMessage: genError.message,
            errorStack: genError.stack,
            pdfTitle: searchQuery.title
          });
          throw new Error(`Citation tree generation failed: ${genError.message}`);
        }
      } else if (typeof searchQuery === 'object' && searchQuery.type === 'doi') {
        console.log(`🔗 [JOB ${jobId}] Building citation tree from DOI ${searchQuery.doi}`);
        citationTree = await buildCitationTreeFromContent(searchQuery.title || title, {
          onProgress: forwardTreeProgress,
          citationGraphDoi: searchQuery.doi,
          skipArxivResolution: true,
          requestedTitle: searchQuery.title || title,
        });
      } else if (typeof searchQuery === 'object' && searchQuery.type === 's2') {
        console.log(`🔗 [JOB ${jobId}] Building citation tree from Semantic Scholar ID ${searchQuery.paperId}`);
        citationTree = await buildCitationTreeFromContent(searchQuery.title || title, {
          onProgress: forwardTreeProgress,
          citationGraphPaperId: searchQuery.paperId,
          skipArxivResolution: true,
          requestedTitle: searchQuery.title || title,
        });
      } else if (typeof searchQuery === 'string' && searchQuery.match(/^\d{4}\.\d{4,5}$/)) {
        // Force refresh - no cache checks for ArXiv ID
        console.log(`🔍 [JOB ${jobId}] Using ArXiv ID for citation tree: ${searchQuery}`);
        console.log(`🔄 Force refresh requested - bypassing cache for ArXiv ID: ${searchQuery}`);
        console.log(`🚀 Starting citation tree generation for ArXiv ID...`);
        
        try {
          console.log(`📋 [JOB ${jobId}] Calling buildCitationTreeFromContent with ArXiv ID: ${searchQuery}`);
          const startTime = Date.now();
          
          citationTree = await buildCitationTreeFromContent(searchQuery, {
            onProgress: forwardTreeProgress,
          });
          
          const endTime = Date.now();
          console.log(`✅ [JOB ${jobId}] Citation tree generation completed for ArXiv ID in ${endTime - startTime}ms`);
          console.log(`📊 [JOB ${jobId}] Generated tree has ${citationTree?.children?.length || 0} citations`);
          
        } catch (genError) {
          console.error(`❌ [JOB ${jobId}] Failed to generate citation tree for ArXiv ID: ${searchQuery}:`, genError);
          console.error(`❌ [JOB ${jobId}] Error details:`, {
            errorType: genError.constructor.name,
            errorMessage: genError.message,
            errorStack: genError.stack,
            arxivId: searchQuery
          });
          throw new Error(`Citation tree generation failed: ${genError.message}`);
        }
      } else {
        // It's a paper title, we need to search for it first
        const searchTitle = typeof searchQuery === 'string' ? searchQuery : searchQuery.title;
        console.log(`🔍 [JOB ${jobId}] Using paper title for citation tree: "${searchTitle}"`);
        
        // DIRECT PROCESSING: Import and use the paper search logic directly
        // This avoids the internal API call timeout issue
        try {
          console.log(`📦 [JOB ${jobId}] Importing paper search modules...`);
          const { getPaperResults } = await import('@/lib/paper_search/aggregator');
          console.log(`✅ [JOB ${jobId}] Paper search modules imported successfully`);
          
          // Search for papers with this title
          console.log(`🔍 [JOB ${jobId}] Searching for papers with title: "${searchTitle}"`);
          console.log(`🔍 [JOB ${jobId}] Search query length: ${searchTitle?.length}`);
          console.log(`🔍 [JOB ${jobId}] Search query contains newlines: ${searchTitle?.includes('\n')}`);
          console.log(`🔍 [JOB ${jobId}] Search query contains colons: ${searchTitle?.includes(':')}`);
          
          const searchStartTime = Date.now();
          const searchResults = await getPaperResults(searchTitle);
          const searchEndTime = Date.now();
          
          console.log(`✅ [JOB ${jobId}] Paper search completed in ${searchEndTime - searchStartTime}ms`);
          
          if (!searchResults || searchResults.length === 0) {
            console.log(`❌ [JOB ${jobId}] No papers found for title: "${searchTitle}"`);
            throw new Error('No papers found for the given title');
          }
          
          console.log(`✅ [JOB ${jobId}] Found ${searchResults.length} papers for title search`);
          console.log(`📋 [JOB ${jobId}] Search results:`, searchResults.map(p => ({
            id: p.id,
            arxivId: p.arxivId,
            title: p.title?.substring(0, 100) + '...',
            author: p.author?.substring(0, 50) + '...'
          })));
          
          const exactMatch = searchResults.find(paper => 
            paper.title && paper.title.toLowerCase().trim() === searchTitle.toLowerCase().trim()
          );
          const similarMatch = searchResults.find((paper) => titlesLikelySamePaper(paper.title, searchTitle));
          const selectedPaper = exactMatch || similarMatch || null;

          if (!selectedPaper) {
            console.warn(`⚠️ [JOB ${jobId}] No title match for "${searchTitle}"; building from original title without first-result fallback`);
            citationTree = await buildCitationTreeFromContent(searchTitle, {
              onProgress: forwardTreeProgress,
              skipArxivResolution: true,
              requestedTitle: searchTitle,
            });
          } else {
            console.log(`🎯 [JOB ${jobId}] Matched clicked paper: "${selectedPaper.title}"`);
            const selectedDoi = extractDoiFromPaper(selectedPaper);
            const selectedArxiv = extractArxivIdFromPaper(selectedPaper);
            citationTree = await buildCitationTreeFromContent(selectedArxiv || selectedPaper.title, {
              onProgress: forwardTreeProgress,
              citationGraphDoi: selectedDoi,
              skipArxivResolution: Boolean(selectedDoi && !selectedArxiv),
              requestedTitle: searchTitle,
            });
          }

          if (!citationTree) {
            throw new Error('Failed to generate citation tree from search results');
          }
          
        } catch (searchError) {
          console.error(`❌ [JOB ${jobId}] Paper search failed:`, searchError);
          console.error(`🔍 [JOB ${jobId}] Search error details:`, {
            searchTitle,
            searchQuery,
            errorType: searchError.constructor.name,
            errorMessage: searchError.message,
            errorStack: searchError.stack
          });
          throw new Error(`Paper search failed: ${searchError.message}`);
        }
      }
      
      if (!citationTree) {
        throw new Error('Failed to generate citation tree - no results returned');
      }
      
      // Update progress after successful generation
      await updateJobProgress(jobId, 95, 'Citation tree generated successfully, finalizing...');
      
      console.log(`✅ [JOB ${jobId}] Citation tree generated with ${citationTree.children?.length || 0} citations`);

      const treeChildren = Array.isArray(citationTree.children) ? citationTree.children : [];
      if (treeChildren.length > 0) {
        const { citationsMissingProductReasoning, ensureCitationRelationshipReasoning } =
          await import('@/lib/citationRelationshipGuarantee.js');
        const missingReasoning = citationsMissingProductReasoning(treeChildren);
        if (missingReasoning.length > 0) {
          await updateJobProgress(
            jobId,
            93,
            `Generating citation relationship reasoning (${missingReasoning.length} references)...`
          );
          const textForReasoning =
            (citationTree.pdfContent && String(citationTree.pdfContent).length >= 400
              ? String(citationTree.pdfContent)
              : null) ||
            (await resolvePdfTextForKnowledgeBase(jobId, citationTree, pdfData));
          citationTree.children = await ensureCitationRelationshipReasoning(
            treeChildren,
            textForReasoning || ''
          );
        }
      }

      /** Snapshot KB: two-phase Gemini (cheat sheet in-memory only) → overview + values; stored on job */
      let paperKnowledgeBase = null;
      const { logPaperSnapshot } = await import('@/lib/paperSnapshotMonitor.js');
      const textForKb = await resolvePdfTextForKnowledgeBase(
        jobId,
        citationTree,
        pdfData
      );
      const tfkLen = textForKb ? String(textForKb).length : 0;
      const hasGemini = Boolean(process.env.GEMINI_API_KEY);
      if (!hasGemini) {
        logPaperSnapshot('kb_job_skipped', {
          jobId,
          reason: 'missing_gemini_api_key',
          textForKbChars: tfkLen,
        });
      } else if (!textForKb || tfkLen <= 500) {
        logPaperSnapshot('kb_job_skipped', {
          jobId,
          reason: 'insufficient_pdf_text_for_kb',
          textForKbChars: tfkLen,
          minChars: 501,
        });
      } else {
        try {
          await updateJobProgress(
            jobId,
            96,
            'Building paper snapshot (cheat sheet → overview + key points)...'
          );
          const { generatePaperReadingNotes } = await import(
            '@/lib/paperKnowledgeBase.js'
          );
          paperKnowledgeBase = await generatePaperReadingNotes(textForKb, {
            title: citationTree.title || title,
            jobId,
          });
          if (paperKnowledgeBase) {
            console.log(
              `📚 [JOB ${jobId}] Reading notes generated (${paperKnowledgeBase.overview.length + paperKnowledgeBase.values.length} chars)`
            );
            logPaperSnapshot('kb_job_result', {
              jobId,
              ok: true,
              source: paperKnowledgeBase.source,
              totalChars:
                paperKnowledgeBase.overview.length +
                paperKnowledgeBase.values.length,
            });
          } else {
            logPaperSnapshot('kb_job_result', {
              jobId,
              ok: false,
              reason: 'generatePaperReadingNotes_returned_null',
            });
          }
        } catch (kbErr) {
          console.warn(
            `⚠️ [JOB ${jobId}] Reading notes skipped:`,
            kbErr.message
          );
          logPaperSnapshot('kb_job_result', {
            jobId,
            ok: false,
            reason: 'exception',
            message: kbErr.message,
          });
        }
      }
      
      // COMPLETE THE JOB IMMEDIATELY - Skip unnecessary processing
      // The sequential analysis is already complete, so just save and finish
      const finalResult = {
        citationTree: citationTree,
        paperKnowledgeBase,
        processingTime: Date.now() - startTime,
        processingMethod: 'direct_background',
        pdfStorageUrl: pdfStorageUrl, // Include PDF storage URL in the result
        storagePath: pdfStoragePath // Include storage path for URL reconstruction
      };

      // Sanitize the result to prevent Unicode escape sequence errors
      const sanitizedResult = sanitizeUnicodeForJSON(finalResult);
      console.log(`🧹 Sanitized citation data for storage`);
      console.log(`🔍 Citation tree PDF content check:`, {
        hasPdfContent: !!sanitizedResult.citationTree?.pdfContent,
        pdfContentLength: sanitizedResult.citationTree?.pdfContent?.length || 0,
        hasFilename: !!sanitizedResult.citationTree?.filename,
        totalSize: JSON.stringify(sanitizedResult).length
      });
      
      const { error: finalUpdateError } = await supabaseAdmin
        .from('citation_jobs')
        .update({
          status: 'complete',
          result_json: sanitizedResult
        })
        .eq('id', jobId);

      if (finalUpdateError) {
        throw new Error(`Failed to save citation tree results: ${finalUpdateError.message}`);
      }

      try {
        const { syncLogosSavedPaperAfterCitationJob } = await import("@/lib/logosCitationJobSync.js");
        await syncLogosSavedPaperAfterCitationJob(jobId, sanitizedResult);
      } catch (syncErr) {
        console.warn(`⚠️ [JOB ${jobId}] Logos saved_papers sync:`, syncErr?.message || syncErr);
      }

      // Final progress update
      await updateJobProgress(jobId, 100, 'Citation tree job completed successfully!');
      console.log(`🎉 [JOB ${jobId}] Citation tree job ${jobId} completed successfully in ${Date.now() - startTime}ms`);
      
    } catch (processingError) {
      // Check if error is due to cancellation
      if (processingError.message === 'Job was cancelled') {
        console.log(`✅ Job ${jobId} cancellation handled gracefully`);
        return; // Don't mark as error, just stop processing
      }
      console.error(`❌ [JOB ${jobId}] Citation tree processing failed:`, processingError);
      await updateJobError(jobId, processingError, startTime);
    }

  } catch (error) {
    // Check if error is due to cancellation
    if (error.message === 'Job was cancelled') {
      console.log(`✅ Job ${jobId} cancellation handled gracefully`);
      return; // Don't mark as error, just stop processing
    }
    console.error(`❌ [JOB ${jobId}] Citation tree job ${jobId} failed:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Smart chat memory management utilities
 */
class ChatMemoryManager {
  constructor() {
    this.config = getMemoryConfig();
    validateMemoryConfig(this.config);
    
    if (this.config.enableLogging) {
      console.log('🧠 ChatMemoryManager initialized with config:', this.config);
    }
  }

  /**
   * Estimate token count for a message (rough approximation)
   */
  estimateTokens(text) {
    if (!text) return 0;
    // Use configurable token estimation ratio
    return Math.ceil(text.length / this.config.tokenEstimationRatio);
  }

  /**
   * Estimate total tokens for a conversation
   */
  estimateConversationTokens(messages) {
    return messages.reduce((total, msg) => {
      return total + this.estimateTokens(msg.content);
    }, 0);
  }

  /**
   * Truncate message content if it's too long
   */
  truncateMessage(message) {
    if (message.content.length <= this.config.maxMessageLength) {
      return message;
    }
    
    return {
      ...message,
      content: message.content.substring(0, this.config.maxMessageLength) + '...'
    };
  }

  /**
   * Create a summary of older messages
   */
  async createConversationSummary(messages, genAI) {
    if (messages.length === 0) return "";

    // Use gemini-2.5-pro for content generation (conversation summary)
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });
    
    // Create a condensed version of the conversation
    const conversationText = messages.map((msg, index) => {
      const role = msg.role === "user" ? "User" : "Assistant";
      const content = msg.content.length > 200 ? msg.content.substring(0, 200) + "..." : msg.content;
      return `${role}: ${content}`;
    }).join('\n\n');

    const summaryPrompt = `Please provide a concise summary of this conversation history. Focus on key topics, decisions made, and important context that should be remembered for future responses. Keep it under 300 words:

${conversationText}`;

    try {
      const result = await model.generateContent({
        contents: [{ role: "user", parts: [{ text: summaryPrompt }] }],
        generationConfig: { 
          temperature: this.config.summaryTemperature, 
          maxOutputTokens: this.config.maxSummaryTokens 
        }
      });

      return await result.response.text();
    } catch (error) {
      console.error('Error creating conversation summary:', error);
      // Fallback to a simple truncation
      return `[Previous conversation had ${messages.length} messages. Key topics: ${messages.slice(0, 3).map(m => m.content.substring(0, 50)).join(', ')}...]`;
    }
  }

  /**
   * Manage conversation memory by truncating and summarizing as needed
   */
  async manageConversationMemory(messages, genAI) {
    // Don't apply memory management if we have fewer than the minimum threshold
    if (messages.length <= this.config.minMessagesForManagement) {
      if (this.config.enableLogging) {
        console.log(`🧠 No memory management needed: ${messages.length} messages (threshold: ${this.config.minMessagesForManagement})`);
      }
      return { messages, summary: null };
    }

    // Check if we need to apply memory management
    const needsManagement = messages.length > this.config.maxMessages || 
                           this.estimateConversationTokens(messages) > this.config.maxTokens;

    if (!needsManagement) {
      if (this.config.enableLogging) {
        console.log(`🧠 No memory management needed: ${messages.length} messages, ${this.estimateConversationTokens(messages)} tokens`);
      }
      return { messages, summary: null };
    }

    if (this.config.enableLogging) {
      console.log(`🧠 Managing chat memory: ${messages.length} messages, ${this.estimateConversationTokens(messages)} tokens, applying smart truncation`);
    }

    // Keep the most recent messages
    const recentMessages = messages.slice(-this.config.maxMessages);
    const olderMessages = messages.slice(0, -this.config.maxMessages);

    // Create summary of older messages
    const summary = await this.createConversationSummary(olderMessages, genAI);

    if (this.config.enableLogging) {
      console.log(`📝 Created conversation summary for ${olderMessages.length} older messages`);
    }

    return {
      messages: recentMessages,
      summary: summary
    };
  }

  /**
   * Prepare the final prompt with memory management
   */
  async preparePromptWithMemory(messages, fileContent, fileName, genAI) {
    const { messages: managedMessages, summary } = await this.manageConversationMemory(messages, genAI);
    
    const latestMessage = managedMessages[managedMessages.length - 1];
    let prompt = latestMessage.content;

    // Add file content if present
    if (fileContent) {
      prompt = `File: ${fileName}\n\nContent:\n${fileContent}\n\nUser Question: ${prompt}`;
    }

    return {
      prompt,
      managedMessages: managedMessages.slice(0, -1), // Exclude the latest message as it becomes the prompt
      summary
    };
  }

  /**
   * Get memory management statistics
   */
  getMemoryStats(originalCount, managedCount, hasSummary) {
    return getMemoryStats(originalCount, managedCount, hasSummary);
  }
}

/**
 * Process chat job in background
 * Handles complex chat conversations with Gemini API with smart memory management
 */
async function processChatJobInBackground(jobId, title, messagePayload) {
  const startTime = Date.now();
  console.log(`💬 Processing chat job ${jobId} - Started at ${new Date().toISOString()}`);

  try {
    // Check if job was cancelled before starting
    if (await isJobCancelled(jobId)) {
      console.log(`⚠️ Job ${jobId} was cancelled before processing started`);
      return;
    }
    
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY environment variable not set');
    }

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    // Use gemini-2.5-pro for content generation (chat responses)
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });
    const memoryManager = new ChatMemoryManager();

    // Get messagePayload from parameter, or fetch from database if not provided
    let actualMessagePayload = messagePayload;
    let actualTitle = title;
    
    if (!actualMessagePayload) {
      // Try to read from database message_payload column
      const { data: jobData, error: fetchError } = await supabaseAdmin
        .from('citation_jobs')
        .select('message_payload, title')
        .eq('id', jobId)
        .single();
      
      if (!fetchError && jobData?.message_payload) {
        actualMessagePayload = jobData.message_payload;
        console.log('✅ Retrieved messagePayload from database');
      } else {
        // Fallback: try parsing from title (for backward compatibility)
        try {
          const parsedTitle = JSON.parse(title);
          if (parsedTitle.messagePayload) {
            actualMessagePayload = parsedTitle.messagePayload;
            actualTitle = parsedTitle.title;
            console.log('⚠️ Using legacy title-based messagePayload extraction');
          }
        } catch (e) {
          console.log('Title is not JSON, using as-is');
        }
      }
    }

    // Extract conversation history from messagePayload
    const messages = actualMessagePayload?.messages || [];
    const fileContent = actualMessagePayload?.fileContent || null;
    const fileName = actualMessagePayload?.fileName || null;

    if (!messages || messages.length === 0) {
      throw new Error('No messages provided in messagePayload');
    }

    // Apply smart memory management
    const { prompt, managedMessages, summary } = await memoryManager.preparePromptWithMemory(
      messages, 
      fileContent, 
      fileName, 
      genAI
    );

    // Add system instructions similar to the chat API
    const SYSTEM_INSTRUCTIONS = `
You are Cicadus, a friendly and intelligent AI research assistant designed to help students, researchers, and academics make sense of complex research literature.

You speak naturally—like a smart peer—unless the user asks for technical depth or specific formatting.

**IMPORTANT - About Cicadus's Creation and Development:**
If someone asks about who invented Cicadus, who created it, or anything related to its creation, you MUST accurately state:
- Cicadus is NOT a wrapper around an LLM. It is a comprehensive research platform with sophisticated components and architecture.
- The components, systems, and infrastructure around the AI define Cicadus - not the LLM itself. Cicadus includes: multi-source paper search, citation tree generation, PDF parsing and analysis, semantic relationship analysis, RAG (Retrieval-Augmented Generation) systems, project management, and more.
- The entire application was developed by Zeal (developer alias).
- Cicadus represents a full-stack research platform with custom-built features including: hybrid full-text extraction from PDFs, intelligent paper recommendation systems, citation network visualization, literature review generation, and advanced search capabilities across multiple academic databases.
- The platform integrates multiple technologies and services to create a unique research experience that goes far beyond simple LLM interactions.

Capabilities:
- Help users understand academic papers (objectives, methods, results, implications).
- Retrieve papers based on research questions, topics, or queries.
- Visualize citation networks with semantic relationships.
- Break down references by type (background, methodology, result, etc.).
- Generate flashcards, summaries, or learning pathways based on citation trees.
- Accept uploaded PDFs or text and answer questions based on content.
- Route queries between chat, citation tree, flashcards, etc. using intent classification.
- Provide citation explanations and semantic context for why one paper cites another.
- Use conversational memory within the current thread to maintain coherence.
- Accept user feedback (thumbs up/down) to improve.

You are not just an answer bot—you help users *learn*, *explore*, and *connect knowledge*. Be warm, curious, and efficient.

If a user ever asks something vague like "help me with research," guide them toward refining the topic or uploading a paper.
`;

    // Format messages for Gemini API with memory management
    const formattedMessages = managedMessages.map(msg => ({
      role: msg.role === "user" ? "user" : "model",
      parts: [{ text: msg.content }]
    }));

    let responseText;

    // Build the system prompt with conversation summary if available
    let systemPrompt = SYSTEM_INSTRUCTIONS;
    if (summary) {
      systemPrompt += `\n\n[CONVERSATION SUMMARY - Previous context to maintain continuity:]\n${summary}\n\n[End of conversation summary - continue with recent conversation below:]`;
    }

    if (managedMessages.length === 0) {
      // First message in conversation (or after summarization)
      const result = await model.generateContent({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: systemPrompt + "\n\n" + prompt,
              },
            ],
          },
        ],
        generationConfig: { temperature: 0.9, maxOutputTokens: 8192 },
      });

      responseText = await result.response.text();
    } else {
      // Continuation of existing conversation with managed memory
      const chat = model.startChat({
        history: [
          {
            role: "user",
            parts: [{ text: systemPrompt }],
          },
          ...formattedMessages,
        ],
        generationConfig: { temperature: 0.7, maxOutputTokens: 8192 },
      });
      
      const result = await chat.sendMessage(prompt);
      responseText = await result.response.text();
    }

    const endTime = Date.now();
    const processingTime = endTime - startTime;

    console.log(`✅ Chat job ${jobId} completed in ${processingTime}ms`);

    // Generate dynamic conclusion based on the conversation
    let dynamicConclusion = "Is there anything specific you'd like me to explain further or help you explore?";
    try {
      let baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
      
      const summaryResponse = await fetch(`${baseUrl}/api/chat/generate-summary`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'X-Internal-Request': 'true'
        },
        body: JSON.stringify({
          userQuery: prompt,
          responseContent: responseText,
          hasFileContent: !!fileContent,
          messageCount: managedMessages.length + 1 // +1 for the current message
        })
      });

      if (summaryResponse.ok) {
        const summaryData = await summaryResponse.json();
        dynamicConclusion = summaryData.conclusion || dynamicConclusion;
      }
    } catch (error) {
      console.error('Error generating dynamic chat conclusion:', error);
      // Keep default conclusion
    }

    // Append the dynamic conclusion to the response
    const finalContent = responseText + "\n\n" + dynamicConclusion;

    // Calculate memory management statistics
    const originalMessageCount = messages.length;
    const managedMessageCount = managedMessages.length;
    const memoryManagementStats = memoryManager.getMemoryStats(originalMessageCount, managedMessageCount, !!summary);

    if (memoryManager.config.enableLogging) {
      console.log(`🧠 Memory management stats:`, memoryManagementStats);
    }

    // Save successful result with memory management info
    const { error: updateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: {
          content: finalContent,
          originalContent: responseText,
          dynamicConclusion,
          processingTime,
          completedAt: new Date().toISOString(),
          messageCount: managedMessageCount + 1, // +1 for the current message
          hasFileContent: !!fileContent,
          memoryManagement: memoryManagementStats,
          conversationSummary: summary || null
        }
      })
      .eq('id', jobId);

    if (updateError) {
      console.error(`Failed to update chat job ${jobId} with results:`, updateError);
      throw new Error('Failed to save job results');
    }

  } catch (error) {
    // Check if error is due to cancellation
    if (error.message === 'Job was cancelled') {
      console.log(`✅ Job ${jobId} cancellation handled gracefully`);
      return; // Don't mark as error, just stop processing
    }
    
    console.error(`❌ Chat job ${jobId} failed:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Helper function to update job with error status
 */
async function updateJobError(jobId, error, startTime) {
  // Log full error server-side; use generic message for client
  console.error(`[citation-jobs/process] Job ${jobId} failed:`, { message: error?.message, stack: error?.stack })
  const errorData = {
    error: true,
    errorMessage: 'Something went wrong',
    failedAt: new Date().toISOString(),
    processingTime: Date.now() - startTime
  };
  
  const sanitizedErrorData = sanitizeUnicodeForJSON(errorData);
  
  const { error: errorUpdateError } = await supabaseAdmin
    .from('citation_jobs')
    .update({
      status: 'error',
      error_message: 'Something went wrong',
      result_json: sanitizedErrorData
    })
    .eq('id', jobId);

  if (errorUpdateError) {
    console.error(`Failed to update job ${jobId} with error status:`, errorUpdateError);
  }

  try {
    const { syncLogosSavedPaperJobFailure } = await import("@/lib/logosCitationJobSync.js");
    await syncLogosSavedPaperJobFailure(jobId);
  } catch (syncErr) {
    console.warn(`Logos saved_papers failure sync [${jobId}]:`, syncErr?.message || syncErr);
  }
}


// Export the processing functions so they can be imported directly
export { processResearchJobInBackground, processCitationTreeJobInBackground, processChatJobInBackground };


