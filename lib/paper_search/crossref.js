import axios from "axios";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Enhanced Crossref search with advanced filtering
export async function searchCrossrefAdvanced(query, options = {}) {
  const {
    maxResults = 20,
    yearRange = null,
    contentType = null, // journal-article, conference-paper, etc.
    subject = null,
    hasAbstract = true,
    sortBy = 'relevance',
    order = 'desc'
  } = options;

  const baseUrl = "https://api.crossref.org/works";
  console.log(`🔍 Crossref Advanced Search: "${query}"`, options);

  // Build filter string
  const filters = [];
  if (yearRange) {
    filters.push(`from-pub-date:${yearRange.start},until-pub-date:${yearRange.end}`);
  }
  if (contentType) {
    filters.push(`type:${contentType}`);
  }
  if (subject) {
    filters.push(`subject:${subject}`);
  }
  if (hasAbstract) {
    filters.push('has-abstract:true');
  }
  // Note: language filter is not available for this Crossref route

  const params = {
    query: query,
    rows: Math.min(maxResults, 1000), // Crossref max is 1000
    ...(filters.length > 0 && { 'filter': filters.join(',') }),
    'sort': sortBy,
    'order': order
  };

  try {
    const response = await axios.get(baseUrl, { 
      params,
      timeout: 10000, // 10 second timeout
      headers: {
        'User-Agent': 'Cicadus-Research/1.0 (https://cicadus.ai)'
      }
    });
    
    if (response.status === 200) {
      const data = response.data;
      const items = data.message?.items || [];
      
      console.log(`✅ Crossref found ${items.length} papers`);
      
      // Add source metadata and normalize format
      return items.map(item => ({
        ...item,
        source: 'crossref',
        searchStrategy: sortBy,
        searchOptions: options,
        // Normalize field names to match Semantic Scholar
        title: Array.isArray(item.title) ? item.title[0] : item.title,
        authors: item.author?.map(a => ({
          name: `${a.given || ''} ${a.family || ''}`.trim(),
          family: a.family,
          given: a.given
        })) || [],
        year: item['published-print']?.['date-parts']?.[0]?.[0] || 
              item['published-online']?.['date-parts']?.[0]?.[0] ||
              item['published-other']?.['date-parts']?.[0]?.[0],
        abstract: item.abstract || "No abstract available",
        doi: item.DOI,
        url: item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : ''),
        venue: item['container-title']?.[0] || item['publisher'] || 'Unknown',
        publisher: item['publisher'] || null,
        containerTitle: item['container-title']?.[0] || null,
        issn: item.ISSN?.[0] || null,
        issnList: item.ISSN || [],
        citationCount: item['is-referenced-by-count'] || 0
      }));
    }
    return [];
  } catch (error) {
    if (error.response) {
      if (error.response.status === 429) {
        console.error("Crossref rate limit exceeded:", error.message);
        await delay(2000);
        return await searchCrossrefAdvanced(query, options);
      } else if (error.response.status === 400) {
        console.error("Crossref bad request (400):", error.response.data);
        // Try with minimal parameters (no filters)
        console.log("🔄 Retrying with minimal parameters (no filters)...");
        const minimalOptions = {
          maxResults: Math.min(maxResults, 10),
          sortBy: 'relevance',
          order: 'desc'
        };
        return await searchCrossrefAdvanced(query, minimalOptions);
      } else {
        console.error(`Crossref API error ${error.response.status}:`, error.response.data);
      }
    } else {
      console.error("Crossref network error:", error.message);
    }
    return [];
  }
}

// Multiple search strategies for successive search
export async function searchCrossrefMultiStrategy(query, options = {}) {
  const strategies = [
    { ...options, sortBy: 'relevance', order: 'desc' },
    { ...options, sortBy: 'published', order: 'desc' },
    { ...options, sortBy: 'is-referenced-by-count', order: 'desc' }
  ];

  const allResults = [];
  
  for (const strategy of strategies) {
    try {
      const results = await searchCrossrefAdvanced(query, strategy);
      allResults.push(...results);
      
      // Small delay between requests to be respectful
      await delay(500);
    } catch (error) {
      console.error(`Error with Crossref strategy ${strategy.sortBy}:`, error.message);
    }
  }

  // Deduplicate and rank results
  return deduplicateAndRankResults(allResults);
}

// Legacy function for backward compatibility
export async function searchCrossref(topic) {
  console.log("Using legacy Crossref search, consider upgrading to searchCrossrefAdvanced");
  
  const baseUrl = "https://api.crossref.org/works";
  console.log("Searching CrossRef for: ", topic);
  const params = {
    query: topic,
    rows: 10
  };

  try {
    const response = await axios.get(baseUrl, { params });
    if (response.status === 200) {
      const data = response.data;
      return data.message.items;
    }
    return [];
  } catch (error) {
    console.error("Cross ref error:", error.message);
    return [];
  }
}

// Helper function to deduplicate and rank results
function deduplicateAndRankResults(results) {
  const seen = new Set();
  const unique = [];
  
  for (const paper of results) {
    const key = paper.DOI || paper.title;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(paper);
    }
  }
  
  // Sort by relevance score (citation count + recency)
  return unique.sort((a, b) => {
    const scoreA = calculateRelevanceScore(a);
    const scoreB = calculateRelevanceScore(b);
    return scoreB - scoreA;
  });
}

function calculateRelevanceScore(paper) {
  let score = 0;
  
  // Citation count (if available)
  if (paper.citationCount) {
    score += Math.log(paper.citationCount + 1) * 10;
  }
  
  // Recency bonus
  if (paper.year) {
    score += (paper.year - 2010) * 0.5;
  }
  
  // Has abstract bonus
  if (paper.abstract && paper.abstract !== "No abstract available") {
    score += 2;
  }
  
  return score;
}
