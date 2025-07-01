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
  formatRelationshipsForTree,
} from "./geminiRelationshipAnalyzer";
import { analyzeCitationRelationshipFallback } from "./fallbackRelationshipAnalyzer";
import axios from "axios";
import xml2js from "xml2js";
import { searchArxiv } from "./arxiv";
import { extractCitationsFromPdf } from './pdfCitationExtractor';

// In-memory citation cache for the current session
const sessionCitationCache = {};

/**
 * Analyze relationships for a list of citations with optimized performance
 * @param {Array} citations - Array of citation objects
 * @param {Object} metadata - Parent paper metadata
 * @returns {Promise<Array>} - Citations with analyzed relationships
 */
export async function analyzeRelationshipsForCitations(citations, metadata) {
  const startTime = Date.now();
  const maxAnalysisTime = 120000; // 120 seconds for thorough analysis
  
  console.log(`\n🔬 STARTING RELATIONSHIP ANALYSIS:`);
  console.log(`   📄 Parent Paper: "${metadata.title}"`);
  console.log(`   📊 Total Citations: ${citations.length}`);
  
  // Step 1: Pre-filter citations
  const citationsWithContext = [];
  const citationsWithoutContext = [];
  
  citations.forEach(citation => {
    if (citation.context && citation.context.trim().length > 20) {
      citationsWithContext.push(citation);
    } else {
      citationsWithoutContext.push(citation);
    }
  });
  
  console.log(`   📑 With Context: ${citationsWithContext.length}`);
  console.log(`   📑 Without Context: ${citationsWithoutContext.length}`);
  
  // Step 2: Process citations without context
  const defaultRelationships = citationsWithoutContext.map(citation => ({
    type: "unknown",
    description: `No specific context found for citation "${citation.title}"`,
    confidence: "low",
    method: "no_context"
  }));
  
  // Step 3: Process citations with context in smaller batches
  const batchSize = 3; // Reduced batch size for better reliability
  const contextRelationships = [];
  const batches = [];
  
  // Split into smaller batches
  for (let i = 0; i < citationsWithContext.length; i += batchSize) {
    batches.push(citationsWithContext.slice(i, i + batchSize));
  }
  
  console.log(`   🔄 Processing ${batches.length} batches of ${batchSize} citations each`);
  
  // Process each batch
  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    console.log(`\n   📦 Batch ${i + 1}/${batches.length}:`);
    
    try {
      // Prepare batch prompt
      const batchPrompt = `
        Analyze citation relationships for this academic paper.
        Parent Paper: "${metadata.title}"
        
        Analyze these ${batch.length} citations:
        ${batch.map((citation, idx) => `
          Citation ${idx + 1}:
          Title: "${citation.title}"
          Context: "${citation.context}"
        `).join('\n')}
        
        For each citation, determine:
        1. How it's used in the parent paper
        2. The relationship type (background, methodology, comparison, builds_upon, critique)
        3. A brief explanation of the relationship
        
        Respond with JSON array:
        {
          "relationships": [
            {
              "type": "relationship_type",
              "description": "1-2 sentence explanation",
              "confidence": "high/medium/low"
            }
          ]
        }`;
      
      const batchResults = await analyzeCitationRelationshipBatch(batch, metadata);
      contextRelationships.push(...batchResults);
      
      console.log(`   ✅ Batch ${i + 1} complete: ${batchResults.length} relationships analyzed`);
      
      // Add delay between batches
      if (i < batches.length - 1) {
        const delay = 1000; // 1 second between batches
        console.log(`   ⏳ Cooling down for ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
      
    } catch (error) {
      console.warn(`   ⚠️ Batch ${i + 1} failed:`, error.message);
      
      // Add fallback relationships for failed batch
      batch.forEach(citation => {
        contextRelationships.push({
          type: "unknown",
          description: `Analysis failed for "${citation.title}". Using fallback.`,
          confidence: "low",
          method: "batch_error"
        });
      });
    }
    
    // Check if we're running out of time
    if (Date.now() - startTime > maxAnalysisTime) {
      console.warn(`   ⚠️ Time limit reached after ${i + 1} batches`);
      // Add fallback relationships for remaining batches
      for (let j = i + 1; j < batches.length; j++) {
        batches[j].forEach(citation => {
          contextRelationships.push({
            type: "unknown",
            description: `Time limit reached before analyzing "${citation.title}"`,
            confidence: "low",
            method: "timeout"
          });
        });
      }
      break;
    }
  }
  
  // Step 4: Combine relationships in original order
  const allRelationships = [];
  let contextIndex = 0;
  let defaultIndex = 0;
  
  citations.forEach(citation => {
    if (citation.context && citation.context.trim().length > 20) {
      allRelationships.push(contextRelationships[contextIndex++]);
    } else {
      allRelationships.push(defaultRelationships[defaultIndex++]);
    }
  });
  
  // Step 5: Enrich citations with relationships
  const enrichedCitations = citations.map((citation, index) => ({
    ...citation,
    relationship: allRelationships[index]
  }));
  
  // Final stats
  const analysisTime = Date.now() - startTime;
  const relationshipStats = {};
  enrichedCitations.forEach(citation => {
    const type = citation.relationship?.type || 'unknown';
    relationshipStats[type] = (relationshipStats[type] || 0) + 1;
  });
  
  console.log(`\n📊 RELATIONSHIP ANALYSIS COMPLETE:`);
  console.log(`   ⏱️  Time: ${(analysisTime / 1000).toFixed(1)}s`);
  console.log(`   📈 Success: ${enrichedCitations.length}/${citations.length}`);
  console.log(`   🏷️  Types: ${Object.entries(relationshipStats)
    .map(([type, count]) => `${type}(${count})`)
    .join(', ')}`);
  console.log(`   ═══════════════════════════════════════════`);
  
  return enrichedCitations;
}

export async function buildCitationTree(paperId, depth = 1, citations = null) {
  const startTime = Date.now(); // Add timing at the start
  
  try {
    const cleanId = normalizePaperId(paperId);
    console.log("🔑 Processing citation tree for:", cleanId);

    // Check cache first
    const cachedTree = await getCitationTreeFromCache(cleanId);
    if (cachedTree) {
      console.log("✅ Using cached citation tree");
      return cachedTree;
    }

    // Get paper metadata
    let metadata = await getPaperMetadataFromCache(cleanId);
    
    // If no cached metadata, fetch from arXiv
    if (!metadata) {
      try {
        const arxivResponse = await axios.get(`http://export.arxiv.org/api/query?id_list=${cleanId}`);
        const parser = new xml2js.Parser({ explicitArray: false });
        const result = await parser.parseStringPromise(arxivResponse.data);
        
        if (!result.feed.entry) {
          console.error("❌ No arXiv entry found for:", cleanId);
          return {
            id: cleanId,
            title: "Unknown Paper",
            authors: [],
            abstract: "",
            url: `https://arxiv.org/abs/${cleanId}`,
            children: []
          };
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
        
        await savePaperMetadataToCache(cleanId, metadata);
      } catch (error) {
        console.error("❌ Error fetching arXiv metadata:", error);
        return {
          id: cleanId,
          title: "Error Loading Paper",
          authors: [],
          abstract: "Failed to load paper metadata.",
          url: `https://arxiv.org/abs/${cleanId}`,
          children: []
        };
      }
    }

    // If citations are not provided, extract them
    if (!citations) {
      console.log("📄 Extracting citations from PDF...");
      citations = await extractCitationsFromPdf(cleanId);
      console.log(`📚 Processing ${citations.length} citations for tree`);
    }

    if (!citations || citations.length === 0) {
      console.warn("⚠️ No citations found in PDF");
      return {
        ...metadata,
        children: []
      };
    }

    // Analyze relationships for citations before building tree
    console.log(`🔬 Analyzing relationships for ${citations.length} citations...`);
    const enrichedCitations = await analyzeRelationshipsForCitations(citations, metadata);
    console.log(`✅ Relationship analysis complete for ${enrichedCitations.length} citations`);

    // Build tree structure with relationship-enriched citations
    const tree = {
      ...metadata,
      children: enrichedCitations.map(citation => {
        const relationshipType = citation.relationship?.type || 'unknown';
        
        // Enhanced logging for user visibility
        console.log(`\n🌳 BUILDING TREE NODE FOR USER:`);
        console.log(`   📄 Paper: "${citation.title}"`);
        console.log(`   👥 Authors: ${citation.authors ? citation.authors.slice(0, 2).join(', ') + (citation.authors.length > 2 ? '...' : '') : 'None'}`);
        console.log(`   📅 Year: ${citation.year || 'Unknown'}`);
        console.log(`   🔗 DOI: ${citation.doi || 'Not available'}`);
        console.log(`   🏷️  RELATIONSHIP TYPE: ${relationshipType.toUpperCase()}`);
        
        if (relationshipType.toLowerCase() === 'unknown') {
            let reason = 'Analysis pending';
            if (!citation.relationship) {
                reason = 'No relationship object on citation.';
            } else if (!citation.relationship.type) {
                reason = 'Relationship object exists, but "type" is missing.';
            } else if (citation.relationship.method === 'awaiting_ai_analysis') {
                reason = 'Relationship analysis is scheduled for semantic processing.';
            } else {
                reason = `Type was explicitly "${citation.relationship.type}".`;
            }
            console.log(`   🔍 STATUS: ${reason}`);
            console.log(`   📝 Description: ${citation.relationship?.description || 'No description available'}`);
        } else {
            console.log(`   ✅ RELATIONSHIP CONFIRMED: ${relationshipType.toUpperCase()}`);
            console.log(`   📝 Description: ${citation.relationship?.description || 'No description available'}`);
            if (citation.relationship?.confidence) {
                console.log(`   🎯 Confidence Level: ${citation.relationship.confidence.toUpperCase()}`);
            }
            if (citation.relationship?.method) {
                console.log(`   🔬 Analysis Method: ${citation.relationship.method.toUpperCase()}`);
            }
        }
        console.log(`   ═══════════════════════════════════════════`);
        
        return {
          id: citation.id || `citation-${Math.random().toString(36).substr(2, 9)}`,
          title: citation.title,
          authors: citation.authors,
          year: citation.year,
          abstract: citation.abstract || '',
          url: citation.url || '#',
          context: citation.context || null,
          relationship: citation.relationship || { type: 'unknown', description: 'Relationship not specified.' },
          children: [] 
        };
      }).filter(node => node.title && node.title.length > 0)
    };

    console.log(`✅ Built tree with ${tree.children.length} citations`);

    // Calculate relationship statistics
    const relationshipStats = {};
    let successfulRelationships = 0;
    tree.children.forEach(node => {
      const type = node.relationship?.type?.toLowerCase() || 'unknown';
      relationshipStats[type] = (relationshipStats[type] || 0) + 1;
      if (type !== 'unknown') {
        successfulRelationships++;
      }
    });

    // Only cache if we have citations
    if (tree.children.length > 0) {
      await saveCitationTreeToCache(cleanId, tree);
      console.log(`📦 Citation tree cached: ${cleanId}`);
      console.log(`💾 Cached tree with ${tree.children.length} citations`);
    }

    // User completion summary with relationship stats
    const duration = Date.now() - startTime;
    console.log(`\n🎉 CITATION TREE GENERATION COMPLETED:`);
    console.log(`   📄 Paper: ${metadata.title}`);
    console.log(`   📊 Total Citations: ${tree.children.length}`);
    console.log(`   ⏱️  Processing Time: ${(duration / 1000).toFixed(1)} seconds`);
    console.log(`   ✅ Completed at: ${new Date().toLocaleTimeString()}`);
    console.log(`   \n   📈 RELATIONSHIP ANALYSIS:`);
    console.log(`   🎯 Successfully Analyzed: ${successfulRelationships} of ${tree.children.length}`);
    console.log(`   📊 By Type:`);
    
    // Sort relationship types by count (descending) and show non-unknown first
    Object.entries(relationshipStats)
      .sort(([typeA, countA], [typeB, countB]) => {
        // Put 'unknown' last
        if (typeA === 'unknown') return 1;
        if (typeB === 'unknown') return -1;
        // Sort others by count descending
        return countB - countA;
      })
      .forEach(([type, count]) => {
        const percentage = ((count / tree.children.length) * 100).toFixed(1);
        console.log(`      • ${type.padEnd(12)}: ${count.toString().padStart(3)} (${percentage}%)`);
      });
    
    console.log(`   ═══════════════════════════════════════════`);

    return tree;

  } catch (error) {
    console.error("❌ Error building citation tree:", error);
    throw error; // Propagate error for proper handling
  }
}

/**
 * Fetch citations with caching
 * @param {string} paperId - Paper ID
 * @returns {Promise<Array>} - Citation relationships
 */
async function fetchCitationsWithCache(paperId) {
  const normalizedId = normalizePaperId(paperId);
  
  // Check session cache first (for the current request lifecycle)
  if (sessionCitationCache[normalizedId]) {
    console.log("✅ Using session cache for citations:", normalizedId);
    return sessionCitationCache[normalizedId];
  }
  
  // Check persistent cache
  const cachedCitations = await getCitationRelationshipsFromCache(normalizedId);
  if (cachedCitations) {
    console.log("✅ Using persistent cache for citations:", normalizedId);
    sessionCitationCache[normalizedId] = cachedCitations;
    return cachedCitations;
  }
  
  // Fetch from Semantic Scholar
  console.log("🔍 Fetching citations from Semantic Scholar:", normalizedId);
  const refs = await SemanticCitations(normalizedId);
  
  // Save to session cache
  sessionCitationCache[normalizedId] = refs;
  
  // Save to persistent cache
  await saveCitationRelationshipsToCache(normalizedId, refs);
  
  return refs;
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