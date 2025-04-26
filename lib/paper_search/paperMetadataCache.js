// paperMetadataCache.js
import { supabase } from "@/lib/supabase";

// In-memory cache for faster access
const memoryCache = {
  metadata: {}, // Paper metadata cache
  citations: {}, // Citation relationships cache
  trees: {},     // Full citation trees cache
  timestamps: {} // Cache timestamps for expiration
};

// Cache configuration
const CACHE_CONFIG = {
  // Default expiration times in milliseconds
  DEFAULT_TTL: 24 * 60 * 60 * 1000, // 24 hours
  METADATA_TTL: 7 * 24 * 60 * 60 * 1000, // 7 days
  CITATIONS_TTL: 3 * 24 * 60 * 60 * 1000, // 3 days
  TREES_TTL: 24 * 60 * 60 * 1000, // 24 hours
  
  // Maximum items in memory cache
  MAX_MEMORY_ITEMS: 500,
  
  // Flag to enable/disable memory cache
  USE_MEMORY_CACHE: true
};

/**
 * Normalize paper ID to ensure consistent cache keys
 * @param {string} paperId - Raw paper ID
 * @returns {string} - Normalized paper ID
 */
export function normalizePaperId(paperId) {
  if (!paperId || typeof paperId !== "string") return paperId;

  // arxiv.org/abs/2402.17193v1 → 2402.17193
  const arxivMatch = paperId.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})(v\d+)?/i);
  if (arxivMatch) return arxivMatch[1];

  // arXiv:2402.17193v2 → 2402.17193
  const colonMatch = paperId.match(/arxiv:(\d{4}\.\d{4,5})(v\d+)?/i);
  if (colonMatch) return colonMatch[1];

  // DOI link → extract DOI part
  if (paperId.startsWith("http") && paperId.includes("doi.org")) {
    return paperId.split("doi.org/")[1].split("?")[0];
  }

  // Strip version suffix if present
  return paperId.replace(/v\d+$/, "");
}

/**
 * Check if a cache entry is expired
 * @param {string} key - Cache key
 * @param {string} cacheType - Type of cache (metadata, citations, trees)
 * @returns {boolean} - True if expired, false otherwise
 */
function isCacheExpired(key, cacheType = 'metadata') {
  const timestamp = memoryCache.timestamps[`${cacheType}:${key}`];
  if (!timestamp) return true;
  
  const ttl = cacheType === 'metadata' 
    ? CACHE_CONFIG.METADATA_TTL 
    : cacheType === 'citations'
      ? CACHE_CONFIG.CITATIONS_TTL
      : CACHE_CONFIG.TREES_TTL;
  
  return Date.now() - timestamp > ttl;
}

/**
 * Clean up old entries from memory cache
 */
function cleanupMemoryCache() {
  const now = Date.now();
  
  // Clean expired entries
  Object.keys(memoryCache.timestamps).forEach(key => {
    const [cacheType, cacheKey] = key.split(':');
    if (isCacheExpired(cacheKey, cacheType)) {
      delete memoryCache[cacheType][cacheKey];
      delete memoryCache.timestamps[key];
    }
  });
  
  // If still too many items, remove oldest
  const allCacheTypes = ['metadata', 'citations', 'trees'];
  allCacheTypes.forEach(type => {
    const keys = Object.keys(memoryCache[type]);
    if (keys.length > CACHE_CONFIG.MAX_MEMORY_ITEMS) {
      // Sort by timestamp (oldest first)
      const sortedKeys = keys.sort((a, b) => {
        return (memoryCache.timestamps[`${type}:${a}`] || 0) - 
               (memoryCache.timestamps[`${type}:${b}`] || 0);
      });
      
      // Remove oldest entries
      const toRemove = sortedKeys.slice(0, keys.length - CACHE_CONFIG.MAX_MEMORY_ITEMS);
      toRemove.forEach(key => {
        delete memoryCache[type][key];
        delete memoryCache.timestamps[`${type}:${key}`];
      });
    }
  });
}

/**
 * Get paper metadata from cache
 * @param {string} paperId - Paper ID
 * @returns {Promise<object|null>} - Paper metadata or null if not in cache
 */
export async function getPaperMetadataFromCache(paperId) {
  const normalizedId = normalizePaperId(paperId);
  
  // Check memory cache first
  if (CACHE_CONFIG.USE_MEMORY_CACHE && 
      memoryCache.metadata[normalizedId] && 
      !isCacheExpired(normalizedId, 'metadata')) {
    console.log("✅ Using memory cache for paper metadata:", normalizedId);
    return memoryCache.metadata[normalizedId];
  }
  
  // Check Supabase cache
  const { data, error } = await supabase
    .from("paper_metadata")
    .select("*")
    .eq("paper_id", normalizedId)
    .maybeSingle();
  
  if (error) {
    console.error("❌ Error fetching paper metadata from cache:", error);
    return null;
  }
  
  if (data) {
    // Update memory cache
    if (CACHE_CONFIG.USE_MEMORY_CACHE) {
      memoryCache.metadata[normalizedId] = data.metadata;
      memoryCache.timestamps[`metadata:${normalizedId}`] = Date.now();
      cleanupMemoryCache();
    }
    
    console.log("✅ Using Supabase cache for paper metadata:", normalizedId);
    return data.metadata;
  }
  
  return null;
}

/**
 * Save paper metadata to cache
 * @param {string} paperId - Paper ID
 * @param {object} metadata - Paper metadata
 * @returns {Promise<void>}
 */
export async function savePaperMetadataToCache(paperId, metadata) {
  if (!paperId || !metadata) return;
  
  const normalizedId = normalizePaperId(paperId);
  
  // Save to memory cache
  if (CACHE_CONFIG.USE_MEMORY_CACHE) {
    memoryCache.metadata[normalizedId] = metadata;
    memoryCache.timestamps[`metadata:${normalizedId}`] = Date.now();
    cleanupMemoryCache();
  }
  
  // Save to Supabase
  const { error } = await supabase
    .from("paper_metadata")
    .upsert({
      paper_id: normalizedId,
      metadata,
      updated_at: new Date().toISOString()
    });
  
  if (error) {
    console.error("❌ Error saving paper metadata to cache:", error);
  } else {
    console.log("📦 Paper metadata cached:", normalizedId);
  }
}

/**
 * Get citation tree from cache
 * @param {string} paperId - Paper ID
 * @returns {Promise<object|null>} - Citation tree or null if not in cache
 */
export async function getCitationTreeFromCache(paperId) {
  const normalizedId = normalizePaperId(paperId);
  
  // Check memory cache first
  if (CACHE_CONFIG.USE_MEMORY_CACHE && 
      memoryCache.trees[normalizedId] && 
      !isCacheExpired(normalizedId, 'trees')) {
    console.log("✅ Using memory cache for citation tree:", normalizedId);
    return memoryCache.trees[normalizedId];
  }
  
  // Check Supabase cache
  const { data, error } = await supabase
    .from("citation_trees")
    .select("tree")
    .eq("paper_id", normalizedId)
    .maybeSingle();
  
  if (error) {
    console.error("❌ Error fetching citation tree from cache:", error);
    return null;
  }
  
  if (data?.tree) {
    // Update memory cache
    if (CACHE_CONFIG.USE_MEMORY_CACHE) {
      memoryCache.trees[normalizedId] = data.tree;
      memoryCache.timestamps[`trees:${normalizedId}`] = Date.now();
      cleanupMemoryCache();
    }
    
    console.log("✅ Using Supabase cache for citation tree:", normalizedId);
    return data.tree;
  }
  
  return null;
}

/**
 * Save citation tree to cache
 * @param {string} paperId - Paper ID
 * @param {object} tree - Citation tree
 * @returns {Promise<void>}
 */
export async function saveCitationTreeToCache(paperId, tree) {
  if (!paperId || !tree) return;
  
  const normalizedId = normalizePaperId(paperId);
  
  // Save to memory cache
  if (CACHE_CONFIG.USE_MEMORY_CACHE) {
    memoryCache.trees[normalizedId] = tree;
    memoryCache.timestamps[`trees:${normalizedId}`] = Date.now();
    cleanupMemoryCache();
  }
  
  // Save to Supabase
  const { error } = await supabase
    .from("citation_trees")
    .upsert({
      paper_id: normalizedId,
      tree,
      updated_at: new Date().toISOString()
    });
  
  if (error) {
    console.error("❌ Error saving citation tree to cache:", error);
  } else {
    console.log("📦 Citation tree cached:", normalizedId);
  }
}

/**
 * Get citation relationships from cache
 * @param {string} paperId - Paper ID
 * @returns {Promise<Array|null>} - Citation relationships or null if not in cache
 */
export async function getCitationRelationshipsFromCache(paperId) {
  const normalizedId = normalizePaperId(paperId);
  
  // Check memory cache first
  if (CACHE_CONFIG.USE_MEMORY_CACHE && 
      memoryCache.citations[normalizedId] && 
      !isCacheExpired(normalizedId, 'citations')) {
    console.log("✅ Using memory cache for citation relationships:", normalizedId);
    return memoryCache.citations[normalizedId];
  }
  
  // Check Supabase cache
  const { data, error } = await supabase
    .from("paper_citations")
    .select("citations")
    .eq("paper_id", normalizedId)
    .maybeSingle();
  
  if (error) {
    console.error("❌ Error fetching citation relationships from cache:", error);
    return null;
  }
  
  if (data?.citations) {
    // Update memory cache
    if (CACHE_CONFIG.USE_MEMORY_CACHE) {
      memoryCache.citations[normalizedId] = data.citations;
      memoryCache.timestamps[`citations:${normalizedId}`] = Date.now();
      cleanupMemoryCache();
    }
    
    console.log("✅ Using Supabase cache for citation relationships:", normalizedId);
    return data.citations;
  }
  
  return null;
}

/**
 * Save citation relationships to cache
 * @param {string} paperId - Paper ID
 * @param {Array} citations - Citation relationships
 * @returns {Promise<void>}
 */
export async function saveCitationRelationshipsToCache(paperId, citations) {
  if (!paperId || !citations) return;
  
  const normalizedId = normalizePaperId(paperId);
  
  // Save to memory cache
  if (CACHE_CONFIG.USE_MEMORY_CACHE) {
    memoryCache.citations[normalizedId] = citations;
    memoryCache.timestamps[`citations:${normalizedId}`] = Date.now();
    cleanupMemoryCache();
  }
  
  // Save to Supabase
  const { error } = await supabase
    .from("paper_citations")
    .upsert({
      paper_id: normalizedId,
      citations,
      updated_at: new Date().toISOString()
    });
  
  if (error) {
    console.error("❌ Error saving citation relationships to cache:", error);
  } else {
    console.log("📦 Citation relationships cached:", normalizedId);
  }
}

/**
 * Invalidate cache for a paper
 * @param {string} paperId - Paper ID
 * @param {string} cacheType - Type of cache to invalidate ('all', 'metadata', 'citations', 'trees')
 * @returns {Promise<void>}
 */
export async function invalidateCache(paperId, cacheType = 'all') {
  const normalizedId = normalizePaperId(paperId);
  
  // Invalidate memory cache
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
  
  // Invalidate Supabase cache
  if (cacheType === 'all' || cacheType === 'metadata') {
    await supabase
      .from("paper_metadata")
      .delete()
      .eq("paper_id", normalizedId);
  }
  
  if (cacheType === 'all' || cacheType === 'citations') {
    await supabase
      .from("paper_citations")
      .delete()
      .eq("paper_id", normalizedId);
  }
  
  if (cacheType === 'all' || cacheType === 'trees') {
    await supabase
      .from("citation_trees")
      .delete()
      .eq("paper_id", normalizedId);
  }
  
  console.log(`🧹 Cache invalidated for ${normalizedId} (${cacheType})`);
}

// Initialize cache tables if they don't exist
export async function initCacheTables() {
  // Check if tables exist
  const { data: tables, error } = await supabase
    .from("paper_metadata")
    .select("count")
    .limit(1)
    .catch(() => ({ data: null }));
  
  if (error) {
    console.log("Creating cache tables...");
    
    // Create paper_metadata table if it doesn't exist
    await supabase.rpc('create_table_if_not_exists', {
      table_name: 'paper_metadata',
      columns: `
        paper_id TEXT PRIMARY KEY,
        metadata JSONB NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      `
    }).catch(err => console.error("Error creating paper_metadata table:", err));
    
    // Create paper_citations table if it doesn't exist
    await supabase.rpc('create_table_if_not_exists', {
      table_name: 'paper_citations',
      columns: `
        paper_id TEXT PRIMARY KEY,
        citations JSONB NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      `
    }).catch(err => console.error("Error creating paper_citations table:", err));
    
    console.log("Cache tables created");
  }
}

// Run cache initialization
initCacheTables().catch(console.error);