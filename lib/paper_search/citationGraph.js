import { supabase } from "@/lib/supabase";
import { SemanticCitations } from "./semanticCitations";
import {
  normalizePaperId,
  getPaperMetadataFromCache,
  savePaperMetadataToCache,
  getCitationTreeFromCache,
  saveCitationTreeToCache,
  getCitationRelationshipsFromCache,
  saveCitationRelationshipsToCache,
  fetchPaperMetadataFromSemantic
} from "./paperMetadataCache";
import {
  analyzeCitationRelationship,
  analyzeCitationRelationshipBatch,
  formatRelationshipsForTree,
} from "./geminiRelationshipAnalyzer";
import { analyzeCitationRelationshipFallback } from "./fallbackRelationshipAnalyzer";
import axios from "axios";
import xml2js from "xml2js";
import { searchArxiv } from "./arxiv";
import { extractCitationsFromPdf } from './pdfCitationExtractor';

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
  const enrichedCitations = citations.map(citation => ({
    ...citation,
    context: citation.context?.trim() || '',
    title: citation.title?.trim() || 'Unknown Title',
    abstract: citation.abstract?.trim() || ''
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

export async function buildCitationTree(paperId, depth = 1, citations = null) {
  // If paperId is a title, search for it first
  let cleanId = paperId;
  let isTitle = !paperId.match(/^\d{4}\.\d{4,5}$/) && !paperId.startsWith('10.');
  
  if (isTitle) {
    console.log("🔍 Searching for paper by title:", paperId);
    try {
      const searchResults = await searchArxiv(paperId, 5);
      if (!searchResults || searchResults.length === 0) {
        throw new Error("No matching papers found");
      }
      
      // Log search results for debugging
      console.log("📚 Retrieved papers:", searchResults.map((p, i) => `${i + 1}. ${p.title}`));
      
      // Find exact or best match
      const exactMatch = searchResults.find(p => 
        p.title.toLowerCase().trim() === paperId.toLowerCase().trim()
      );
      
      if (exactMatch) {
        console.log("✅ Found exact match:", exactMatch.title);
        cleanId = exactMatch.id.replace('arXiv:', '').trim();
      } else {
        // Use first result if no exact match
        console.log("⚠️ No exact match found, using closest match:", searchResults[0].title);
        cleanId = searchResults[0].id.replace('arXiv:', '').trim();
      }
    } catch (error) {
      console.error("❌ Error searching for paper:", error.message);
      throw new Error(`Could not find paper with title: ${paperId}`);
    }
  } else {
    cleanId = paperId.replace('arXiv:', '').trim();
  }

  console.log("\n🚀 STARTING CITATION TREE GENERATION FOR USER:");
  console.log(`   📄 Paper ID: ${cleanId}`);
  console.log(`   📊 Analysis Depth: ${depth} level(s)`);
  console.log(`   ⏱️  Started at: ${new Date().toLocaleTimeString()}`);
  console.log("   ═══════════════════════════════════════════");

  // Check for existing cached tree in database
  console.log("🔍 Checking for existing citation tree in database...");
  const cachedTree = await getCitationTreeFromCache(cleanId);
  if (cachedTree) {
    console.log("✅ Found cached citation tree! Returning immediately.");
    console.log(`   📊 Tree contains ${cachedTree.children?.length || 0} citations`);
    console.log(`   ⏱️  Retrieved at: ${new Date().toLocaleTimeString()}`);
    console.log("🔍 DEBUG: Cached tree structure:", JSON.stringify({
      id: cachedTree.id,
      title: cachedTree.title,
      authors: cachedTree.authors,
      year: cachedTree.year,
      abstract: cachedTree.abstract ? cachedTree.abstract.substring(0, 100) + "..." : "No abstract",
      url: cachedTree.url,
      childrenCount: cachedTree.children?.length || 0
    }, null, 2));
    return cachedTree;
  }

  console.log("📝 No cached tree found, generating new citation tree...");

  let metadata = await getPaperMetadataFromCache(cleanId);
  console.log("🔍 DEBUG: Retrieved metadata from cache:", JSON.stringify(metadata, null, 2));
  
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
      metadata = {
        id: cleanId,
        title: entry.title.trim(),
        authors: Array.isArray(entry.author) ? entry.author.map(a => a.name) : [entry.author.name],
        abstract: entry.summary.trim(),
        year: new Date(entry.published).getFullYear(),
        url: `https://arxiv.org/abs/${cleanId}`,
        pdf_url: `https://arxiv.org/pdf/${cleanId}.pdf`
      };
      
      console.log("🔍 DEBUG: Fresh metadata from arXiv:", JSON.stringify(metadata, null, 2));
      await savePaperMetadataToCache(cleanId, metadata);
    }
  } catch (error) {
    console.error("❌ Error fetching arXiv metadata:", error.message);
    metadata = {
      id: cleanId,
      title: "Error Loading Paper",
      authors: [],
      abstract: "Failed to load paper metadata. Please try again later.",
      url: `https://arxiv.org/abs/${cleanId}`,
      pdf_url: `https://arxiv.org/pdf/${cleanId}.pdf`
    };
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
    
    // Process all citations without checking for cached relationships
    for (let i = 0; i < citations.length; i += BATCH_SIZE) {
      batches.push(citations.slice(i, i + BATCH_SIZE));
    }
    
    console.log(`\n🔄 Processing ${batches.length} batches of citations`);
    
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      console.log(`\n📦 Processing batch ${i + 1}/${batches.length}`);
      
      try {
        const relationships = await analyzeCitationRelationshipBatch(batch, metadata);
        
        console.log("🔍 DEBUG: Metadata passed to relationship analysis:", JSON.stringify({
          id: metadata.id,
          title: metadata.title,
          authors: metadata.authors,
          year: metadata.year,
          abstract: metadata.abstract ? metadata.abstract.substring(0, 100) + "..." : "No abstract"
        }, null, 2));
        
        // Merge relationships with citation data
        const processedBatch = batch.map((citation, index) => ({
          ...citation,
          relationship: relationships[index] || {
            type: 'unknown',
            description: 'Analysis unavailable',
            confidence: 'low'
          }
        }));
        
        processedCitations.push(...processedBatch);
        console.log(`✅ Processed batch ${i + 1} with ${processedBatch.length} citations`);
        
        // Add delay between batches
        if (i < batches.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      } catch (error) {
        console.error(`❌ Error processing batch ${i + 1}:`, error.message);
        // Add citations without relationships as fallback
        const fallbackBatch = batch.map(citation => ({
          ...citation,
          relationship: {
            type: 'unknown',
            description: `Analysis failed: ${error.message}`,
            confidence: 'low'
          }
        }));
        processedCitations.push(...fallbackBatch);
      }
    }
  }

  // Step 4: Build the final tree structure
  console.log("\n🌳 Building final citation tree...");
  const tree = {
    id: cleanId,
    title: metadata.title,
    authors: metadata.authors,
    year: metadata.year,
    abstract: metadata.abstract,
    url: metadata.url,
    pdf_url: metadata.pdf_url,
    children: processedCitations.map(citation => ({
      id: citation.id || citation.doi || `citation-${Math.random().toString(36).substr(2, 9)}`,
      title: citation.title,
      authors: citation.authors,
      year: citation.year,
      url: citation.url,
      relationship: citation.relationship
    }))
  };

  console.log("🔍 DEBUG: Final tree structure:", JSON.stringify({
    id: tree.id,
    title: tree.title,
    authors: tree.authors,
    year: tree.year,
    abstract: tree.abstract ? tree.abstract.substring(0, 100) + "..." : "No abstract",
    url: tree.url,
    childrenCount: tree.children.length
  }, null, 2));

  // Save the complete tree to database (no separate relationship caching)
  await saveCitationTreeToCache(cleanId, tree);
  
  console.log(`\n✨ Tree generation complete with ${tree.children.length} citations`);
  console.log(`   ⏱️  Finished at: ${new Date().toLocaleTimeString()}`);
  
  return tree;
}

function fallbackTree(paperId, metadata, refs) {
  const normalizedId = normalizePaperId(paperId);
  console.log("🔑 Using citation ID in fallbackTree:", normalizedId);
  
  // If metadata is missing or incomplete, try to fetch it
  if (!metadata || !metadata.title || metadata.title === paperId) {
    console.log("⚠️ Missing or incomplete metadata in fallbackTree, fetching from API...");
    // We'll fetch metadata asynchronously, but continue with what we have for now
    fetchPaperMetadataFromSemantic(normalizedId)
      .then(freshMetadata => {
        if (freshMetadata && freshMetadata.title !== "Unknown Title") {
          console.log("✅ Successfully fetched fresh metadata for fallbackTree");
          savePaperMetadataToCache(normalizedId, freshMetadata)
            .catch(err => console.error("Failed to cache fresh metadata:", err));
        }
      })
      .catch(err => console.error("Failed to fetch fresh metadata:", err));
  }
  
  // Determine if this is likely an arXiv ID
  const isArxivId = /^\d{4}\.\d{4,5}$/.test(normalizedId) || 
                   /^[a-z-]+\/\d{7}(v\d+)?$/.test(normalizedId);
  
  // Determine if this is likely a DOI
  const isDoi = normalizedId.startsWith("10.") && normalizedId.includes("/");
  
  // Create a meaningful title if none exists
  let displayTitle = "Unknown Paper";
  if (metadata?.title && metadata.title !== paperId) {
    displayTitle = metadata.title;
  } else if (isArxivId) {
    displayTitle = `arXiv Paper ${normalizedId}`;
  } else if (isDoi) {
    displayTitle = `Paper with DOI ${normalizedId}`;
  }
  
  // Create a meaningful URL if possible
  let paperUrl = "#";
  if (metadata?.url && metadata.url !== "#") {
    paperUrl = metadata.url;
  } else if (isArxivId) {
    paperUrl = `https://arxiv.org/abs/${normalizedId}`;
  } else if (isDoi) {
    paperUrl = `https://doi.org/${normalizedId}`;
  }
  
  return {
    id: normalizedId,
    title: displayTitle,
    url: paperUrl,
    authors: metadata?.authors || [],
    year: metadata?.year || "",
    abstract: metadata?.abstract || "No abstract available.",
    children: refs.map(ref => ({
      id: normalizePaperId(ref.paperId),
      title: ref.title || "Unknown Title",
      authors: ref.authors?.map(a => a.name) || [],
      year: ref.year || "",
      url: ref.url || "#"
    }))
  };
}