import { supabase } from "@/lib/supabase";
import { SemanticCitations } from "./semanticCitations";
import {
  normalizePaperId,
  getPaperMetadataFromCache,
  savePaperMetadataToCache,
  getCitationRelationshipsFromCache,
  saveCitationRelationshipsToCache,
  fetchPaperMetadataFromSemantic
} from "./paperMetadataCache";
import {
  analyzeCitationRelationship,
  analyzeCitationRelationshipBatch,
  formatRelationshipsForTree,
} from "./geminiRelationshipAnalyzer.js";
import { analyzeCitationRelationshipFallback } from "./fallbackRelationshipAnalyzer";
import axios from "axios";
import xml2js from "xml2js";
import { searchArxiv } from "./arxiv";
import { extractCitationsFromPdf } from './pdfCitationExtractor';
import { getPageContext } from '@/lib/pageIndexingService';

/**
 * Analyze relationships for a list of citations with optimized performance
 * @param {Array} citations - Array of citation objects
 * @param {Object} metadata - Parent paper metadata
 * @returns {Promise<Array>} - Citations with analyzed relationships
 */
export async function analyzeRelationshipsForCitations(citations, metadata) {
  const startTime = Date.now();
  const maxAnalysisTime = 120000; // Reduced to 120 seconds for better timeout handling
  
  console.log(`\n🔬 STARTING RELATIONSHIP ANALYSIS:`);
  console.log(`   📄 Parent Paper: "${metadata.title}"`);
  console.log(`   📊 Total Citations: ${citations.length}`);
  
  // Step 1: Pre-filter and enrich citations
  // Try to get richer context from page-indexed data when available
  const enrichedCitations = await Promise.all(citations.map(async (citation) => {
    let context = citation.context?.trim() || '';

    // If the parent paper has a savedPaperId and the context is short/empty,
    // try to get a fuller page-level context from the page indexing system
    if (metadata.savedPaperId && (!context || context.length < 100)) {
      try {
        const citMarker = citation.footnoteNumber
          ? `[${citation.footnoteNumber}]`
          : citation.authors?.[0] ? `(${citation.authors[0].split(' ').pop()}, ${citation.year || ''})` : null;

        if (citMarker) {
          const pageCtx = await getPageContext(metadata.savedPaperId, citMarker);
          if (pageCtx?.context_text && pageCtx.context_text.length > context.length) {
            context = pageCtx.context_text;
            console.log(`📄 [PAGE CONTEXT] Enriched context for "${citation.title?.substring(0, 40)}..." (${context.length} chars, ${pageCtx.section_type})`);
          }
        }
      } catch (err) {
        // Silently fall back to existing context
      }
    }

    return {
      ...citation,
      context,
      title: citation.title?.trim() || 'Unknown Title',
      abstract: citation.abstract?.trim() || ''
    };
  }));

  // Step 2: Check cache for existing relationships
  const cachedRelationships = await Promise.all(
    enrichedCitations.map(async citation => {
      if (citation.id) {
        const cached = await getCitationRelationshipsFromCache(citation.id);
        if (cached?.relationship && cached.relationship.type !== 'unknown') {
          console.log(`✅ Using cached relationship for: ${citation.title.substring(0, 50)}...`);
          return cached.relationship;
        }
      }
      return null;
    })
  );

  // Step 3: Process citations that need analysis
  const citationsToAnalyze = enrichedCitations.filter((_, i) => !cachedRelationships[i]);
  console.log(`   📑 Citations to analyze: ${citationsToAnalyze.length}`);
  console.log(`   💾 Using cached relationships: ${cachedRelationships.filter(Boolean).length}`);

  // Step 4: Process citations with timeout handling
  const results = [];
  let timeoutOccurred = false;

  try {
    const analysisPromise = analyzeCitationRelationshipBatch(citationsToAnalyze, metadata);
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('Analysis timeout')), maxAnalysisTime)
    );

    const analysisResults = await Promise.race([analysisPromise, timeoutPromise]);
    results.push(...analysisResults);
  } catch (error) {
    console.warn("⚠️ Primary analysis failed:", error.message);
    timeoutOccurred = error.message.includes('timeout');

    // Use fallback for remaining citations
    console.log("🔄 Using fallback analysis for remaining citations");
    const fallbackResults = await Promise.all(
      citationsToAnalyze.map(citation =>
        analyzeCitationRelationshipFallback(
          citation.context || '',
          citation.title,
          citation.abstract
        ).then(result => result.relationship)
      )
    );
    results.push(...fallbackResults);
  }

  // Step 5: Combine all relationships
  const finalRelationships = enrichedCitations.map((_, index) => {
    if (cachedRelationships[index]) {
      return cachedRelationships[index];
    }
    return results[enrichedCitations.indexOf(_)] || {
      type: 'unknown',
      description: timeoutOccurred ? 'Analysis timed out' : 'Analysis failed',
      confidence: 'low',
      method: timeoutOccurred ? 'timeout' : 'error'
    };
  });

  // Step 6: Cache successful analyses
  await Promise.all(
    enrichedCitations.map(async (citation, index) => {
      const relationship = finalRelationships[index];
      if (citation.id && relationship.type !== 'unknown') {
        await saveCitationRelationshipsToCache(citation.id, { relationship });
      }
    })
  );

  // Final stats
  const analysisTime = Date.now() - startTime;
  const relationshipStats = {};
  let successfulRelationships = 0;

  finalRelationships.forEach(rel => {
    const type = rel?.type || 'unknown';
    relationshipStats[type] = (relationshipStats[type] || 0) + 1;
    if (type !== 'unknown') {
      successfulRelationships++;
    }
  });

  const successRate = ((successfulRelationships / finalRelationships.length) * 100).toFixed(1);

  console.log(`\n📊 RELATIONSHIP ANALYSIS COMPLETE:`);
  console.log(`   ⏱️  Time: ${(analysisTime / 1000).toFixed(1)}s`);
  console.log(`   📈 Success Rate: ${successRate}% (${successfulRelationships}/${finalRelationships.length})`);
  console.log(`   🏷️  Types: ${Object.entries(relationshipStats)
    .sort(([a], [b]) => a === 'unknown' ? 1 : b === 'unknown' ? -1 : 0)
    .map(([type, count]) => `${type}(${count})`)
    .join(', ')}`);

  return enrichedCitations.map((citation, index) => ({
    ...citation,
    relationship: finalRelationships[index]
  }));
}

/**
 * Fetch citations with caching
 * @param {string} paperId - Paper ID
 * @returns {Promise<Array>} - Citation relationships
 */
async function fetchCitationsWithCache(paperId) {
  const normalizedId = normalizePaperId(paperId);
  
  // Check relationships cache
  const cachedCitations = await getCitationRelationshipsFromCache(normalizedId);
  if (cachedCitations) {
    console.log("✅ Using cached relationships for:", normalizedId);
    return cachedCitations;
  }
  
  // Fetch from Semantic Scholar
  console.log("🔍 Fetching citations from Semantic Scholar:", normalizedId);
  const refs = await SemanticCitations(normalizedId);
  
  // Save to relationships cache
  await saveCitationRelationshipsToCache(normalizedId, refs);
  
  return refs;
}

/**
 * Format paper metadata consistently
 * @param {Object} metadata - Raw paper metadata
 * @param {string} id - Paper ID
 * @returns {Object} - Formatted paper data
 */
function formatPaperMetadata(metadata, id) {
  return {
    id: id,
    title: metadata.title || "Unknown Title",
    author: Array.isArray(metadata.authors) ? metadata.authors.join(', ') : metadata.authors || "Unknown Author",
    authors: Array.isArray(metadata.authors) ? metadata.authors : [metadata.authors || "Unknown Author"],
    abstract: metadata.abstract || "No abstract available",
    year: metadata.year || new Date().getFullYear(),
    url: metadata.url || `https://arxiv.org/abs/${id}`,
    link: metadata.url || `https://arxiv.org/abs/${id}`,
    pdf_url: metadata.pdf_url || `https://arxiv.org/pdf/${id}.pdf`,
    citations: metadata.citations || null,
    isArxiv: true,
    doi: metadata.doi || null
  };
}

export async function buildCitationTree(paperId, depth = 1, citations = null) {
  // If paperId is a title or URL, search for it first
  let cleanId = paperId;
  let isTitle = !paperId.match(/^\d{4}\.\d{4,5}$/) && !paperId.startsWith('10.');
  
  if (isTitle) {
    console.log("🔍 Searching for paper by title/query:", paperId);
    try {
      // Extract arXiv ID if present in URL
      const urlMatch = paperId.match(/arxiv\.org(?:\/abs|\/pdf)?\/(\d{4}\.\d{4,5})/i);
      if (urlMatch) {
        cleanId = urlMatch[1];
        console.log("✅ Extracted arXiv ID from URL:", cleanId);
      } else {
        // Search for paper
        const searchResults = await searchArxiv(paperId, 5);
        if (!searchResults || searchResults.length === 0) {
          throw new Error("No matching papers found");
        }
        
        // Log search results for debugging
        console.log("📚 Retrieved papers:", searchResults.map((p, i) => 
          `${i + 1}. ${p.title} (${p.id})`
        ));
        
        // Find exact or best match
        const exactMatch = searchResults.find(p => 
          p.title.toLowerCase().trim() === paperId.toLowerCase().trim()
        );
        
        if (exactMatch) {
          console.log("✅ Found exact match:", exactMatch.title);
          cleanId = exactMatch.id;
          // Use the search result as metadata
          await savePaperMetadataToCache(cleanId, exactMatch);
        } else {
          // Use first result if no exact match
          console.log("⚠️ No exact match found, using closest match:", searchResults[0].title);
          cleanId = searchResults[0].id;
          // Use the search result as metadata
          await savePaperMetadataToCache(cleanId, searchResults[0]);
        }
      }
    } catch (error) {
      console.error("❌ Error searching for paper:", error.message);
      throw new Error(`Could not find paper: ${paperId}. Error: ${error.message}`);
    }
  } else {
    cleanId = paperId.replace('arXiv:', '').trim();
  }

  console.log("\n🚀 STARTING CITATION TREE GENERATION:");
  console.log(`   📄 Paper ID: ${cleanId}`);
  console.log(`   📊 Analysis Depth: ${depth} level(s)`);
  console.log(`   ⏱️  Started at: ${new Date().toLocaleTimeString()}`);
  console.log("   ═══════════════════════════════════════════");

  // Force refresh - no cache checks
  console.log("🔄 Force refresh requested - bypassing cache");
  console.log("📝 Generating new citation tree...");

  let metadata = await getPaperMetadataFromCache(cleanId);
  
  // Step 1: Get or fetch metadata
  try {
    if (!metadata) {
      console.log("📡 Fetching arXiv metadata...");
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Metadata fetch timeout')), 15000)
      );
      const arxivPromise = axios.get(`http://export.arxiv.org/api/query?id_list=${cleanId}`);
      
      const arxivResponse = await Promise.race([arxivPromise, timeoutPromise]);
      const parser = new xml2js.Parser({ explicitArray: false });
      const result = await parser.parseStringPromise(arxivResponse.data);
      
      if (!result.feed.entry) {
        throw new Error("No arXiv entry found");
      }

      const entry = result.feed.entry;
      const authors = Array.isArray(entry.author) ? entry.author.map(a => a.name) : [entry.author.name];
      metadata = {
        id: cleanId,
        title: entry.title.trim(),
        author: authors.join(', '),
        authors: authors,
        abstract: entry.summary.trim(),
        year: new Date(entry.published).getFullYear(),
        url: `https://arxiv.org/abs/${cleanId}`,
        link: `https://arxiv.org/abs/${cleanId}`,
        pdf_url: `https://arxiv.org/pdf/${cleanId}.pdf`,
        citations: null,
        isArxiv: true,
        doi: null
      };
      
      await savePaperMetadataToCache(cleanId, metadata);
    } else {
      // Ensure consistent format for existing metadata
      metadata = formatPaperMetadata(metadata, cleanId);
    }
  } catch (error) {
    console.error("❌ Error fetching arXiv metadata:", error.message);
    metadata = formatPaperMetadata({
      title: "Error Loading Paper",
      authors: [],
      abstract: "Failed to load paper metadata. Please try again later."
    }, cleanId);
  }

  // Step 2: Extract citations if not provided
  let processedCitations = [];
  if (!citations) {
    try {
      console.log("📄 Extracting citations from PDF...");
      citations = await extractCitationsFromPdf(cleanId);
      
      if (citations.length === 0) {
        console.log("⚠️ No citations found in PDF, trying Semantic Scholar...");
        citations = await fetchCitationsWithCache(cleanId);
      }
      
      console.log(`📚 Found ${citations.length} citations to process`);
    } catch (error) {
      console.error("❌ Error extracting citations:", error.message);
      citations = [];
    }
  }

  // Step 3: Process citations in batches with relationship analysis
  if (citations.length > 0) {
    const BATCH_SIZE = 5;
    const batches = [];
    
    for (let i = 0; i < citations.length; i += BATCH_SIZE) {
      batches.push(citations.slice(i, i + BATCH_SIZE));
    }
    
    console.log(`\n🔄 Processing ${batches.length} batches of citations`);
    
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      console.log(`\n📦 Processing batch ${i + 1}/${batches.length}`);
      
      try {
        const relationships = await analyzeCitationRelationshipBatch(batch, metadata);
        
        const processedBatch = batch.map((citation, index) => {
          const formattedCitation = formatPaperMetadata(citation, citation.id || `citation-${Math.random().toString(36).substr(2, 9)}`);
          return {
            ...formattedCitation,
            relationship: relationships[index] || {
              type: 'unknown',
              description: 'Analysis unavailable',
              confidence: 'low'
            }
          };
        });
        
        processedCitations.push(...processedBatch);
        console.log(`✅ Processed batch ${i + 1} with ${processedBatch.length} citations`);
        
        if (i < batches.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      } catch (error) {
        console.error(`❌ Error processing batch ${i + 1}:`, error.message);
        const fallbackBatch = batch.map(citation => {
          const formattedCitation = formatPaperMetadata(citation, citation.id || `citation-${Math.random().toString(36).substr(2, 9)}`);
          return {
            ...formattedCitation,
            relationship: {
              type: 'unknown',
              description: `Analysis failed: ${error.message}`,
              confidence: 'low'
            }
          };
        });
        processedCitations.push(...fallbackBatch);
      }
    }
  }

  // Step 4: Build the final tree structure
  console.log("\n🌳 Building final citation tree...");
  const tree = {
    ...metadata,
    children: processedCitations
  };

  // No cache saving - force refresh always
  console.log(`\n✨ Tree generation complete with ${tree.children.length} citations`);
  console.log(`   ⏱️  Finished at: ${new Date().toLocaleTimeString()}`);
  
  return tree;
}