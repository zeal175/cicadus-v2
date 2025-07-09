// paperMetadataCache.js
import { supabase } from "@/lib/supabase";
import axios from "axios";
import xml2js from "xml2js";

// 🧠 In-memory cache
const memoryCache = {
  metadata: {},
  citations: {},
  trees: {},
  timestamps: {}
};

// ⚙️ Cache Configurations
const CACHE_CONFIG = {
  DEFAULT_TTL: 24 * 60 * 60 * 1000,
  METADATA_TTL: 7 * 24 * 60 * 60 * 1000,
  CITATIONS_TTL: 3 * 24 * 60 * 60 * 1000,
  TREES_TTL: 24 * 60 * 60 * 1000,
  MAX_MEMORY_ITEMS: 500,
  USE_MEMORY_CACHE: true
};

// 🧹 Normalize paper IDs
export function normalizePaperId(paperId) {
  if (!paperId || typeof paperId !== "string") return paperId;
  
  // Clean up the input
  const input = paperId.trim();
  
  // Handle arXiv URLs
  const arxivUrlMatch = input.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})(v\d+)?/i);
  if (arxivUrlMatch) {
    // Keep the version number if it exists
    return arxivUrlMatch[2] ? `${arxivUrlMatch[1]}${arxivUrlMatch[2]}` : arxivUrlMatch[1];
  }
  
  // Handle arXiv IDs with prefix
  const arxivPrefixMatch = input.match(/arxiv:(\d{4}\.\d{4,5})(v\d+)?/i);
  if (arxivPrefixMatch) {
    // Keep the version number if it exists
    return arxivPrefixMatch[2] ? `${arxivPrefixMatch[1]}${arxivPrefixMatch[2]}` : arxivPrefixMatch[1];
  }
  
  // Handle older arXiv format (e.g., hep-th/9711200)
  const oldArxivMatch = input.match(/([a-z-]+\/\d{7})(v\d+)?/i);
  if (oldArxivMatch) {
    // Keep the version number if it exists
    return oldArxivMatch[2] ? `${oldArxivMatch[1]}${oldArxivMatch[2]}` : oldArxivMatch[1];
  }
  
  // Handle DOI URLs
  if (input.startsWith("http") && input.includes("doi.org")) {
    return input.split("doi.org/")[1].split(/[?#]/)[0];
  }
  
  // Handle direct DOIs (e.g., 10.1234/abc123)
  if (input.startsWith("10.") && input.includes("/")) {
    return input.split(/[?#]/)[0];
  }
  
  // Handle Semantic Scholar IDs
  if (input.startsWith("CorpusID:")) {
    return input;
  }
  
  // Handle direct arXiv IDs (e.g., 2104.12345)
  const directArxivMatch = input.match(/^(\d{4}\.\d{4,5})(v\d+)?$/);
  if (directArxivMatch) {
    // Keep the version number if it exists
    return directArxivMatch[2] ? `${directArxivMatch[1]}${directArxivMatch[2]}` : directArxivMatch[1];
  }
  
  // If the ID is a long hash, convert it to a citation-like format
  if (input.length > 20 && /^[0-9a-f]+$/i.test(input)) {
    // Extract first 8 chars of the hash and convert to a number
    const hashNum = parseInt(input.substring(0, 8), 16) % 10000;
    const paddedNum = hashNum.toString().padStart(4, '0');
    
    // Create an arXiv-like ID
    const currentYear = new Date().getFullYear().toString().substring(2);
    const currentMonth = (new Date().getMonth() + 1).toString().padStart(2, '0');
    
    return `${currentYear}${currentMonth}.${paddedNum}`;
  }
  
  // For any other format, preserve version numbers if they exist
  const versionMatch = input.match(/(.*?)(v\d+)$/);
  if (versionMatch) {
    return input; // Return the full ID with version
  }
  
  return input;
}

// 🧹 Check expiration
function isCacheExpired(key, cacheType = 'metadata') {
  const timestamp = memoryCache.timestamps[`${cacheType}:${key}`];
  if (!timestamp) return true;
  const ttl = CACHE_CONFIG[`${cacheType.toUpperCase()}_TTL`] || CACHE_CONFIG.DEFAULT_TTL;
  return Date.now() - timestamp > ttl;
}

// 🧹 Cleanup memory cache
function cleanupMemoryCache() {
  const now = Date.now();
  Object.keys(memoryCache.timestamps).forEach(key => {
    const [cacheType, cacheKey] = key.split(':');
    if (isCacheExpired(cacheKey, cacheType)) {
      delete memoryCache[cacheType][cacheKey];
      delete memoryCache.timestamps[key];
    }
  });

  ['metadata', 'citations', 'trees'].forEach(type => {
    const keys = Object.keys(memoryCache[type]);
    if (keys.length > CACHE_CONFIG.MAX_MEMORY_ITEMS) {
      const sortedKeys = keys.sort((a, b) => 
        (memoryCache.timestamps[`${type}:${a}`] || 0) - 
        (memoryCache.timestamps[`${type}:${b}`] || 0)
      );
      sortedKeys.slice(0, keys.length - CACHE_CONFIG.MAX_MEMORY_ITEMS)
        .forEach(key => {
          delete memoryCache[type][key];
          delete memoryCache.timestamps[`${type}:${key}`];
        });
    }
  });
}

// 🌐 Fetch full metadata from Semantic Scholar if missing
export async function fetchPaperMetadataFromSemantic(paperId) {
  const cleanId = normalizePaperId(paperId);
  const originalId = paperId; 
  let isArxiv = /^\d{4}\.\d{4,5}(v\d+)?$/.test(cleanId);
  
  // For arXiv papers, try arXiv API first since Semantic Scholar often doesn't have recent papers
  if (isArxiv) {
    try {
      console.log(`📡 Fetching arXiv metadata directly for: ${cleanId}`);
      const arxivUrl = `http://export.arxiv.org/api/query?id_list=${cleanId}`;
      const { data } = await axios.get(arxivUrl);
      
      // Parse XML response
      const parser = new xml2js.Parser({ explicitArray: false });
      const result = await parser.parseStringPromise(data);
      
      if (result.feed.entry) {
        const entry = result.feed.entry;
        const authorsArray = Array.isArray(entry.author) 
          ? entry.author.map(a => a.name) 
          : [entry.author.name];
        
        const year = new Date(entry.published).getFullYear();
        const formattedYear = new Date(year, 0).toLocaleDateString("en-US", { 
          year: "numeric", 
          month: "short", 
          day: "numeric" 
        });

        return {
          id: `http://arxiv.org/abs/${cleanId}`,
          doi: `http://arxiv.org/abs/${cleanId}`,
          title: entry.title.trim(),
          authors: authorsArray, // Return as array
          abstract: entry.summary.trim(),
          year: formattedYear,
          url: `https://arxiv.org/abs/${cleanId}`,
          venue: "arXiv",
          citations: "[]"
        };
      }
    } catch (error) {
      console.warn(`⚠️ arXiv API failed for ${cleanId}, falling back to Semantic Scholar:`, error.message);
    }
  }
  
  // Fallback to Semantic Scholar or for non-arXiv papers
  let url;
  if (isArxiv) {
    url = `https://api.semanticscholar.org/graph/v1/paper/ARXIV:${cleanId}?fields=paperId,title,authors,abstract,year,url,citationCount,venue,doi`;
  } else if (cleanId.startsWith("10.") || cleanId.includes("/")) {
    url = `https://api.semanticscholar.org/graph/v1/paper/DOI:${cleanId}?fields=paperId,title,authors,abstract,year,url,citationCount,venue,doi`;
  } else {
    url = `https://api.semanticscholar.org/graph/v1/paper/${cleanId}?fields=paperId,title,authors,abstract,year,url,citationCount,venue,doi`;
  }

  try {
    console.log(`📡 Fetching from Semantic Scholar for: ${cleanId} (${isArxiv ? 'arXiv' : 'regular'})`);
    const { data } = await axios.get(url);

    const authorsArray = data.authors?.map(a => a.name) || [];

    let formattedYear = data.year || "";
    if (formattedYear && !isNaN(parseInt(formattedYear))) {
      try {
        const date = new Date(formattedYear, 0);
        formattedYear = date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
      } catch (e) {
        console.warn(`Could not format year: ${formattedYear}`);
      }
    }

    let idToUse = originalId;
    if (isArxiv && !idToUse.includes("arxiv.org")) {
      idToUse = `http://arxiv.org/abs/${cleanId}`;
    }
    if (data.doi && !idToUse.startsWith("http")) {
      idToUse = `https://doi.org/${data.doi}`;
    }

    return {
      id: idToUse,
      doi: idToUse,
      title: data.title || "Unknown Title",
      authors: authorsArray, // Return as array
      abstract: data.abstract || "No abstract available",
      year: formattedYear,
      url: data.url || (isArxiv ? `https://arxiv.org/abs/${cleanId}` : "#"),
      venue: data.venue || (isArxiv ? "arXiv" : ""),
      citations: "[]"
    };

  } catch (error) {
    console.error(`❌ Failed metadata fetch for ${cleanId}:`, error.message);

    // ⚡ Try fallback search by title
    let fallbackMetadata = null;

    if (!isArxiv && paperId.length > 10 && !/^\d{4}\.\d{4,5}/.test(paperId)) {
      try {
        console.log(`🔍 Attempting title search for paper: ${paperId}`);
        const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(paperId)}&fields=paperId,title,authors,abstract,year,url,citationCount,venue,doi`;
        const { data } = await axios.get(searchUrl);

        if (data?.data?.[0]) {
          const match = data.data[0];
          const authorsString = match.authors?.map(a => a.name).join(", ") || "";

          let formattedYear = match.year || "";
          if (formattedYear && !isNaN(parseInt(formattedYear))) {
            try {
              const date = new Date(formattedYear, 0);
              formattedYear = date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
            } catch (e) {
              console.warn(`Could not format year: ${formattedYear}`);
            }
          }

          let idToUse = match.paperId;
          if (match.paperId && match.paperId.match(/^\d{4}\.\d{4,5}$/)) {
            idToUse = `http://arxiv.org/abs/${match.paperId}`;
          } else if (match.doi) {
            idToUse = `https://doi.org/${match.doi}`;
          }

          fallbackMetadata = {
            id: idToUse,
            doi: idToUse,
            title: match.title || "Unknown Title",
            authors: authorsString,
            abstract: match.abstract || "No abstract available",
            year: formattedYear,
            url: match.url || "#",
            venue: match.venue || "",
            citations: "[]"
          };
        }
      } catch (searchError) {
        console.error("❌ Title search fallback failed:", searchError.message);
      }
    }

    // 🎯 Return fallbackMetadata if available
    if (fallbackMetadata) {
      return fallbackMetadata;
    }

    // 🎯 Final absolute fallback
    const fallbackId = isArxiv ? `http://arxiv.org/abs/${cleanId}` : originalId;

    return {
      id: fallbackId,
      doi: fallbackId,
      title: "Unknown Title",
      authors: "",
      abstract: "No abstract available",
      year: "",
      url: isArxiv ? `https://arxiv.org/abs/${cleanId}` : "#",
      venue: "",
      citations: "[]"
    };
  }
}


// 📦 Get paper metadata from cache or Semantic Scholar
export async function getPaperMetadataFromCache(paperId) {
  const normalizedId = normalizePaperId(paperId);
  const originalId = paperId; // Keep the original ID for reference

  console.log("🔍 DEBUG: Getting metadata from cache for:", { normalizedId, originalId });

  // Check memory cache first
  if (CACHE_CONFIG.USE_MEMORY_CACHE && memoryCache.metadata[normalizedId] && !isCacheExpired(normalizedId, 'metadata')) {
    console.log("✅ Memory cache hit for metadata:", normalizedId);
    const cachedData = memoryCache.metadata[normalizedId];
    
    console.log("🔍 DEBUG: Memory cache data:", {
      title: cachedData.title,
      authors: cachedData.authors,
      authorsType: typeof cachedData.authors,
      abstract: cachedData.abstract ? cachedData.abstract.substring(0, 50) + "..." : "No abstract",
      year: cachedData.year,
      url: cachedData.url
    });
    
    // Validate cached data has meaningful values
    if (cachedData.title && cachedData.title !== normalizedId && cachedData.title !== "Unknown Title") {
      // Ensure the data is in the desired format
      return formatMetadataToDesiredFormat(cachedData, originalId);
    }
    console.log("⚠️ Memory cache data appears invalid, checking database...");
  }

  // Check database cache
  const { data, error } = await supabase
    .from("paper_metadata")
    .select("*")
    .eq("paper_id", normalizedId)
    .maybeSingle();

  if (error) {
    console.error("❌ Supabase fetch error for metadata:", error);
  } else if (data?.metadata) {
    console.log("🔍 DEBUG: Database cache data:", {
      title: data.metadata.title,
      authors: data.metadata.authors,
      authorsType: typeof data.metadata.authors,
      abstract: data.metadata.abstract ? data.metadata.abstract.substring(0, 50) + "..." : "No abstract",
      year: data.metadata.year,
      url: data.metadata.url
    });
    
    // Validate the metadata has meaningful values
    const isValidMetadata = data.metadata.title && 
                           data.metadata.title !== normalizedId && 
                           data.metadata.title !== "Unknown Title";
    
    if (isValidMetadata) {
      if (CACHE_CONFIG.USE_MEMORY_CACHE) {
        memoryCache.metadata[normalizedId] = data.metadata;
        memoryCache.timestamps[`metadata:${normalizedId}`] = Date.now();
        cleanupMemoryCache();
      }
      console.log("✅ Supabase cache hit for metadata:", normalizedId);
      // Ensure the data is in the desired format
      const formattedData = formatMetadataToDesiredFormat(data.metadata, originalId);
      console.log("🔍 DEBUG: Formatted metadata:", {
        title: formattedData.title,
        authors: formattedData.authors,
        authorsType: typeof formattedData.authors,
        abstract: formattedData.abstract ? formattedData.abstract.substring(0, 50) + "..." : "No abstract",
        year: formattedData.year,
        url: formattedData.url
      });
      return formattedData;
    }
    console.log("⚠️ Database metadata appears invalid, fetching fresh data...");
  }

  // Fetch fresh metadata from Semantic Scholar
  console.log("🔄 Fetching fresh metadata from Semantic Scholar for:", normalizedId);
  const freshMetadata = await fetchPaperMetadataFromSemantic(paperId);
  
  // Always save the metadata, even if it's just the fallback data
  // This prevents repeated API calls for the same ID
  if (freshMetadata) {
    await savePaperMetadataToCache(paperId, freshMetadata);
    
    // If the title is still just the ID or "Unknown Title", try a title search as last resort
    if ((freshMetadata.title === normalizedId || freshMetadata.title === "Unknown Title") && 
        paperId !== normalizedId && 
        paperId.length > 10 && 
        !paperId.match(/^\d{4}\.\d{4,5}/)) {
      try {
        console.log("🔍 Attempting title search as last resort with:", paperId);
        const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(paperId)}&fields=paperId,title,abstract,year,url,citationCount,venue,authors,doi`;
        const { data } = await axios.get(searchUrl);
        
        if (data?.data?.[0]) {
          const match = data.data[0];
          
          // Format authors as a comma-separated string
          const authorsString = match.authors?.map(a => a.name).join(", ") || "";
          
          // Format the year
          let formattedYear = match.year || "";
          if (formattedYear && !isNaN(parseInt(formattedYear))) {
            try {
              const date = new Date(formattedYear, 0);
              formattedYear = date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
            } catch (e) {
              console.warn(`Could not format year: ${formattedYear}`);
            }
          }
          
          // Determine the ID to use
          let idToUse = originalId;
          if (match.paperId && match.paperId.match(/^\d{4}\.\d{4,5}$/)) {
            idToUse = `http://arxiv.org/abs/${match.paperId}`;
          } else if (match.doi) {
            idToUse = `https://doi.org/${match.doi}`;
          }
          
          const betterMetadata = {
            id: idToUse,
            doi: idToUse,
            title: match.title || "Unknown Title",
            authors: authorsString,
            abstract: match.abstract || "No abstract available",
            year: formattedYear,
            url: match.url || "#",
            venue: match.venue || "",
            citations: "[]"
          };
          
          await savePaperMetadataToCache(paperId, betterMetadata);
          return betterMetadata;
        }
      } catch (error) {
        console.error("❌ Title search fallback failed:", error.message);
      }
    }
    
    return freshMetadata;
  }

  // If all else fails, return a structured object with default values
  // This ensures the calling code always gets a consistent object structure
  let fallbackId = originalId;
  if (normalizedId.match(/^\d{4}\.\d{4,5}$/) && !fallbackId.includes("arxiv.org")) {
    fallbackId = `http://arxiv.org/abs/${normalizedId}`;
  }
  
  const fallbackMetadata = {
    id: fallbackId,
    doi: fallbackId,
    title: "Unknown Paper",
    authors: "",
    abstract: "No abstract available",
    year: "",
    url: normalizedId.match(/^\d{4}\.\d{4,5}$/) ? `https://arxiv.org/abs/${normalizedId}` : "#",
    venue: "",
    citations: "[]"
  };
  
  await savePaperMetadataToCache(paperId, fallbackMetadata);
  return fallbackMetadata;
}

// Helper function to format metadata to the desired output format
function formatMetadataToDesiredFormat(metadata, originalId) {
  // If metadata is already in the desired format, return it as is
  if (typeof metadata.authors === 'object' && Array.isArray(metadata.authors) && typeof metadata.citations === 'string') {
    return metadata;
  }
  
  // Create a formatted ID based on the original ID or metadata
  let formattedId = originalId;
  if (metadata.paperId && metadata.paperId.match(/^\d{4}\.\d{4,5}$/) && !formattedId.includes("arxiv.org")) {
    formattedId = `http://arxiv.org/abs/${metadata.paperId}`;
  } else if (metadata.doi && !formattedId.startsWith("http")) {
    formattedId = `https://doi.org/${metadata.doi}`;
  }
  
  // Format the year if needed
  let formattedYear = metadata.year || "";
  if (formattedYear && !isNaN(parseInt(formattedYear)) && !formattedYear.includes(" ")) {
    try {
      const date = new Date(formattedYear, 0);
      formattedYear = date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
    } catch (e) {
      console.warn(`Could not format year: ${formattedYear}`);
    }
  }
  
  // Format authors as an array - UI components expect an array
  let authorsArray = [];
  if (Array.isArray(metadata.authors)) {
    authorsArray = metadata.authors;
  } else if (typeof metadata.authors === 'string') {
    authorsArray = metadata.authors.split(", ").filter(Boolean);
  }
  
  // Format citations as a string if it's a number
  const citationsString = typeof metadata.citations === 'number' 
    ? "[]" 
    : (metadata.citations || "[]");
  
  return {
    id: formattedId,
    doi: formattedId,
    title: metadata.title || "Unknown Title",
    authors: authorsArray, // Return as array for UI components
    abstract: metadata.abstract || "No abstract available",
    year: formattedYear,
    url: metadata.url || "#",
    venue: metadata.venue || "",
    citations: citationsString
  };
}

// 📦 Save paper metadata
export async function savePaperMetadataToCache(paperId, metadata) {
  const normalizedId = normalizePaperId(paperId);
  if (!paperId || !metadata) return;

  // Ensure metadata is in the desired format before saving
  const formattedMetadata = formatMetadataToDesiredFormat(metadata, paperId);

  if (CACHE_CONFIG.USE_MEMORY_CACHE) {
    memoryCache.metadata[normalizedId] = formattedMetadata;
    memoryCache.timestamps[`metadata:${normalizedId}`] = Date.now();
    cleanupMemoryCache();
  }

  const { error } = await supabase
    .from("paper_metadata")
    .upsert({
      paper_id: normalizedId,
      metadata: formattedMetadata,
      updated_at: new Date().toISOString()
    });

  if (error) {
    console.error("❌ Error saving paper metadata:", error);
  } else {
    console.log("📦 Metadata cached:", normalizedId);
  }
}

// 📦 Get/save citation trees (Database only - no memory cache)
export async function getCitationTreeFromCache(paperId) {
  const normalizedId = normalizePaperId(paperId);

  console.log("🔍 Checking database for cached citation tree:", normalizedId);

  const { data, error } = await supabase
    .from("citation_trees")
    .select("tree")
    .eq("paper_id", normalizedId)
    .maybeSingle();

  if (error) {
    console.error("❌ Error fetching citation tree:", error);
    return null;
  }

  if (data?.tree) {
    console.log("✅ Database cache hit for citation tree:", normalizedId);
    return data.tree;
  }

  console.log("❌ No cached citation tree found in database:", normalizedId);
  return null;
}

export async function saveCitationTreeToCache(paperId, tree) {
  const normalizedId = normalizePaperId(paperId);
  if (!paperId || !tree) {
    console.warn("⚠️ Cannot save citation tree - missing paperId or tree data");
    return;
  }

  console.log("💾 Saving citation tree to database:", normalizedId);

  const { error } = await supabase
    .from("citation_trees")
    .upsert({
      paper_id: normalizedId,
      tree,
      updated_at: new Date().toISOString()
    });

  if (error) {
    console.error("❌ Error saving citation tree:", error);
  } else {
    console.log("✅ Citation tree cached successfully:", normalizedId);
  }
}

// 📦 Get/save citation relationships
export async function getCitationRelationshipsFromCache(paperId) {
  const normalizedId = normalizePaperId(paperId);

  if (CACHE_CONFIG.USE_MEMORY_CACHE && memoryCache.citations[normalizedId] && !isCacheExpired(normalizedId, 'citations')) {
    console.log("✅ Memory cache hit for citations:", normalizedId);
    return memoryCache.citations[normalizedId];
  }

  const { data, error } = await supabase
    .from("paper_citations")
    .select("citations")
    .eq("paper_id", normalizedId)
    .maybeSingle();

  if (error) {
    console.error("❌ Error fetching citations:", error);
    return null;
  }

  if (data?.citations) {
    if (CACHE_CONFIG.USE_MEMORY_CACHE) {
      memoryCache.citations[normalizedId] = data.citations;
      memoryCache.timestamps[`citations:${normalizedId}`] = Date.now();
      cleanupMemoryCache();
    }
    return data.citations;
  }

  return null;
}

export async function saveCitationRelationshipsToCache(paperId, citations) {
  const normalizedId = normalizePaperId(paperId);
  if (!paperId || !citations) return;

  if (CACHE_CONFIG.USE_MEMORY_CACHE) {
    memoryCache.citations[normalizedId] = citations;
    memoryCache.timestamps[`citations:${normalizedId}`] = Date.now();
    cleanupMemoryCache();
  }

  const { error } = await supabase
    .from("paper_citations")
    .upsert({
      paper_id: normalizedId,
      citations,
      updated_at: new Date().toISOString()
    });

  if (error) {
    console.error("❌ Error saving citation relationships:", error);
  } else {
    console.log("📦 Citation relationships cached:", normalizedId);
  }
}

// 🧹 Invalidate specific caches
export async function invalidateCache(paperId, cacheType = 'all') {
  const normalizedId = normalizePaperId(paperId);

  if (CACHE_CONFIG.USE_MEMORY_CACHE) {
    if (cacheType === 'all' || cacheType === 'metadata') {
      delete memoryCache.metadata[normalizedId];
      delete memoryCache.timestamps[`metadata:${normalizedId}`];
    }
    if (cacheType === 'all' || cacheType === 'citations') {
      delete memoryCache.citations[normalizedId];
      delete memoryCache.timestamps[`citations:${normalizedId}`];
    }
    if (cacheType === 'all' || cacheType === 'trees') {
      delete memoryCache.trees[normalizedId];
      delete memoryCache.timestamps[`trees:${normalizedId}`];
    }
  }

  if (cacheType === 'all' || cacheType === 'metadata') {
    await supabase.from("paper_metadata").delete().eq("paper_id", normalizedId);
  }
  if (cacheType === 'all' || cacheType === 'citations') {
    await supabase.from("paper_citations").delete().eq("paper_id", normalizedId);
  }
  if (cacheType === 'all' || cacheType === 'trees') {
    await supabase.from("citation_trees").delete().eq("paper_id", normalizedId);
  }

  console.log(`🧹 Cache invalidated for ${normalizedId} (${cacheType})`);
}

// 🛠 Initialize tables (optional fallback safety)
export async function initCacheTables() {
  const { error } = await supabase
    .from("paper_metadata")
    .select("count")
    .limit(1);

  if (error) {
    console.log("🛠 Creating missing cache tables...");
    await supabase.rpc('create_table_if_not_exists', {
      table_name: 'paper_metadata',
      columns: `
        paper_id TEXT PRIMARY KEY,
        metadata JSONB NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      `
    }).catch(err => console.error("Error creating paper_metadata:", err));

    await supabase.rpc('create_table_if_not_exists', {
      table_name: 'paper_citations',
      columns: `
        paper_id TEXT PRIMARY KEY,
        citations JSONB NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      `
    }).catch(err => console.error("Error creating paper_citations:", err));

    console.log("✅ Cache tables created");
  }
}
