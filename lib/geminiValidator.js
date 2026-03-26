// Simplified Gemini validation service for citation relationship analysis
// Returns only essential data: relationship type, reason, title, url, author
// Optimized to prevent rate limits

import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  buildBatchPaperContext,
  buildSinglePaperContext,
} from "./relationshipPromptContext.js";

export class GeminiValidator {
  constructor(apiKey) {
    this.genAI = new GoogleGenerativeAI(apiKey);
    this.model = this.genAI.getGenerativeModel({ model: "gemini-2.5-flash-lite" });
  }

  /**
   * Process PDF text and extracted citations to get essential data
   * @param {string} pdfText - The full PDF text
   * @param {Array} citations - Array of extracted citation objects
   * @returns {Array} Array of enriched citations with: author, title, url, relationshipType, reason
   */
  async validateCitationsFromPDF(pdfText, citations) {
    console.log(`🚀 Processing ${citations.length} citations with intelligent batching and [1] pattern detection`);
    
    // First, detect and enhance citations with [1] pattern matching
    const enhancedCitations = this.enhanceCitationsWithPatterns(pdfText, citations);
    console.log(`🔍 Enhanced ${enhancedCitations.length} citations with pattern detection`);
    
    // Rate limit configuration - efficient batching
    const BATCH_CONFIG = {
      citationsPerBatch: 15, // Process 15 citations per batch for efficiency
      delayBetweenBatches: 5000, // 5 second delay between batches
      maxRetries: 3
    };
    
    const results = [];
    const startTime = Date.now();
    
    // Process citations in batches of 15
    for (let i = 0; i < enhancedCitations.length; i += BATCH_CONFIG.citationsPerBatch) {
      const batch = enhancedCitations.slice(i, i + BATCH_CONFIG.citationsPerBatch);
      const batchNumber = Math.floor(i / BATCH_CONFIG.citationsPerBatch) + 1;
      const totalBatches = Math.ceil(enhancedCitations.length / BATCH_CONFIG.citationsPerBatch);
      
      console.log(`📦 Processing batch ${batchNumber}/${totalBatches} (${batch.length} citations)`);
      
      try {
        const batchResults = await this.processBatchWithRetry(pdfText, batch, BATCH_CONFIG.maxRetries);
        results.push(...batchResults);
        
        // Progress update
        const completed = Math.min(i + BATCH_CONFIG.citationsPerBatch, enhancedCitations.length);
        const progress = Math.round((completed / enhancedCitations.length) * 100);
        const elapsed = Math.round((Date.now() - startTime) / 1000);
        console.log(`📊 Progress: ${completed}/${enhancedCitations.length} citations (${progress}%) completed in ${elapsed}s`);
        
        // Delay between batches to prevent rate limiting
        if (i + BATCH_CONFIG.citationsPerBatch < enhancedCitations.length) {
          console.log(`⏳ Waiting ${BATCH_CONFIG.delayBetweenBatches/1000}s before next batch...`);
          await new Promise(resolve => setTimeout(resolve, BATCH_CONFIG.delayBetweenBatches));
        }
        
      } catch (error) {
        console.error(`❌ Batch ${batchNumber} failed:`, error.message);
        
        // Fallback: Use basic data for failed citations
        const fallbackResults = batch.map(citation => this.createFallbackCitation(citation));
        results.push(...fallbackResults);
      }
    }
    
    const totalTime = Math.round((Date.now() - startTime) / 1000);
    console.log(`🎉 All ${enhancedCitations.length} citations processed in ${totalTime}s`);
    
    return results;
  }

  /**
   * Enhance citations with [1] pattern detection and matching
   * @param {string} pdfText - The full PDF text
   * @param {Array} citations - Array of extracted citation objects
   * @returns {Array} Array of enhanced citations with pattern context
   */
  enhanceCitationsWithPatterns(pdfText, citations) {
    console.log(`🔍 Detecting [1] patterns and callouts in PDF text...`);
    
    const enhancedCitations = [...citations];
    const patternMatches = new Map();
    
    // Numbered-reference patterns only.
    // Avoid broad year/number scraping to prevent mapping [Author 2022] -> citation [2022].
    const referencePatterns = [
      // Standard numbered references: [1], [2], [123]
      /\[(\d+)\]/g,
      
      // Multiple references: [1,2,3], [1, 2, 3]
      /\[(\d+(?:,\s*\d+)*)\]/g,
      
      // Range references: [1-3], [5-8]
      /\[(\d+-\d+)\]/g,
      
      // Mixed references: [1,2-4,6]
      /\[(\d+(?:,\s*\d+)*(?:-\d+)?(?:,\s*\d+(?:-\d+)?)*)\]/g,

      // Superscript references: ¹, ², ³ (Unicode superscripts)
      /[¹²³⁴⁵⁶⁷⁸⁹¹⁰]/g,
    ];
    
    // Find all pattern matches in the PDF text
    for (const pattern of referencePatterns) {
      let match;
      while ((match = pattern.exec(pdfText)) !== null) {
        const fullMatch = match[0];
        const referenceNumbers = match[1] || fullMatch; // Use fullMatch if no capture group
        
        // Extract individual reference numbers
        const numbers = this.extractReferenceNumbers(referenceNumbers, fullMatch);
        
        for (const number of numbers) {
          if (!patternMatches.has(number)) {
            patternMatches.set(number, []);
          }
          patternMatches.get(number).push({
            fullMatch,
            pattern: pattern.source,
            context: this.extractContextAroundMatch(pdfText, match.index, fullMatch)
          });
        }
      }
    }
    
    console.log(`📊 Found ${patternMatches.size} unique reference numbers with patterns`);
    
    // Enhance citations with pattern matches
    enhancedCitations.forEach((citation, index) => {
      const citationNumber = this.extractCitationNumber(citation);
      
      if (citationNumber && patternMatches.has(citationNumber)) {
        const matches = patternMatches.get(citationNumber);
        
        // Add pattern context to citation
        enhancedCitations[index] = {
          ...citation,
          patternMatches: matches,
          hasPatternMatch: true,
          patternContext: matches.map(m => m.context).join(' | '),
          patternTypes: [...new Set(matches.map(m => m.pattern))]
        };
        
        console.log(`🔗 Enhanced citation [${citationNumber}] with ${matches.length} pattern matches`);
      } else {
        // Check if it's an author-year format (not a numbered reference)
        const isAuthorYearFormat = this.isAuthorYearFormat(citation);
        
        enhancedCitations[index] = {
          ...citation,
          hasPatternMatch: false,
          isAuthorYearFormat: isAuthorYearFormat,
          patternContext: isAuthorYearFormat ? 'Author-year format' : 'No pattern match found'
        };
      }
    });
    
    return enhancedCitations;
  }

  /**
   * Extract individual reference numbers from a pattern match
   * @param {string} referenceNumbers - The reference numbers string
   * @param {string} fullMatch - The full matched string
   * @returns {Array} Array of individual reference numbers
   */
  extractReferenceNumbers(referenceNumbers, fullMatch) {
    const numbers = [];
    
    // Handle undefined or null referenceNumbers
    if (!referenceNumbers) {
      return numbers;
    }
    
    if (fullMatch.includes('[') && fullMatch.includes(']')) {
      // Bracket format: [1,2,3] or [1-3]
      const parts = referenceNumbers.split(/[,\s]+/);
      
      for (const part of parts) {
        if (part.includes('-')) {
          // Handle ranges like 1-3
          const [start, end] = part.split('-').map(n => parseInt(n.trim()));
          for (let i = start; i <= end; i++) {
            numbers.push(i.toString());
          }
        } else {
          numbers.push(part.trim());
        }
      }
    } else if (fullMatch.includes('(') && fullMatch.includes(')')) {
      // Parenthesis format: (1), (2)
      numbers.push(referenceNumbers.trim());
    } else {
      // Single number
      numbers.push(referenceNumbers.trim());
    }
    
    return numbers;
  }

  /**
   * Extract context around a pattern match
   * @param {string} pdfText - The full PDF text
   * @param {number} matchIndex - The index where the match was found
   * @param {string} fullMatch - The full matched string
   * @returns {string} Context around the match
   */
  extractContextAroundMatch(pdfText, matchIndex, fullMatch) {
    const contextLength = 100;
    const start = Math.max(0, matchIndex - contextLength);
    const end = Math.min(pdfText.length, matchIndex + fullMatch.length + contextLength);
    
    let context = pdfText.substring(start, end);
    
    // Clean up the context
    context = context.replace(/\s+/g, ' ').trim();
    
    // Try to get a complete sentence
    const sentenceStart = context.lastIndexOf('.');
    const sentenceEnd = context.indexOf('.', fullMatch.length);
    
    if (sentenceStart > 0 && sentenceEnd > 0) {
      context = context.substring(sentenceStart + 1, sentenceEnd + 1).trim();
    }
    
    return context || fullMatch;
  }

  /**
   * Extract citation number from a citation object
   * @param {Object} citation - The citation object
   * @returns {string|null} The citation number if found
   */
  extractCitationNumber(citation) {
    // Try different citation number properties
    if (citation.citationMarker) {
      // Only accept purely numeric markers ([12], (12), ^12, 12, or superscripts).
      // Reject author-year markers like [Smith et al. 2022].
      const marker = String(citation.citationMarker).trim();
      const match = this.parseNumericMarker(marker);
      if (match) return match[1];
    }

    if (citation.citationNumber) {
      return citation.citationNumber.toString();
    }
    
    return null;
  }

  parseNumericMarker(marker) {
    if (!marker) return null;

    // [12], [1,2], [1-3]
    if (/^\[\d+(?:\s*[-,]\s*\d+)*\]$/.test(marker)) {
      return marker.match(/\[(\d+)/);
    }
    // (12)
    if (/^\(\d+\)$/.test(marker)) {
      return marker.match(/\((\d+)\)/);
    }
    // ^12
    if (/^\^\d+$/.test(marker)) {
      return marker.match(/^\^(\d+)$/);
    }
    // plain 12
    if (/^\d+$/.test(marker)) {
      return marker.match(/^(\d+)$/);
    }
    // superscripts
    if (/^[¹²³⁴⁵⁶⁷⁸⁹⁰]+$/.test(marker)) {
      const superscriptMap = { '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁰': '0' };
      const normal = marker.split('').map((c) => superscriptMap[c] || '').join('');
      return normal ? [marker, normal] : null;
    }
    return null;
  }

  /**
   * Check if a citation is in author-year format
   * @param {Object} citation - The citation object
   * @returns {boolean} True if it's author-year format
   */
  isAuthorYearFormat(citation) {
    const title = citation.title || '';
    const authors = citation.authors || [];
    const year = citation.year;
    
    // Check if it has author and year but no clear citation marker
    const hasAuthor = authors.length > 0 && authors[0] !== 'Unknown';
    const hasYear = year && /^\d{4}$/.test(year.toString());
    const hasTitle = title && title !== 'Unknown Title' && title.length > 10;
    
    // Check if citation marker suggests author-year format
    const citationMarker = citation.citationMarker || '';
    const isAuthorYearMarker = /^\([^)]+\d{4}[^)]*\)$/.test(citationMarker) || 
                              /^[A-Z][a-z]+.*\d{4}/.test(citationMarker);
    
    return (hasAuthor && hasYear && hasTitle) || isAuthorYearMarker;
  }

  /**
   * Process a batch of citations with retry logic
   */
  async processBatchWithRetry(pdfText, citations, maxRetries) {
    let lastError;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await this.processBatch(pdfText, citations);
      } catch (error) {
        lastError = error;
        
        if (error.message.includes('503') || error.message.includes('overloaded') || error.message.includes('quota')) {
          if (attempt < maxRetries) {
            const delay = attempt * 5000; // Exponential backoff: 5s, 10s, 15s
            console.log(`⚠️ Gemini rate limited, retrying in ${delay/1000}s... (attempt ${attempt}/${maxRetries})`);
            await new Promise(resolve => setTimeout(resolve, delay));
            continue;
          }
        }
        
        throw error;
      }
    }
    
    throw lastError;
  }

  /**
   * Process a batch of citations with PDF
   */
  async processBatch(pdfText, citations) {
    const prompt = this.buildBatchPrompt(pdfText, citations);
    
    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response.text();
      
      return this.parseBatchResponse(response, citations);
      
    } catch (error) {
      console.error('Gemini batch processing failed:', error.message);
      throw error;
    }
  }

  /**
   * Process a single citation with retry logic (fallback)
   */
  async processCitationWithRetry(pdfText, citation, maxRetries) {
    let lastError;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await this.processSingleCitation(pdfText, citation);
      } catch (error) {
        lastError = error;
        
        if (error.message.includes('503') || error.message.includes('overloaded') || error.message.includes('quota')) {
          if (attempt < maxRetries) {
            const delay = attempt * 5000; // Exponential backoff: 5s, 10s, 15s
            console.log(`⚠️ Gemini rate limited, retrying in ${delay/1000}s... (attempt ${attempt}/${maxRetries})`);
            await new Promise(resolve => setTimeout(resolve, delay));
            continue;
          }
        }
        
        throw error;
      }
    }
    
    throw lastError;
  }

  /**
   * Process a single citation with PDF (fallback)
   */
  async processSingleCitation(pdfText, citation) {
    const prompt = this.buildSimplifiedPrompt(pdfText, citation);
    
    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response.text();
      
      return this.parseSingleCitationResponse(response, citation);
      
    } catch (error) {
      console.error('Gemini citation processing failed:', error.message);
      throw error;
    }
  }

  /**
   * Build batch prompt for Gemini - PDF + multiple citations
   */
  buildBatchPrompt(pdfText, citations) {
    const truncatedPDF =
      buildBatchPaperContext(pdfText, citations, { maxTotalChars: 28000 }) ||
      (pdfText || "").substring(0, 25000);
    
    const citationsList = citations.map((citation, index) => {
      let citationInfo = `${index + 1}. Title: "${citation.title || 'Unknown'}"
   Authors: ${citation.authors?.join(', ') || 'Unknown'}
   Year: ${citation.year || 'Unknown'}
   Citation Marker: ${citation.citationMarker || 'Unknown'}`;
      
      // Add pattern context if available
      if (citation.hasPatternMatch) {
        citationInfo += `
   Pattern Context: ${citation.patternContext}
   Pattern Types: ${citation.patternTypes?.join(', ') || 'N/A'}`;
      } else if (citation.isAuthorYearFormat) {
        citationInfo += `
   Format: Author-year format (not numbered reference)`;
      } else {
        citationInfo += `
   Format: No pattern match found`;
      }
      
      return citationInfo;
    }).join('\n\n');
    
    return `You are an expert research analyst. Analyze these citations in the context of the main paper. Your goal is to determine the relationship between each citation and the main paper.

PAPER TEXT:
"${truncatedPDF}"

CITATIONS TO ANALYZE:
${citationsList}

TASK:
For each citation, analyze its relationship to the main paper:

1. **Author**: Extract the actual author name from the paper text or use the provided information
2. **Title**: Use the actual title from the paper text or the provided title
3. **URL**: Find the URL if mentioned in the paper, otherwise use null
4. **Relationship Type**: Determine how this citation relates to the main paper:
   - **background**: Provides foundational knowledge, context, or historical information
   - **methodology**: Describes methods, approaches, or techniques used
   - **comparison**: Used for comparing approaches, results, or findings
   - **builds_upon**: The main paper extends, improves, or builds upon this work
   - **critique**: The main paper critiques, challenges, or refutes this work
   - **application**: Shows practical application or implementation of concepts
   - **unknown**: Only use if you truly cannot determine any relationship

5. **Reason**: Provide a brief, specific explanation of the relationship

ANALYSIS GUIDELINES:
- Look for explicit mentions of the citation in the paper text
- If the provided information is not enough, use the existing data to find the citation and context from the PAPER TEXT
- Consider the context where the citation appears (introduction, methodology, results, discussion)
- If a citation appears multiple times, consider all contexts
- For domain names or incomplete citations, try to infer the relationship from context
- Be conservative but not overly cautious - prefer specific relationship types over "unknown"
- CRITICAL: If author is "Unknown" or missing, try to extract the actual author name from the paper text context
- CRITICAL: If URL is missing, look for URLs, DOIs, or other identifiers in the paper text context
- CRITICAL: Use the citation text and paper context together to determine the most accurate author and title
- ENHANCED: For citations with poor titles (like domain names, incomplete text, or fragments), use the paper context to infer the relationship
- ENHANCED: For journal citations (e.g., "9 JOURNAL OF LEGAL STUDIES AND RESEARCH 451 (2023)"), treat as academic background
- ENHANCED: For Ibid citations, use the relationship of the previous citation in the sequence
- ENHANCED: For legal citations (Acts, Codes, Laws), typically treat as background or application
- ENHANCED: For URL-only citations, infer relationship from the domain context and paper usage
- **PATTERN MATCHING**: For citations with "Pattern Context", use this context to better understand how the citation is used in the paper
- **PATTERN MATCHING**: Citations with [1] style patterns are typically numbered references - use the pattern context to find the exact usage
- **PATTERN MATCHING**: Author-year format citations (like "Smith 2020") should be matched by author name and year in the paper text
- **PATTERN MATCHING**: Use the pattern context to determine if multiple citations appear together (like [1,2,3])

RESPONSE FORMAT (JSON only):
{
  "citations": [
    {
      "author": "Actual author name",
      "title": "Actual title of the citation",
      "url": "URL if found, otherwise null",
      "relationshipType": "background|methodology|comparison|builds_upon|critique|application|unknown",
      "reason": "Specific explanation of how this citation relates to the main paper"
    }
  ]
}

IMPORTANT:
- Return ONLY valid JSON, no additional text
- relationshipType must be one of: background, methodology, comparison, builds_upon, critique, application, unknown
- Be specific in your reasoning
- Process all ${citations.length} citations in the response`;
  }

  /**
   * Build prompt for Gemini - PDF + single citation (fallback)
   */
  buildSimplifiedPrompt(pdfText, citation) {
    const truncatedPDF =
      buildSinglePaperContext(pdfText, citation, { maxTotalChars: 12000 }) ||
      (pdfText || "").substring(0, 10000);
    
    return `You are an expert research analyst. Analyze this citation in the context of the main paper.

PAPER TEXT:
"${truncatedPDF}"

CITATION TO ANALYZE:
- Title: "${citation.title || 'Unknown'}"
- Authors: ${citation.authors?.join(', ') || 'Unknown'}
- Year: ${citation.year || 'Unknown'}
- Citation Marker: ${citation.citationMarker || 'Unknown'}

TASK:
1. Determine the actual author of this citation
2. Determine the actual title of this citation
3. Find the URL if mentioned in the paper
4. Determine the relationship type between this citation and the main paper
5. Provide a brief reason for the relationship

RESPONSE FORMAT (JSON only):
{
  "author": "Actual author name",
  "title": "Actual title of the citation",
  "url": "URL if found, otherwise null",
  "relationshipType": "background|methodology|comparison|builds_upon|critique|application|unknown",
  "reason": "Brief explanation of how this citation relates to the main paper"
}

IMPORTANT: 
- Return ONLY valid JSON, no additional text
- relationshipType must be one of: background, methodology, comparison, builds_upon, critique, application, unknown
- If URL not found, use null
- Be accurate about the actual author and title`;
  }

  /**
   * Parse batch response from Gemini
   */
  parseBatchResponse(response, citations) {
    try {
      // Clean the response and extract JSON
      const cleanedResponse = response.trim();
      const jsonStart = cleanedResponse.indexOf('{');
      const jsonEnd = cleanedResponse.lastIndexOf('}') + 1;
      
      if (jsonStart === -1 || jsonEnd === 0) {
        throw new Error('No JSON found in response');
      }
      
      const jsonString = cleanedResponse.substring(jsonStart, jsonEnd);
      const parsed = JSON.parse(jsonString);
      
      // Validate response structure
      if (!parsed.citations || !Array.isArray(parsed.citations)) {
        throw new Error('Invalid response structure: missing citations array');
      }
      
      // Map enriched citations back to original citations
      const enrichedCitations = citations.map((citation, index) => {
        const enrichedData = parsed.citations[index] || {};
      
      return {
          ...citation,
          author: enrichedData.author || citation.authors?.[0] || 'Unknown',
          title: enrichedData.title || citation.title || 'Unknown Title',
          url: enrichedData.url || null,
          relationshipType: enrichedData.relationshipType || 'unknown',
          reason: enrichedData.reason || 'No reason provided',
          method: 'gemini_analysis'
        };
      });
      
      return enrichedCitations;
      
    } catch (error) {
      console.error('Failed to parse batch response:', error.message);
      
      // Fallback: Return original citations with basic data
      return citations.map(citation => this.createFallbackCitation(citation));
    }
  }

  /**
   * Parse single citation response (fallback)
   */
  parseSingleCitationResponse(response, citation) {
    try {
      // Clean the response and extract JSON
      const cleanedResponse = response.trim();
      const jsonStart = cleanedResponse.indexOf('{');
      const jsonEnd = cleanedResponse.lastIndexOf('}') + 1;
      
      if (jsonStart === -1 || jsonEnd === 0) {
        throw new Error('No JSON found in response');
      }
      
      const jsonString = cleanedResponse.substring(jsonStart, jsonEnd);
      const parsed = JSON.parse(jsonString);
      
      // Return enriched citation with exact output format
        return {
        ...citation,
        author: parsed.author || citation.authors?.[0] || 'Unknown',
        title: parsed.title || citation.title || 'Unknown Title',
        url: parsed.url || null,
        relationshipType: parsed.relationshipType || 'unknown',
        reason: parsed.reason || 'No reason provided',
        method: 'gemini_analysis'
      };
      
    } catch (error) {
      console.error('Failed to parse single citation response:', error.message);
      
      // Fallback: Return original citation with basic data
      return this.createFallbackCitation(citation);
    }
  }

  /**
   * Intelligent fallback classification based on citation characteristics
   */
  classifyCitationFallback(citation) {
    const title = (citation.title || '').toLowerCase();
    const url = citation.url || '';
    const rawText = citation.rawText || '';
    
    // ENHANCED: Try to extract author from raw text if missing
    if (!citation.authors || citation.authors.length === 0 || citation.authors[0] === 'Unknown') {
      const authorMatch = rawText.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/);
      if (authorMatch) {
        citation.authors = [authorMatch[1].trim()];
      }
    }
    
    // ENHANCED: Try to extract URL from raw text if missing
    if (!url) {
      const urlMatch = rawText.match(/(https?:\/\/[^\s]+)/);
      if (urlMatch) {
        citation.url = urlMatch[1];
      }
    }
    
    // ENHANCED: Handle journal citations (e.g., "9 JOURNAL OF LEGAL STUDIES AND RESEARCH 451 (2023)")
    if (title.includes('journal') || title.includes('legal studies') || title.includes('research')) {
      return {
        type: 'background',
        reason: 'Academic journal article providing background research',
        confidence: 0.8
      };
    }
    
    // ENHANCED: Handle Ibid citations
    if (title.includes('ibid') || title.includes('previous citation')) {
      return {
        type: 'background',
        reason: 'Ibid citation referencing previous source',
        confidence: 0.7
      };
    }
    
    // ENHANCED: Handle legal citations (Acts, Codes, Laws)
    if (title.includes('act') || title.includes('code') || title.includes('law') || title.includes('§')) {
      return {
        type: 'background',
        reason: 'Legal citation providing regulatory background',
        confidence: 0.8
      };
    }
    
    // ENHANCED: Handle incomplete titles (fragments, partial text)
    if (title.length < 10 || title.includes('...') || title.endsWith('-')) {
      // Try to infer from URL or domain
      if (url) {
        const domain = url.replace(/https?:\/\/(www\.)?/, '').split('/')[0];
        if (domain.includes('.gov.') || domain.includes('.europa.eu')) {
          return {
            type: 'background',
            reason: 'Government/regulatory source providing background information',
            confidence: 0.7
          };
        } else if (domain.includes('.org') || domain.includes('.edu')) {
          return {
            type: 'background',
            reason: 'Academic/institutional source providing background research',
            confidence: 0.7
          };
        } else {
          return {
            type: 'background',
            reason: 'Web source providing background information',
            confidence: 0.6
          };
        }
      }
    }
    
    // Check for government/regulatory domains (likely background)
    if (url.includes('.gov.') || url.includes('.europa.eu') || url.includes('.org')) {
      return {
        type: 'background',
        reason: 'Appears to be a government or regulatory source, likely providing background information'
      };
    }
    
    // Check for academic domains (likely builds_upon or background)
    if (url.includes('.edu') || url.includes('arxiv') || url.includes('springer') || 
        url.includes('sciencedirect') || url.includes('researchgate')) {
      return {
        type: 'builds_upon',
        reason: 'Academic source that the paper likely builds upon or references for methodology'
      };
    }
    
    // Check for news/blog domains (likely background or comparison)
    if (url.includes('news.') || url.includes('blog.') || url.includes('.com/blog')) {
      return {
        type: 'background',
        reason: 'News or blog source providing background context or current events'
      };
    }
    
    // Check for legal domains (likely background or application)
    if (url.includes('law') || url.includes('legal') || url.includes('court') || 
        url.includes('patent') || url.includes('justia')) {
      return {
        type: 'application',
        reason: 'Legal source likely used for practical application or case study reference'
      };
    }
    
    // Check for incomplete or malformed citations
    if (title.length < 5 || title.includes('...') || title.endsWith('-')) {
      return {
        type: 'background',
        reason: 'Incomplete citation, likely providing background context'
      };
    }
    
    // Check for journal references
    if (title.includes('journal') || title.includes('vol') || title.includes('pp.') || 
        title.match(/\d{4}/)) {
      return {
        type: 'builds_upon',
        reason: 'Academic journal reference that the paper likely builds upon'
      };
    }
    
    // Default to background for most other cases
    return {
      type: 'background',
      reason: 'Citation appears to provide background context or supporting information'
    };
  }

  /**
   * Create fallback citation when Gemini fails
   */
  createFallbackCitation(citation) {
    // Intelligent fallback classification based on citation characteristics
    const fallbackRelationship = this.classifyCitationFallback(citation);
    
    // ENHANCED: Try to extract better author and URL information
    let author = citation.authors?.[0] || 'Unknown';
    let url = citation.url || null;
    
    // If author is still Unknown, try to extract from raw text
    if (author === 'Unknown' && citation.rawText) {
      const authorMatch = citation.rawText.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/);
      if (authorMatch) {
        author = authorMatch[1].trim();
      }
    }
    
    // If URL is still missing, try to extract from raw text
    if (!url && citation.rawText) {
      const urlMatch = citation.rawText.match(/(https?:\/\/[^\s]+)/);
      if (urlMatch) {
        url = urlMatch[1];
      }
    }
    
    return {
      ...citation,
      author: author,
      title: citation.title || 'Unknown Title',
      url: url,
      relationshipType: fallbackRelationship.type,
      reason: fallbackRelationship.reason,
      method: 'fallback'
    };
  }

}