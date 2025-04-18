// semanticCitations.js
import axios from "axios";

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
  return {
    paperId: ref.citedPaper?.paperId || "Unknown",
    title: ref.citedPaper?.title || "Unknown",
    authors: ref.citedPaper?.authors?.map(a => a.name).join(", ") || "Unknown",
    year: ref.citedPaper?.year || "Unknown"
  };
}

async function fetchReferencesForPaper(paperId, options = {}) {
  const {
    offset = 0,
    limit = 20,
    fields = "citedPaper.paperId,citedPaper.title,citedPaper.authors,citedPaper.year"
  } = options;

  const baseUrl = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/references`;
  let currentOffset = offset;
  let allReferences = [];

  while (true) {
    const url = `${baseUrl}?offset=${currentOffset}&limit=${limit}&fields=${fields}`;
    try {
      console.log(`Fetching citations for ${paperId} at offset ${currentOffset}`);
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
  console.log(`Fetched ${count} references for ${paperId}`);
  return count > 0 ? allReferences.map(formatReference) : [];
}

export async function SemanticCitationsByTitle(title, options = {}) {
  const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(title)}&fields=paperId,title`;
  try {
    console.log(`Searching for paper with title: ${title}`);
    const { data } = await fetchWithBackoff(searchUrl);
    const match = data?.data?.[0];

    if (!match) {
      console.warn(`No paper found for title: ${title}`);
      return [];
    }

    console.log(`Found paperId: ${match.paperId} for title: ${title}`);
    return await fetchReferencesForPaper(match.paperId, options);
  } catch (err) {
    console.error(`Error searching by title "${title}": ${err.message}`);
    return [];
  }
}

export async function SemanticCitations(paperId, options = {}) {
  let cleanId = paperId;

  if (cleanId.startsWith("http")) {
    cleanId = cleanId.match(/abs\/(\S+)/)?.[1] || cleanId;
  }
  if (cleanId.toUpperCase().startsWith("ARXIV:")) {
    cleanId = cleanId.substring(6);
  }

  const isArxiv = /^(\d{4}\.\d{4,5}(v\d+)?|[a-z-]+\/\d{7}(v\d+)?)$/i.test(cleanId);

  if (isArxiv) {
    try {
      const idWithoutVersion = cleanId.replace(/v\d+$/, "");
      console.log(`Fetching references for ARXIV:${idWithoutVersion}`);
      return await fetchReferencesForPaper(`ARXIV:${idWithoutVersion}`, options);
    } catch (err) {
      console.error(`ARXIV fallback error: ${err.message}`);
      return [];
    }
  } else {
    return await SemanticCitationsByTitle(paperId, options);
  }
}
