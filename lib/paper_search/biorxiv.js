import axios from 'axios';

// BioRxiv API - Free life sciences preprints
const BIORXIV_BASE_URL = 'https://api.biorxiv.org';

// Helper function to format BioRxiv data
function formatBioRxivArticle(article) {
  if (!article) return null;
  
  const {
    doi,
    title,
    authors,
    abstract,
    published,
    category,
    jats_abstract,
    license
  } = article;
  
  // Extract year from published date
  let year = null;
  if (published) {
    const date = new Date(published);
    if (!isNaN(date.getTime())) {
      year = date.getFullYear();
    }
  }
  
  // Clean abstract (remove HTML tags if present)
  let cleanAbstract = abstract || '';
  if (jats_abstract) {
    cleanAbstract = jats_abstract.replace(/<[^>]*>/g, '').trim();
  }
  
  // Format authors
  const authorList = Array.isArray(authors) ? authors : [authors].filter(Boolean);
  
  // Create URL
  const url = doi ? `https://www.biorxiv.org/content/${doi}` : null;
  const publishedValue = typeof published === 'string' ? published : '';
  const journalDoi = publishedValue.startsWith('10.') ? publishedValue : null;
  
  return {
    id: doi || `biorxiv_${Math.random().toString(36).substr(2, 9)}`,
    doi: doi,
    journalDoi,
    title: title || 'Untitled',
    authors: authorList,
    abstract: cleanAbstract,
    year: year,
    url: url,
    source: 'biorxiv',
    category: category,
    published: published,
    license: license,
    citationCount: 0, // BioRxiv doesn't provide citation counts
    relevanceScore: 0 // Will be calculated later
  };
}

// Helper function to calculate relevance score
function calculateRelevanceScore(paper, query) {
  const queryTerms = query.toLowerCase().split(/\s+/);
  const title = (paper.title || '').toLowerCase();
  const abstract = (paper.abstract || '').toLowerCase();
  const category = (paper.category || '').toLowerCase();
  
  let score = 0;
  
  // Title matches (highest weight)
  queryTerms.forEach(term => {
    if (title.includes(term)) score += 5;
    if (abstract.includes(term)) score += 2;
    if (category.includes(term)) score += 1;
  });
  
  // Recent papers bonus (preprints are typically recent)
  const currentYear = new Date().getFullYear();
  const yearDiff = currentYear - (paper.year || 0);
  if (yearDiff <= 1) score += 3;
  else if (yearDiff <= 2) score += 2;
  else if (yearDiff <= 3) score += 1;
  
  // Category relevance bonus
  const lifeScienceCategories = [
    'bioinformatics', 'biophysics', 'cell biology', 'developmental biology',
    'ecology', 'evolutionary biology', 'genetics', 'genomics', 'immunology',
    'microbiology', 'molecular biology', 'neuroscience', 'pharmacology',
    'physiology', 'plant biology', 'synthetic biology', 'systems biology'
  ];
  
  if (lifeScienceCategories.some(cat => category.includes(cat))) {
    score += 1;
  }
  
  return score;
}

// Main search function
export async function searchBioRxiv(query, options = {}) {
  const {
    maxResults = 20,
    yearRange = null,
    category = null,
    server = 'biorxiv' // or 'medrxiv'
  } = options;
  
  try {
    console.log(`🔍 BioRxiv search: "${query}" (server: ${server})`);
    
    // Clean and optimize query for BioRxiv API
    const cleanQuery = query
      .replace(/^["']|["']$/g, '') // Remove surrounding quotes
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim();
    
    // Build search parameters
    const params = {
      q: cleanQuery,
      limit: Math.min(maxResults, 100), // BioRxiv max is 100
      format: 'json'
    };
    
    // Add year range filter
    if (yearRange && yearRange.min && yearRange.max) {
      params.from_date = `${yearRange.min}-01-01`;
      params.until_date = `${yearRange.max}-12-31`;
    }
    
    // Add category filter
    if (category) {
      params.category = category;
    }
    
    const url = `${BIORXIV_BASE_URL}/details/${server}`;
    
    console.log(`📡 BioRxiv URL: ${url}`);
    console.log(`📋 Params:`, params);
    
    const response = await axios.get(url, { 
      params,
      timeout: 15000,
      headers: {
        'User-Agent': 'Cicadus-Research-Platform/1.0'
      }
    });
    
    if (!response.data || !response.data.collection) {
      console.log('❌ No results from BioRxiv');
      return [];
    }
    
    let articles = response.data.collection;
    console.log(`✅ BioRxiv found ${articles.length} results`);
    
    // If no results, try a broader search with key terms only
    if (articles.length === 0) {
      console.log('🔄 No results found, trying broader search...');
      
      // Extract key terms from the query
      const keyTerms = cleanQuery
        .split(/\s+/)
        .filter(term => term.length > 3 && !['and', 'or', 'the', 'for', 'with', 'from', 'this', 'that'].includes(term.toLowerCase()))
        .slice(0, 3); // Take top 3 key terms
      
      if (keyTerms.length > 0) {
        const broaderQuery = keyTerms.join(' ');
        console.log(`🔍 Trying broader search: "${broaderQuery}"`);
        
        const broaderParams = {
          ...params,
          q: broaderQuery
        };
        
        try {
          const broaderResponse = await axios.get(url, { 
            params: broaderParams,
            timeout: 15000,
            headers: {
              'User-Agent': 'Cicadus-Research-Platform/1.0'
            }
          });
          
          if (broaderResponse.data && broaderResponse.data.collection) {
            articles = broaderResponse.data.collection;
            console.log(`✅ Broader BioRxiv search found ${articles.length} results`);
          }
        } catch (broaderError) {
          console.log('❌ Broader search also failed:', broaderError.message);
        }
      }
    }
    
    // Format results
    const formattedResults = articles
      .map(formatBioRxivArticle)
      .filter(Boolean) // Remove null results
      .map(paper => ({
        ...paper,
        relevanceScore: calculateRelevanceScore(paper, query),
        searchStrategy: 'biorxiv'
      }));
    
    // Sort by relevance score
    formattedResults.sort((a, b) => b.relevanceScore - a.relevanceScore);
    
    console.log(`📊 BioRxiv results processed: ${formattedResults.length} papers`);
    return formattedResults;
    
  } catch (error) {
    console.error('❌ BioRxiv search error:', error.message);
    
    if (error.code === 'ECONNABORTED') {
      console.log('⏰ BioRxiv request timeout, skipping this source');
    } else {
      console.log('🔧 BioRxiv error details:', error.response?.data || error.message);
    }
    
    return [];
  }
}

// Search both BioRxiv and MedRxiv
export async function searchPreprints(query, options = {}) {
  const {
    maxResults = 20,
    yearRange = null,
    category = null,
    includeMedRxiv = true
  } = options;
  
  try {
    console.log(`🔍 Preprint search: "${query}"`);
    
    // Clean query for preprint search
    const cleanQuery = query
      .replace(/^["']|["']$/g, '') // Remove surrounding quotes
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim();
    
    const searchPromises = [
      searchBioRxiv(cleanQuery, { 
        maxResults: Math.ceil(maxResults / (includeMedRxiv ? 2 : 1)), 
        yearRange, 
        category, 
        server: 'biorxiv' 
      })
    ];
    
    if (includeMedRxiv) {
      searchPromises.push(
        searchBioRxiv(cleanQuery, { 
          maxResults: Math.ceil(maxResults / 2), 
          yearRange, 
          category, 
          server: 'medrxiv' 
        })
      );
    }
    
    const results = await Promise.allSettled(searchPromises);
    
    // Combine results from both servers
    const allResults = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && result.value) {
        const serverName = index === 0 ? 'biorxiv' : 'medrxiv';
        const serverResults = result.value.map(paper => ({
          ...paper,
          source: serverName,
          searchStrategy: 'preprint_combined'
        }));
        allResults.push(...serverResults);
      }
    });
    
    // Sort by relevance score
    allResults.sort((a, b) => b.relevanceScore - a.relevanceScore);
    
    console.log(`✅ Preprint search found ${allResults.length} results`);
    return allResults.slice(0, maxResults);
    
  } catch (error) {
    console.error('❌ Preprint search error:', error.message);
    return [];
  }
}

// Get article details by DOI
export async function getBioRxivArticle(doi, server = 'biorxiv') {
  try {
    console.log(`🔍 Fetching BioRxiv article: ${doi}`);
    
    const url = `${BIORXIV_BASE_URL}/details/${server}/${doi}`;
    
    const response = await axios.get(url, {
      timeout: 10000,
      headers: {
        'User-Agent': 'Cicadus-Research-Platform/1.0'
      }
    });
    
    if (!response.data || !response.data.collection || response.data.collection.length === 0) {
      return null;
    }
    
    const article = response.data.collection[0];
    const formatted = formatBioRxivArticle(article);
    
    if (formatted) {
      formatted.relevanceScore = 0; // Single article, no relevance calculation needed
      formatted.source = server;
    }
    
    return formatted;
    
  } catch (error) {
    console.error('❌ BioRxiv article fetch error:', error.message);
    return null;
  }
}

// Get recent preprints by category
export async function getRecentPreprints(category = null, maxResults = 20) {
  try {
    console.log(`🔍 Fetching recent preprints (category: ${category || 'all'})`);
    
    const params = {
      limit: Math.min(maxResults, 100),
      format: 'json'
    };
    
    if (category) {
      params.category = category;
    }
    
    const url = `${BIORXIV_BASE_URL}/details/biorxiv`;
    
    const response = await axios.get(url, { 
      params,
      timeout: 15000,
      headers: {
        'User-Agent': 'Cicadus-Research-Platform/1.0'
      }
    });
    
    if (!response.data || !response.data.collection) {
      return [];
    }
    
    const articles = response.data.collection;
    console.log(`✅ Found ${articles.length} recent preprints`);
    
    // Format results
    const formattedResults = articles
      .map(formatBioRxivArticle)
      .filter(Boolean)
      .map(paper => ({
        ...paper,
        relevanceScore: 0, // Recent papers, no query-based relevance
        searchStrategy: 'recent_preprints'
      }));
    
    return formattedResults;
    
  } catch (error) {
    console.error('❌ Recent preprints error:', error.message);
    return [];
  }
}

// Get available categories
export async function getBioRxivCategories() {
  try {
    console.log('🔍 Fetching BioRxiv categories');
    
    const url = `${BIORXIV_BASE_URL}/details/biorxiv/categories`;
    
    const response = await axios.get(url, {
      timeout: 10000,
      headers: {
        'User-Agent': 'Cicadus-Research-Platform/1.0'
      }
    });
    
    if (!response.data || !response.data.categories) {
      return [];
    }
    
    return response.data.categories;
    
  } catch (error) {
    console.error('❌ BioRxiv categories error:', error.message);
    return [];
  }
}