import axios from 'axios';
import xml2js from 'xml2js';

// PubMed E-utilities API - Free medical/biomedical search
const PUBMED_BASE_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';

/**
 * Normalize text fields produced by xml2js. PubMed uses structured objects for
 * titles containing inline markup (for example CO₂/subscript tags), which would
 * otherwise render as "[object Object]".
 */
export function normalizePubMedText(value) {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value).replace(/\s+/g, ' ').trim();
  }
  if (Array.isArray(value)) {
    return value.map(normalizePubMedText).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  }
  if (typeof value === 'object') {
    if (value._ != null) return normalizePubMedText(value._);
    if (value['#text'] != null) return normalizePubMedText(value['#text']);

    return Object.entries(value)
      .filter(([key]) => key !== '$')
      .map(([, nestedValue]) => normalizePubMedText(nestedValue))
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return '';
}

// Helper function to clean and format PubMed data
function formatPubMedArticle(article) {
  if (!article) return null;
  
  const medlineCitation = article.MedlineCitation;
  const articleData = medlineCitation?.Article;
  const pmid = medlineCitation?.PMID?._;
  
  if (!articleData || !pmid) return null;
  
  // PubMed titles with inline XML markup are parsed as objects by xml2js.
  const title = normalizePubMedText(articleData.ArticleTitle) || 'Untitled';
  
  // Extract authors
  const authorList = articleData.AuthorList?.Author || [];
  const authors = Array.isArray(authorList) ? authorList.map(author => {
    const lastName = author.LastName || '';
    const firstName = author.ForeName || '';
    const initials = author.Initials || '';
    return `${lastName}${firstName ? ', ' + firstName : ''}${initials ? ' ' + initials : ''}`.trim();
  }) : [];
  
  // Extract abstract - ensure it's always a string
  const abstractText = articleData.Abstract?.AbstractText;
  let abstract = '';
  if (abstractText) {
    if (Array.isArray(abstractText)) {
      abstract = abstractText.map(section => {
        if (typeof section === 'string') return section;
        if (section._) return section._;
        if (section.Label) return `${section.Label}: ${section._ || ''}`;
        return '';
      }).join(' ');
    } else if (typeof abstractText === 'string') {
      abstract = abstractText;
    } else if (abstractText._) {
      abstract = abstractText._;
    }
  }
  
  // Ensure abstract is always a string
  if (typeof abstract !== 'string') {
    abstract = String(abstract || '');
  }
  
  // Extract journal info
  const journal = articleData.Journal;
  const journalTitle = normalizePubMedText(journal?.Title);
  const journalIssue = journal?.JournalIssue;
  const pubDate = journalIssue?.PubDate;
  
  // Extract publication year
  let year = null;
  if (pubDate?.Year) {
    year = parseInt(pubDate.Year);
  } else if (pubDate?.MedlineDate) {
    const medlineDate = pubDate.MedlineDate;
    const yearMatch = medlineDate.match(/(\d{4})/);
    if (yearMatch) year = parseInt(yearMatch[1]);
  }
  
  // Extract MeSH terms
  const meshHeadings = medlineCitation?.MeshHeadingList?.MeshHeading || [];
  const meshTerms = Array.isArray(meshHeadings) ? meshHeadings.map(heading => {
    const descriptor = heading.DescriptorName;
    return descriptor?._ || descriptor;
  }).filter(Boolean) : [];
  
  // Extract keywords
  const keywordList = articleData.KeywordList?.Keyword || [];
  const keywords = Array.isArray(keywordList) ? keywordList.map(keyword => keyword._ || keyword).filter(Boolean) : [];
  
  // Extract DOI
  const elocationIds = articleData.ELocationID || [];
  const doi = Array.isArray(elocationIds) ? elocationIds.find(id => id.EIdType === 'doi')?._ : null;

  const issnField = journal?.ISSN;
  const issnValues = (Array.isArray(issnField) ? issnField : issnField ? [issnField] : [])
    .map((item) => (typeof item === 'string' ? item : item?._))
    .filter(Boolean);
  const issnLinking = medlineCitation?.MedlineJournalInfo?.ISSNLinking;
  if (issnLinking) {
    issnValues.push(typeof issnLinking === 'string' ? issnLinking : issnLinking._);
  }
  
  // Extract PMID
  const pmidUrl = `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
  
  return {
    id: `pubmed_${pmid}`,
    pmid: pmid,
    title: title,
    authors: authors,
    abstract: abstract,
    year: year,
    doi: doi,
    url: pmidUrl,
    source: 'pubmed',
    journal: journalTitle,
    venue: journalTitle || 'Unknown',
    issn: issnValues[0] || null,
    issnList: issnValues,
    meshTerms: meshTerms,
    keywords: keywords,
    citationCount: 0, // PubMed doesn't provide citation counts directly
    relevanceScore: 0 // Will be calculated later
  };
}

// Helper function to calculate relevance score
function calculateRelevanceScore(paper, query) {
  const queryTerms = query.toLowerCase().split(/\s+/);
  
  // Ensure title is a string before calling toLowerCase()
  const title = typeof paper.title === 'string' ? paper.title : String(paper.title || '');
  const titleLower = title.toLowerCase();
  
  // Ensure abstract is a string before calling toLowerCase()
  const abstract = typeof paper.abstract === 'string' ? paper.abstract : String(paper.abstract || '');
  const abstractLower = abstract.toLowerCase();
  
  // Ensure arrays are properly handled
  const meshTerms = Array.isArray(paper.meshTerms) ? paper.meshTerms.join(' ') : String(paper.meshTerms || '');
  const meshTermsLower = meshTerms.toLowerCase();
  
  const keywords = Array.isArray(paper.keywords) ? paper.keywords.join(' ') : String(paper.keywords || '');
  const keywordsLower = keywords.toLowerCase();
  
  let score = 0;
  
  // Title matches (highest weight)
  queryTerms.forEach(term => {
    if (titleLower.includes(term)) score += 5;
    if (abstractLower.includes(term)) score += 2;
    if (meshTermsLower.includes(term)) score += 3;
    if (keywordsLower.includes(term)) score += 2;
  });
  
  // Recent papers bonus
  const currentYear = new Date().getFullYear();
  const yearDiff = currentYear - (paper.year || 0);
  if (yearDiff <= 3) score += 2;
  else if (yearDiff <= 5) score += 1;
  
  // MeSH terms bonus (indicates medical relevance)
  if (paper.meshTerms && paper.meshTerms.length > 0) score += 1;
  
  return score;
}

// Main search function
export async function searchPubMed(query, options = {}) {
  const {
    maxResults = 20,
    yearRange = null,
    articleType = null,
    language = 'english'
  } = options;
  
  try {
    console.log(`🔍 PubMed search: "${query}"`);
    
    // Build search query with filters
    let searchQuery = query;
    
    // Add year range filter
    if (yearRange && yearRange.min && yearRange.max) {
      searchQuery += ` AND (${yearRange.min}:${yearRange.max}[PDAT])`;
    }
    
    // Add article type filter
    if (articleType) {
      searchQuery += ` AND ${articleType}[PT]`;
    }
    
    // Add language filter
    if (language) {
      searchQuery += ` AND ${language}[LA]`;
    }
    
    // Step 1: Search for PMIDs
    const searchUrl = `${PUBMED_BASE_URL}/esearch.fcgi`;
    const searchParams = {
      db: 'pubmed',
      term: searchQuery,
      retmax: Math.min(maxResults, 10000), // PubMed max is 10,000
      retmode: 'json',
      sort: 'relevance'
    };
    
    console.log(`📡 PubMed search URL: ${searchUrl}`);
    console.log(`📋 Search params:`, searchParams);
    
    const searchResponse = await axios.get(searchUrl, { 
      params: searchParams,
      timeout: 15000
    });
    
    const searchData = searchResponse.data;
    
    if (!searchData.esearchresult || !searchData.esearchresult.idlist) {
      console.log('❌ No results from PubMed search');
      return [];
    }
    
    const pmids = searchData.esearchresult.idlist;
    console.log(`✅ PubMed found ${pmids.length} PMIDs`);
    
    if (pmids.length === 0) return [];
    
    // Step 2: Fetch detailed article data
    const fetchUrl = `${PUBMED_BASE_URL}/efetch.fcgi`;
    const fetchParams = {
      db: 'pubmed',
      id: pmids.slice(0, maxResults).join(','), // Limit to requested maxResults
      retmode: 'xml',
      rettype: 'abstract'
    };
    
    console.log(`📡 PubMed fetch URL: ${fetchUrl}`);
    console.log(`📋 Fetch params:`, { ...fetchParams, id: `${pmids.length} PMIDs` });
    
    const fetchResponse = await axios.get(fetchUrl, { 
      params: fetchParams,
      timeout: 20000
    });
    
    // Parse XML response
    const parser = new xml2js.Parser({ 
      explicitArray: false,
      mergeAttrs: true,
      explicitRoot: false
    });
    
    const parsedData = await parser.parseStringPromise(fetchResponse.data);
    
    console.log('🔍 PubMed XML structure:', Object.keys(parsedData || {}));
    
    // Handle different XML structures
    let articles = [];
    if (parsedData.PubmedArticleSet && parsedData.PubmedArticleSet.PubmedArticle) {
      articles = Array.isArray(parsedData.PubmedArticleSet.PubmedArticle) 
        ? parsedData.PubmedArticleSet.PubmedArticle 
        : [parsedData.PubmedArticleSet.PubmedArticle];
    } else if (parsedData.PubmedArticle) {
      articles = Array.isArray(parsedData.PubmedArticle) 
        ? parsedData.PubmedArticle 
        : [parsedData.PubmedArticle];
    } else {
      console.log('❌ No articles in PubMed response');
      console.log('📋 Available keys:', Object.keys(parsedData || {}));
      return [];
    }
    
    console.log(`📊 PubMed parsed ${articles.length} articles`);
    
    // Format results
    const formattedResults = articles
      .map(formatPubMedArticle)
      .filter(Boolean) // Remove null results
      .map(paper => ({
        ...paper,
        relevanceScore: calculateRelevanceScore(paper, query)
      }));
    
    // Sort by relevance score
    formattedResults.sort((a, b) => b.relevanceScore - a.relevanceScore);
    
    console.log(`✅ PubMed results processed: ${formattedResults.length} papers`);
    return formattedResults;
    
  } catch (error) {
    console.error('❌ PubMed search error:', error.message);
    
    if (error.code === 'ECONNABORTED') {
      console.log('⏰ PubMed request timeout, skipping this source');
    } else {
      console.log('🔧 PubMed error details:', error.response?.data || error.message);
    }
    
    return [];
  }
}

// Advanced search with MeSH terms
export async function searchPubMedAdvanced(query, options = {}) {
  const {
    maxResults = 20,
    yearRange = null,
    articleType = null,
    language = 'english',
    meshTerms = [],
    journal = null,
    author = null
  } = options;
  
  try {
    console.log(`🔍 PubMed advanced search: "${query}"`);
    
    // Build complex search query
    let searchQuery = query;
    
    // Add MeSH terms
    if (meshTerms.length > 0) {
      const meshQuery = meshTerms.map(term => `"${term}"[MeSH Terms]`).join(' OR ');
      searchQuery += ` AND (${meshQuery})`;
    }
    
    // Add journal filter
    if (journal) {
      searchQuery += ` AND "${journal}"[Journal]`;
    }
    
    // Add author filter
    if (author) {
      searchQuery += ` AND "${author}"[Author]`;
    }
    
    // Add year range
    if (yearRange && yearRange.min && yearRange.max) {
      searchQuery += ` AND (${yearRange.min}:${yearRange.max}[PDAT])`;
    }
    
    // Add article type
    if (articleType) {
      searchQuery += ` AND ${articleType}[PT]`;
    }
    
    // Add language
    if (language) {
      searchQuery += ` AND ${language}[LA]`;
    }
    
    console.log(`📋 Advanced PubMed query: ${searchQuery}`);
    
    // Use the same search process as regular search
    return await searchPubMed(searchQuery, { maxResults, yearRange, articleType, language });
    
  } catch (error) {
    console.error('❌ PubMed advanced search error:', error.message);
    return [];
  }
}

// Get article details by PMID
export async function getPubMedArticle(pmid) {
  try {
    console.log(`🔍 Fetching PubMed article: ${pmid}`);
    
    const fetchUrl = `${PUBMED_BASE_URL}/efetch.fcgi`;
    const fetchParams = {
      db: 'pubmed',
      id: pmid,
      retmode: 'xml',
      rettype: 'abstract'
    };
    
    const fetchResponse = await axios.get(fetchUrl, { 
      params: fetchParams,
      timeout: 10000
    });
    
    // Parse XML response
    const parser = new xml2js.Parser({ 
      explicitArray: false,
      mergeAttrs: true,
      explicitRoot: false
    });
    
    const parsedData = await parser.parseStringPromise(fetchResponse.data);
    
    if (!parsedData.PubmedArticleSet || !parsedData.PubmedArticleSet.PubmedArticle) {
      return null;
    }
    
    const article = parsedData.PubmedArticleSet.PubmedArticle;
    const formatted = formatPubMedArticle(article);
    
    if (formatted) {
      formatted.relevanceScore = 0; // Single article, no relevance calculation needed
    }
    
    return formatted;
    
  } catch (error) {
    console.error('❌ PubMed article fetch error:', error.message);
    return null;
  }
}

// Get related articles by PMID
export async function getPubMedRelated(pmid, maxResults = 10) {
  try {
    console.log(`🔍 Fetching PubMed related articles for: ${pmid}`);
    
    const relatedUrl = `${PUBMED_BASE_URL}/elink.fcgi`;
    const relatedParams = {
      dbfrom: 'pubmed',
      db: 'pubmed',
      id: pmid,
      linkname: 'pubmed_pubmed_citedin',
      retmode: 'json'
    };
    
    const relatedResponse = await axios.get(relatedUrl, { 
      params: relatedParams,
      timeout: 10000
    });
    
    const relatedData = relatedResponse.data;
    
    if (!relatedData.elinkresult || !relatedData.elinkresult[0] || !relatedData.elinkresult[0].linksetdbs) {
      return [];
    }
    
    const linksetdbs = relatedData.elinkresult[0].linksetdbs[0];
    if (!linksetdbs.linksetdbs || !linksetdbs.linksetdbs[0] || !linksetdbs.linksetdbs[0].links) {
      return [];
    }
    
    const relatedPmids = linksetdbs.linksetdbs[0].links;
    console.log(`✅ Found ${relatedPmids.length} related PMIDs`);
    
    // Fetch details for related articles
    if (relatedPmids.length === 0) return [];
    
    const relatedArticles = await Promise.all(
      relatedPmids.slice(0, maxResults).map(pmid => getPubMedArticle(pmid))
    );
    
    return relatedArticles.filter(Boolean);
    
  } catch (error) {
    console.error('❌ PubMed related articles error:', error.message);
    return [];
  }
}