import axios from "axios";

// Helper function for exponential backoff when rate-limited.
export async function fetchWithBackoff(url, retries = 5, delay = 1000) {
  try {
    return await axios.get(url);
  } catch (error) {
    if (error.response && error.response.status === 429 && retries > 0) {
      console.warn(`Rate limited. Retrying in ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return fetchWithBackoff(url, retries - 1, delay * 2);
    }
    throw error;
  }
}

/**
 * @param {string} paperId - The arXiv ID or full URL (e.g. "http://arxiv.org/abs/2502.11312v1")
 * @param {Object} options - Options for fetching references.
 * @param {number} [options.offset=0] - Starting offset for pagination.
 * @param {number} [options.limit=100] - Maximum number of results per page.
 * @param {string} [options.fields="citedPaper.paperId,citedPaper.title,citedPaper.authors,citedPaper.year"]
 * @returns {Promise<Array>} - An array of formatted reference objects.
 */
async function fetchReferencesForPaper(paperId, options = {}) {
  const { offset = 0, limit = 100, fields = "citedPaper.paperId,citedPaper.title,citedPaper.authors,citedPaper.year" } = options;
  const baseUrl = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/references`;
  let currentOffset = offset;
  let allReferences = [];
  let hasMore = true;

  while (hasMore) {
    const url = `${baseUrl}?offset=${currentOffset}&limit=${limit}&fields=${fields}`;
    try {
      console.log(`Fetching citations for paper ${paperId} with offset ${currentOffset}...`);
      const response = await fetchWithBackoff(url);
      console.log(`Response for paper ${paperId} at offset ${currentOffset}:`, response.data);
      const { data, next } = response.data;
      if (Array.isArray(data)) {
        allReferences = allReferences.concat(data);
        if (next !== undefined) {
          currentOffset = next;
        } else {
          hasMore = false;
        }
      } else {
        hasMore = false;
      }
    } catch (error) {
      // Enhanced error handling
      if (error.response && error.response.status === 404) {
        console.error(`Paper not found (404) for ID ${paperId}. The paper may not exist in Semantic Scholar's database.`);
      } else {
        console.error(`Error fetching citations for paper ${paperId} at offset ${currentOffset}:`, error.message);
      }
      hasMore = false;
    }
  }

  if (allReferences.length > 0) {
    console.log(`Successfully fetched ${allReferences.length} references for paper ${paperId}.`);
    return allReferences.map(ref => ({
      paperId: ref.citedPaper?.paperId || "Unknown",
      title: ref.citedPaper?.title || "Unknown",
      authors: ref.citedPaper?.authors ? ref.citedPaper.authors.map(a => a.name).join(", ") : "Unknown",
      year: ref.citedPaper?.year || "Unknown"
    }));
  } else {
    console.log(`No references found for paper ${paperId}.`);
    return [];
  }
}

/**
 * @param {string} title - The title of the paper.
 * @param {Object} options - Options to pass to fetchReferencesForPaper.
 * @returns {Promise<Array>} - An array of formatted reference objects.
 */
export async function SemanticCitationsByTitle(title, options = {}) {
  const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(title)}&fields=paperId,title`;
  try {
    console.log(`Searching for paper with title "${title}"...`);
    const searchResponse = await fetchWithBackoff(searchUrl);
    const searchData = searchResponse.data;
    if (searchData.total > 0 && searchData.data.length > 0) {
      const paperId = searchData.data[0].paperId;
      console.log(`Found paperId: ${paperId} for title "${title}". Fetching references...`);
      return await fetchReferencesForPaper(paperId, options);
    } else {
      console.warn(`No paper found for title "${title}".`);
      return [];
    }
  } catch (error) {
    console.error(`Error searching for paper by title "${title}":`, error.message);
    return [];
  }
}

/**
 * @param {string} paperId - The arXiv ID (e.g., "2502.11312v1") or full URL.
 * @param {Object} options - Options for fetching references.
 * @returns {Promise<Array>} - An array of reference objects.
 */
export async function SemanticCitations(paperId, options = {}) {
  // Use paperId as the input.
  let cleanId = paperId;
  if (cleanId.startsWith("http")) {
    let match = cleanId.match(/abs\/(\d{4}\.\d{4,5}(v\d+)?)/);
    if (!match) {
      match = cleanId.match(/abs\/([a-z-]+\/\d{7}(v\d+)?)/i);
    }
    if (match) {
      cleanId = match[1];
    }
  }
  if (cleanId.startsWith("ARXIV:")) {
    cleanId = cleanId.substring(6);
  }
  
  // Updated regex to support both new and old style arXiv IDs:
  const arxivIdRegex = /^(\d{4}\.\d{4,5}(v\d+)?|[a-z-]+\/\d{7}(v\d+)?)$/i;
  if (arxivIdRegex.test(cleanId)) {
    try {
      console.log(`Paper ID "${paperId}" is recognized as an arXiv ID. Fetching references using paper id ${cleanId}.`);
      // Try to fetch without the version number first (better compatibility)
      const idWithoutVersion = cleanId.replace(/v\d+$/, "");
      console.log(`Attempting to fetch with ID without version: ARXIV:${idWithoutVersion}`);
      return await fetchReferencesForPaper(`ARXIV:${idWithoutVersion}`, options);
    } catch (error) {
      console.error(`Error fetching citations for ARXIV:${cleanId}:`, error.message);
      console.log(`Falling back to search by title...`);
      return [];
    }
  } else {
    console.log(`Paper ID "${paperId}" is not recognized as an arXiv ID. Searching by title.`);
    return await SemanticCitationsByTitle(paperId, options);
  }
}
