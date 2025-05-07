// semanticCitations.js
import axios from "axios";
import { 
  normalizePaperId,
  getCitationRelationshipsFromCache,
  saveCitationRelationshipsToCache,
  getPaperMetadataFromCache,
  savePaperMetadataToCache
} from "./paperMetadataCache";

// 📦 Safe wrapper for exponential backoff and JSON sanity check
export async function fetchWithBackoff(url, retries = 5, delay = 1000) {
  try {
    const response = await axios.get(url);
    return response;
  } catch (error) {
    const status = error?.response?.status;
    if (status === 429 && retries > 0) {
      console.warn(`Rate limited. Retrying in ${delay}ms...`);
      await new Promise(res => setTimeout(res, delay));
      return fetchWithBackoff(url, retries - 1, delay * 2);
    }
    throw error;
  }
}

function formatReference(ref) {
  const paperId = ref.citedPaper?.paperId || "Unknown";
  const isArxivId = /^\d{4}\.\d{4,5}(v\d+)?$/.test(paperId) || 
                   /^[a-z-]+\/\d{7}(v\d+)?$/.test(paperId);
  
  // Format authors as a comma-separated string
  const authorsString = ref.citedPaper?.authors?.map(a => a.name).join(", ") || "";
  
  // Format year if available
  let formattedYear = ref.citedPaper?.year || "";
  if (formattedYear && !isNaN(parseInt(formattedYear))) {
    try {
      const date = new Date(formattedYear, 0); // Default to January of the year
      formattedYear = date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
    } catch (e) {
      console.warn(`Could not format year: ${formattedYear}`);
    }
  }
  
  // Determine the ID and URL
  let idValue = isArxivId ? `http://arxiv.org/abs/${paperId}` : 
               (ref.citedPaper?.doi ? `https://doi.org/${ref.citedPaper.doi}` : paperId);
  
  return {
    id: idValue,
    doi: idValue,
    title: ref.citedPaper?.title || (isArxivId ? `arXiv Paper ${paperId}` : "Unknown Reference"),
    authors: authorsString,
    year: formattedYear,
    abstract: ref.citedPaper?.abstract || "No abstract available",
    venue: ref.citedPaper?.venue || "",
    citations: "[]", // Empty array as a string to match the required format
    url: ref.citedPaper?.url || (isArxivId ? `https://arxiv.org/abs/${paperId}` : "#")
  };
}

async function fetchReferencesForPaper(paperId, options = {}) {
  const {
    offset = 0,
    limit = 20,
    fields = "citedPaper.paperId,citedPaper.title,citedPaper.authors,citedPaper.year,citedPaper.abstract,citedPaper.venue,citedPaper.citationCount,citedPaper.url,citedPaper.doi"
  } = options;

  // Check cache first
  const normalizedId = normalizePaperId(paperId);
  const cachedCitations = await getCitationRelationshipsFromCache(normalizedId);
  
  if (cachedCitations) {
    console.log(`✅ Using cached citations for ${normalizedId} (${cachedCitations.length} items)`);
    
    // Ensure cached citations match the required format
    const formattedCachedCitations = cachedCitations.map(citation => {
      // If the citation already has the required format, return it as is
      if (typeof citation.authors === 'string' && citation.citations === "[]") {
        return citation;
      }
      
      // Otherwise, format it to match the required structure
      const isArxivId = citation.paperId && (/^\d{4}\.\d{4,5}(v\d+)?$/.test(citation.paperId) || 
                       /^[a-z-]+\/\d{7}(v\d+)?$/.test(citation.paperId));
      
      // Format authors as a string if it's an array
      const authorsString = Array.isArray(citation.authors) 
        ? citation.authors.join(", ") 
        : (citation.authors || "");
      
      // Format year if needed
      let formattedYear = citation.year || "";
      if (formattedYear && !isNaN(parseInt(formattedYear)) && !formattedYear.includes(",")) {
        try {
          const date = new Date(formattedYear, 0);
          formattedYear = date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
        } catch (e) {
          console.warn(`Could not format year: ${formattedYear}`);
        }
      }
      
      // Determine the ID and URL
      let idValue = citation.id || (isArxivId ? `http://arxiv.org/abs/${citation.paperId}` : 
                  (citation.doi ? `https://doi.org/${citation.doi}` : citation.paperId || ""));
      
      return {
        id: idValue,
        doi: idValue,
        title: citation.title || "Unknown Reference",
        authors: authorsString,
        year: formattedYear,
        abstract: citation.abstract || "No abstract available",
        venue: citation.venue || "",
        citations: "[]", // Empty array as a string to match the required format
        url: citation.url || (isArxivId && citation.paperId ? `https://arxiv.org/abs/${citation.paperId}` : "#")
      };
    });
    
    return formattedCachedCitations;
  }

  // If not in cache, fetch from Semantic Scholar
  const baseUrl = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/references`;
  let currentOffset = offset;
  let allReferences = [];

  while (true) {
    const url = `${baseUrl}?offset=${currentOffset}&limit=${limit}&fields=${fields}`;
    try {
      console.log(`🌐 Fetching citations for ${paperId} at offset ${currentOffset}`);
      const { data } = await fetchWithBackoff(url);

      if (!Array.isArray(data?.data)) break;

      allReferences.push(...data.data);

      if (data.next !== undefined) {
        currentOffset = data.next;
      } else {
        break;
      }
    } catch (err) {
      const status = err?.response?.status;
      const msg = status === 404
        ? `Paper not found (404) for ID ${paperId}`
        : `Error fetching citations: ${err.message}`;
      console.error(msg);
      break;
    }
  }

  const count = allReferences.length;
  console.log(`📊 Fetched ${count} references for ${paperId}`);
  
  if (count > 0) {
    const formattedRefs = allReferences.map(formatReference);
    
    // Save to cache
    await saveCitationRelationshipsToCache(normalizedId, formattedRefs);
    
    return formattedRefs;
  }
  
  return [];
}

export async function SemanticCitationsByTitle(title, options = {}) {
  // Search for paper by title to get its ID
  const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(title)}&fields=paperId,title,abstract,authors,year,url`;
  
  try {
    const { data } = await fetchWithBackoff(searchUrl);
    const match = data?.data?.find(p => p.title?.toLowerCase() === title.toLowerCase());
    
    let paperId = match?.paperId;
    let metadata = null;
    
    if (match) {
      metadata = {
        id: match.paperId,
        doi: match.doi || match.paperId,
        year: match.year,
        title: match.title,
        authors: match.authors?.map(a => a.name).join(", "),
        abstract: match.abstract,
        citations: "[]"
      };
    }

    // If no match found, try semantic scholar API directly
    if (!paperId) {
      console.log(`⚠️ No exact match found for title: ${title}`);
      return [];
    }

    // Always log the cleaned citation ID
    const normalizedId = normalizePaperId(paperId);
    console.log(`🔑 Using citation ID: ${normalizedId}`);
    
    // Save metadata to cache
    await savePaperMetadataToCache(normalizedId, metadata);
    
    // Check cache for citations
    const cachedCitations = await getCitationRelationshipsFromCache(normalizedId);
    if (cachedCitations) {
      return cachedCitations;
    }

    // Fetch references from Semantic Scholar
    console.log(`🌐 Fetching references for paper: ${paperId}`);
    const references = await fetchReferencesForPaper(paperId, options);
    
    if (references?.length > 0) {
      await saveCitationRelationshipsToCache(normalizedId, references);
      return references;
    }

    return [];
  } catch (err) {
    console.error(`❌ Error fetching references: ${err.message}`);
    return [];
  }
}

export async function SemanticCitations(paperId, options = {}) {
  if (!paperId) {
    console.error("❌ No paper ID provided to SemanticCitations");
    return [];
  }

  const normalizedId = normalizePaperId(paperId);
  console.log(`🔑 Using citation ID: ${normalizedId}`);

  try {
    // Fetch citations from Semantic Scholar
    const references = await fetchReferencesForPaper(normalizedId, options);
    
    if (references?.length > 0) {
      await saveCitationRelationshipsToCache(normalizedId, references);
      return references;
    }

    return [];
  } catch (err) {
    console.error(`❌ Error fetching references: ${err.message}`);
    return [];
  }
}
