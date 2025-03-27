import axios from "axios";

// Helper function for exponential backoff when rate-limited.
async function fetchWithBackoff(url, retries = 5, delay = 1000) {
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
 * Fetch references for a paper given its Semantic Scholar paper ID.
 *
 * @param {string} paperId - The Semantic Scholar paper identifier (e.g. "ARXIV:2106.15928" or a S2 paper ID)
 * @param {Object} options - Options for fetching references.
 * @param {number} [options.offset=0] - Starting offset for pagination.
 * @param {number} [options.limit=100] - Maximum number of results per page (max 1000).
 * @param {string} [options.fields="citedPaper.paperId,citedPaper.title,citedPaper.authors,citedPaper.year"]
 *   - Comma-separated list of fields to include for each cited paper.
 * @returns {Promise<Array>} - An array of formatted reference objects.
 */
async function fetchReferencesForPaper(paperId, options = {}) {
  const {
    offset = 0,
    limit = 100,
    fields = "citedPaper.paperId,citedPaper.title,citedPaper.authors,citedPaper.year"
  } = options;
  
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

      // Expecting { data: [...], offset: <number>, next: <number> (if more data) }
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
      console.error(`Error fetching citations for paper ${paperId} at offset ${currentOffset}:`, error.message);
      hasMore = false;
    }
  }

  if (allReferences.length > 0) {
    console.log(`Successfully fetched ${allReferences.length} references for paper ${paperId}.`);
    // Map raw data into a simplified structure.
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
 * Search Semantic Scholar by paper title and then fetch its references.
 *
 * @param {string} title - The title of the paper.
 * @param {Object} options - Options to pass to fetchReferencesForPaper.
 * @returns {Promise<Array>} - An array of formatted reference objects.
 */
export async function SemanticCitationsByTitle(title, options = {}) {
  // Use the Semantic Scholar search endpoint.
  const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(title)}&fields=paperId,title`;
  try {
    console.log(`Searching for paper with title "${title}"...`);
    const searchResponse = await fetchWithBackoff(searchUrl);
    const searchData = searchResponse.data;
    if (searchData.total > 0 && searchData.data.length > 0) {
      // Assume the first result is the desired paper.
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
 * Fetch the citation references for a paper using either its arXiv ID or its title.
 *
 * If the input matches an arXiv ID format (e.g., "2007.07710v1"), it will be used with the ARXIV prefix.
 * Otherwise, the input is assumed to be a title and SemanticCitationsByTitle is used.
 *
 * @param {string} input - The arXiv ID (e.g., "2007.07710v1") or paper title.
 * @param {Object} options - Options for fetching references.
 * @returns {Promise<Array>} - An array of reference objects.
 */
export async function SemanticCitations(input, options = {}) {
  // Rough regex for an arXiv ID: e.g., "2007.07710v1" or "2106.15928"
  const arxivIdRegex = /^\d{4}\.\d{4,5}(v\d+)?$/;
  if (arxivIdRegex.test(input)) {
    // Input is an arXiv ID. Prepend "ARXIV:" as required.
    const paperId = `ARXIV:${input}`;
    console.log(`Input "${input}" is recognized as an arXiv ID. Fetching references using paper id ${paperId}.`);
    return await fetchReferencesForPaper(paperId, options);
  } else {
    // Otherwise, assume the input is a paper title.
    console.log(`Input "${input}" is not recognized as an arXiv ID. Searching by title.`);
    return await SemanticCitationsByTitle(input, options);
  }
}
