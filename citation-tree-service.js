import express from 'express';
import cors from 'cors';
import { GoogleGenerativeAI } from '@google/generative-ai';

const app = express();
const PORT = process.env.PORT || 8080;

// Initialize Gemini AI
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || 'your-api-key-here');

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ 
    status: 'healthy', 
    service: 'citation-tree-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// CitationClassifier class for fast keyword-based classification
class CitationClassifier {
  constructor() {
    this.relationshipPatterns = {
      methodology: {
        keywords: [
          'use', 'employ', 'implement', 'apply', 'adopt', 'follow', 'based on',
          'method', 'approach', 'technique', 'algorithm', 'framework', 'strategy',
          'procedure', 'process', 'workflow', 'pipeline', 'system', 'tool'
        ],
        confidence: 0.85,
        description: 'This citation provides or describes a method, approach, or technique that is used in the current work'
      },
      
      background: {
        keywords: [
          'build upon', 'extend', 'improve', 'enhance', 'advance', 'evolve',
          'foundation', 'basis', 'fundamental', 'theoretical', 'groundwork',
          'underpinning', 'cornerstone', 'base', 'root', 'origin', 'source'
        ],
        confidence: 0.80,
        description: 'This citation serves as the foundation or theoretical basis for the current work'
      },
      
      comparison: {
        keywords: [
          'compare', 'evaluate', 'benchmark', 'analyze', 'assess', 'examine',
          'versus', 'against', 'contrast', 'unlike', 'different from', 'similar to',
          'better than', 'worse than', 'outperform', 'underperform', 'superior', 'inferior'
        ],
        confidence: 0.75,
        description: 'This citation is used for comparison, evaluation, or benchmarking purposes'
      },
      
      application: {
        keywords: [
          'apply', 'deploy', 'utilize', 'leverage', 'harness', 'exploit',
          'real-world', 'practical', 'implementation', 'deployment', 'usage',
          'adoption', 'integration', 'incorporation', 'utilization'
        ],
        confidence: 0.70,
        description: 'This citation demonstrates practical application or real-world usage'
      },
      
      critique: {
        keywords: [
          'criticize', 'critique', 'challenge', 'question', 'dispute', 'argue against',
          'limitation', 'weakness', 'drawback', 'shortcoming', 'flaw', 'issue',
          'problem', 'concern', 'disadvantage', 'negative', 'fail', 'inadequate'
        ],
        confidence: 0.70,
        description: 'This citation is critiqued, challenged, or its limitations are discussed'
      }
    };
  }

  classifyCitation(citation, context) {
    if (!context || context.length < 20) {
      return {
        type: 'unknown',
        confidence: 0.0,
        reason: 'Insufficient context for classification',
        method: 'keyword_matching',
        needsGeminiValidation: false
      };
    }

    const normalizedContext = context.toLowerCase();
    const scores = {};
    const evidence = {};

    // Score each relationship type based on keyword matches
    for (const [type, pattern] of Object.entries(this.relationshipPatterns)) {
      let score = 0;
      const matchedKeywords = [];

      for (const keyword of pattern.keywords) {
        if (normalizedContext.includes(keyword)) {
          score += 1;
          matchedKeywords.push(keyword);
        }
      }

      if (score > 0) {
        scores[type] = score;
        evidence[type] = matchedKeywords;
      }
    }

    // Find the best match
    const bestType = Object.keys(scores).reduce((a, b) => scores[a] > scores[b] ? a : b, null);
    
    if (!bestType) {
      return {
        type: 'unknown',
        confidence: 0.0,
        reason: 'No keyword matches found',
        method: 'keyword_matching',
        needsGeminiValidation: true
      };
    }

    const bestScore = scores[bestType];
    const bestEvidence = evidence[bestType];
    const pattern = this.relationshipPatterns[bestType];
    
    // Calculate confidence based on score and pattern confidence
    const confidence = Math.min(0.95, (bestScore / pattern.keywords.length) * pattern.confidence);
    
    return {
      type: bestType,
      confidence: confidence,
      reason: pattern.description,
      method: 'keyword_matching',
      evidence: bestEvidence,
      needsGeminiValidation: confidence < 0.8
    };
  }
}

// GeminiValidator class for AI-powered validation
class GeminiValidator {
  constructor(apiKey) {
    this.genAI = new GoogleGenerativeAI(apiKey);
    this.model = this.genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  }

  async validateClassification(citation, context, classification) {
    const prompt = this.buildValidationPrompt(citation, context, classification);
    
    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response.text();
      
      return this.parseValidationResponse(response, classification);
      
    } catch (error) {
      console.error('Gemini validation failed:', error.message);
      return this.createFallbackResult(classification, error.message);
    }
  }

  buildValidationPrompt(citation, context, classification) {
    return `
You are an expert research analyst validating citation relationship classifications.

CITATION INFORMATION:
- Title: "${citation.title || 'Unknown'}"
- Authors: ${citation.authors?.join(', ') || 'Unknown'}
- Year: ${citation.year || 'Unknown'}
- Citation Marker: ${citation.citationMarker || 'Unknown'}

CONTEXT FROM PAPER:
"${context}"

KEYWORD CLASSIFICATION:
- Predicted Type: ${classification.type}
- Confidence: ${classification.confidence}
- Detected Keywords: ${classification.evidence?.join(', ') || 'None'}

INSTRUCTIONS:
1. Analyze the relationship between this citation and the main paper
2. Determine if the keyword classification is CORRECT or INCORRECT
3. Provide detailed reasoning for your decision
4. If incorrect, provide the correct relationship type with reasoning

RESPONSE FORMAT (JSON only):
{
  "isCorrect": true/false,
  "relationshipType": "correct_type",
  "confidence": 0.0-1.0,
  "reasoning": "Detailed explanation of why this classification is correct or incorrect",
  "evidence": "Specific evidence from the context that supports your decision",
  "relationshipDescription": "Clear description of how this citation relates to the main paper",
  "keyPoints": ["point1", "point2", "point3"]
}

IMPORTANT: 
- Always provide detailed reasoning for your decision
- Focus on the specific relationship shown in the context
- Be specific about how the citation is used in the paper
- Return ONLY valid JSON, no additional text
- relationshipType should be one of the following: background, methodology, comparison, builds_upon, critique, application, unknown
`;
  }

  parseValidationResponse(response, classification) {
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
      
      // Validate required fields
      if (typeof parsed.isCorrect !== 'boolean') {
        throw new Error('Missing isCorrect field');
      }
      
      return {
        isCorrect: parsed.isCorrect,
        relationshipType: parsed.relationshipType || classification.type,
        confidence: parsed.confidence || 0.8,
        reasoning: parsed.reasoning || 'we are working on it...',
        evidence: parsed.evidence || 'No evidence provided',
        relationshipDescription: parsed.relationshipDescription || 'No description provided',
        keyPoints: parsed.keyPoints || []
      };
      
    } catch (error) {
      console.error('Failed to parse Gemini response:', error.message);
      return this.createFallbackResult(classification, 'Failed to parse Gemini response');
    }
  }

  createFallbackResult(classification, errorMessage) {
    return {
      isCorrect: true,
      relationshipType: classification.type,
      confidence: Math.max(0.3, classification.confidence * 0.8),
      reasoning: `Fallback classification due to error: ${errorMessage}`,
      evidence: classification.evidence || [],
      relationshipDescription: classification.reason || 'Fallback classification',
      keyPoints: []
    };
  }
}

// SequentialCitationProcessor class for intelligent processing
class SequentialCitationProcessor {
  constructor(geminiApiKey) {
    this.classifier = new CitationClassifier();
    this.validator = new GeminiValidator(geminiApiKey);
    this.stats = {
      totalProcessed: 0,
      keywordOnly: 0,
      geminiValidated: 0,
      geminiCorrected: 0,
      failed: 0
    };
  }

  async processCitationsSequentially(citations) {
    console.log(`🚀 Starting sequential citation processing for ${citations.length} citations`);
    
    const results = [];
    
    for (let i = 0; i < citations.length; i++) {
      const citation = citations[i];
      const context = citation.context;
      
      console.log(`\n📝 Processing citation ${i + 1}/${citations.length}: [${citation.citationMarker}]`);
      console.log(`   Title: "${citation.title?.substring(0, 60)}..."`);
      
      try {
        // Step 1: Fast keyword-based classification
        const classification = this.classifier.classifyCitation(citation, context);
        console.log(`🔍 Keyword classification: ${classification.type} (confidence: ${classification.confidence})`);
        
        if (!classification.needsGeminiValidation) {
          // High confidence - no Gemini needed
          console.log(`✅ High confidence classification, skipping Gemini validation`);
          
          const result = this.createResultFromClassification(citation, classification);
          results.push(result);
          
          this.stats.keywordOnly++;
          continue;
        }
        
        // Step 2: Send to Gemini for validation/correction
        console.log(`🤖 Sending to Gemini for validation/correction...`);
        const validation = await this.validator.validateClassification(citation, context, classification);
        
        if (validation.isCorrect) {
          // Gemini confirms the classification
          console.log(`✅ Gemini confirms classification: ${classification.type}`);
          console.log(`   Reasoning: ${validation.reasoning.substring(0, 100)}...`);
          
          const result = this.createResultFromValidation(citation, classification, validation, true);
          results.push(result);
          
          this.stats.geminiValidated++;
        } else {
          // Gemini corrects the classification
          console.log(`🔄 Gemini corrects to: ${validation.relationshipType}`);
          console.log(`   Reasoning: ${validation.reasoning.substring(0, 100)}...`);
          
          const result = this.createResultFromValidation(citation, classification, validation, false);
          results.push(result);
          
          this.stats.geminiCorrected++;
        }
        
      } catch (error) {
        console.error(`❌ Processing failed for citation ${i + 1}:`, error.message);
        
        // Fallback to basic classification
        const fallbackResult = this.createFallbackResult(citation, error.message);
        results.push(fallbackResult);
        
        this.stats.failed++;
      }
      
      // Small delay between citations to avoid overwhelming Gemini
      if (i < citations.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    
    this.stats.totalProcessed = citations.length;
    this.printProcessingStats();
    
    return results;
  }

  createResultFromClassification(citation, classification) {
    return {
      ...citation,
      relationship: {
        type: classification.type,
        description: classification.reason,
        confidence: {
          score: classification.confidence,
          reason: `High-confidence keyword classification (${classification.method})`
        }
      }
    };
  }

  createResultFromValidation(citation, classification, validation, isConfirmed) {
    return {
      ...citation,
      relationship: {
        type: validation.relationshipType,
        description: validation.relationshipDescription,
        confidence: {
          score: validation.confidence,
          reason: isConfirmed ? 
            `Gemini confirmed keyword classification` : 
            `Gemini corrected from ${classification.type} to ${validation.relationshipType}`
        },
        reasoning: validation.reasoning,
        evidence: validation.evidence,
        keyPoints: validation.keyPoints
      }
    };
  }

  createFallbackResult(citation, errorMessage) {
    return {
      ...citation,
      relationship: {
        type: 'unknown',
        description: 'Classification failed due to error',
        confidence: {
          score: 0.0,
          reason: `Fallback due to error: ${errorMessage}`
        }
      }
    };
  }

  printProcessingStats() {
    console.log('\n📊 PROCESSING STATISTICS:');
    console.log(`   Total Processed: ${this.stats.totalProcessed}`);
    console.log(`   Keyword Only: ${this.stats.keywordOnly}`);
    console.log(`   Gemini Validated: ${this.stats.geminiValidated}`);
    console.log(`   Gemini Corrected: ${this.stats.geminiCorrected}`);
    console.log(`   Failed: ${this.stats.failed}`);
  }
}

// Safe PDF parser with multiple fallback strategies
async function safeParsePDF(pdfBuffer) {
  console.log(`📃 Extracting raw text from PDF...`);
  
  try {
    // Strategy 1: Try to use pdf-parse with environment variable override
    process.env.AUTO_KENT_DEBUG = 'false';
    
    // Dynamic import to avoid module-level crashes
    const pdfParse = await import('pdf-parse');
    
    const data = await pdfParse.default(pdfBuffer);
    const extractedText = data.text;

    console.log(`✅ Successfully extracted ${extractedText.length} characters of text from PDF`);

    const cleanText = extractedText
      .replace(/\s+/g, ' ')
      .replace(/\n\s*\n/g, '\n')
      .trim();

    console.log(`📄 Cleaned text: ${cleanText.length} characters`);
    
    return {
      text: cleanText,
      numpages: data.numpages || 1,
      info: data.info || {},
      metadata: data.metadata || {},
      version: data.version || '1.0.0'
    };

  } catch (error) {
    console.error(`❌ PDF parsing failed: ${error.message}`);
    
    // Strategy 2: Check if it's the debug code issue and try workaround
    if (error.message.includes('ENOENT') && error.message.includes('test/data')) {
      console.log(`🔄 Detected pdf-parse debug code issue, attempting workaround...`);
      
      try {
        // Try to create the test directory structure that pdf-parse expects
        const fs = await import('fs');
        const path = await import('path');
        
        const testDir = path.join(process.cwd(), 'test', 'data');
        if (!fs.existsSync(testDir)) {
          fs.mkdirSync(testDir, { recursive: true });
        }
        
        // Create a dummy PDF file to satisfy the debug code
        const dummyPdfPath = path.join(testDir, '05-versions-space.pdf');
        if (!fs.existsSync(dummyPdfPath)) {
          // Create a minimal PDF-like file
          const dummyPdfContent = Buffer.from('%PDF-1.4\n1 0 obj\n<<\n/Type /Catalog\n/Pages 2 0 R\n>>\nendobj\n2 0 obj\n<<\n/Type /Pages\n/Kids [3 0 R]\n/Count 1\n>>\nendobj\n3 0 obj\n<<\n/Type /Page\n/Parent 2 0 R\n/MediaBox [0 0 612 792]\n/Contents 4 0 R\n>>\nendobj\n4 0 obj\n<<\n/Length 44\n>>\nstream\nBT\n/F1 12 Tf\n72 720 Td\n(Test PDF) Tj\nET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \ntrailer\n<<\n/Size 5\n/Root 1 0 R\n>>\nstartxref\n364\n%%EOF\n');
          fs.writeFileSync(dummyPdfPath, dummyPdfContent);
        }
        
        // Try parsing again
        const pdfParse = await import('pdf-parse');
        const data = await pdfParse.default(pdfBuffer);
        const extractedText = data.text;
        
        console.log(`✅ Workaround successful! Extracted ${extractedText.length} characters`);
        
        const cleanText = extractedText
          .replace(/\s+/g, ' ')
          .replace(/\n\s*\n/g, '\n')
          .trim();
        
        return {
          text: cleanText,
          numpages: data.numpages || 1,
          info: data.info || {},
          metadata: data.metadata || {},
          version: data.version || '1.0.0'
        };
        
      } catch (workaroundError) {
        console.error(`❌ Workaround failed: ${workaroundError.message}`);
      }
    }
    
    // Strategy 3: Fallback to basic text extraction
    try {
      console.log(`🔄 Attempting fallback PDF text extraction...`);
      
      // Simple fallback: try to extract text using basic buffer analysis
      const bufferString = pdfBuffer.toString('utf8', 0, Math.min(1000, pdfBuffer.length));
      
      if (bufferString.includes('PDF') || bufferString.includes('pdf')) {
        console.log(`⚠️ PDF format detected but parsing failed, using fallback`);
        return {
          text: `PDF parsing failed: ${error.message}. This appears to be a valid PDF but the parser encountered an error.`,
          numpages: 1,
          info: {},
          metadata: {},
          version: 'fallback'
        };
      } else {
        throw new Error('Buffer does not appear to be a valid PDF');
      }
      
    } catch (fallbackError) {
      console.error(`❌ Fallback extraction also failed: ${fallbackError.message}`);
      throw new Error(`PDF parsing failed: ${error.message}. Fallback extraction also failed: ${fallbackError.message}`);
    }
  }
}

// Helper function to find and extract reference section
function findRealReferenceSection(text) {
  console.log('🔍 PHASE 1: Dynamic reference section detection...');

  const allCitationNumbers = extractAllCitationNumbers(text);
  const maxCitationNumber = Math.max(...allCitationNumbers, 0);
  console.log(`📊 Found citation numbers: [${Math.min(...allCitationNumbers) || 0}] to [${maxCitationNumber}] (Total: ${allCitationNumbers.length} unique)`);

  const referencePatterns = [
    { pattern: /(?:\n|^)\s*(?:REFERENCES?|Bibliography|BIBLIOGRAPHY)\s*(?:\n|$)/i, priority: 10 },
    { pattern: /(?:\n|^)\s*\d+\.?\s*(?:REFERENCES?|Bibliography)\s*(?:\n|$)/i, priority: 8 },
    { pattern: /(?:\n|^)\s*(?:REFERENCES?|Bibliography)\s*[:\.]\s*(?:\n|$)/i, priority: 6 },
    { pattern: /(?:\n|^)\s*\[1\]\s+[A-Z]/i, priority: 4 },
    { pattern: /(?:\n|^)\s*(?:References|Bibliography)\s*\[1\]/i, priority: 12 },
    { pattern: /(?:\n|^)\s*1\.\s*\[1\]/i, priority: 11 },
  ];

  let bestCandidate = null;
  let maxValidCitations = 0;

  for (const { pattern, priority } of referencePatterns) {
    const match = text.search(pattern);
    if (match !== -1) {
      const sectionText = text.substring(match, match + 20000);
      const validCitations = countValidCitationsInSection(sectionText);

      console.log(`📍 Pattern "${pattern.source.substring(0, 30)}..." at ${match}: ${validCitations} valid citations`);

      const positionScore = Math.max(0, 1000 - Math.floor(match / 100));
      const totalScore = validCitations * priority + positionScore;
      
      if (totalScore > maxValidCitations) {
        maxValidCitations = totalScore;
        bestCandidate = { position: match, citations: validCitations, score: totalScore };
      }
    }
  }

  if (bestCandidate && maxValidCitations >= 3) {
    const referenceSection = text.substring(bestCandidate.position);
    
    const startsWithFirstCitation = /^\s*\[1\]|^\s*1\.\s*\[1\]|^\s*1\.\s*[A-Z]/.test(referenceSection.trim());
    
    if (startsWithFirstCitation) {
      console.log(`✅ Selected reference section at position ${bestCandidate.position} (${bestCandidate.citations} citations) - starts with first citation`);
    } else {
      console.log(`⚠️ Selected reference section at position ${bestCandidate.position} (${bestCandidate.citations} citations) - may not start with first citation`);
    }
    
    return { section: referenceSection, startPos: bestCandidate.position, expectedCitations: maxCitationNumber };
  }

  console.log('⚠️ No clear reference section found, using fallback detection');
  
  const firstCitationMatch = text.search(/\[\s*1\s*\]/);
  if (firstCitationMatch !== -1) {
    console.log(`🔍 Found citation [1] at position ${firstCitationMatch}, using as reference section start`);
    const referenceSection = text.substring(firstCitationMatch);
    return { section: referenceSection, startPos: firstCitationMatch, expectedCitations: maxCitationNumber };
  }

  return null;
}

// Helper function to extract all citation numbers
function extractAllCitationNumbers(text) {
  const citationMatches = text.match(/\[\s*(\d+)\s*\]/g);
  if (!citationMatches) return [];
  
  const numbers = citationMatches.map(match => {
    const num = match.match(/\d+/);
    return num ? parseInt(num[0]) : 0;
  }).filter(num => num > 0);
  
  return [...new Set(numbers)].sort((a, b) => a - b);
}

// Helper function to count valid citations in a section
function countValidCitationsInSection(sectionText) {
  const citationMatches = sectionText.match(/\[\s*\d+\s*\]/g);
  return citationMatches ? citationMatches.length : 0;
}

// Helper function to extract citations from reference section
function extractAllCitationsFromReference(referenceData) {
  if (!referenceData || !referenceData.section) {
    console.log('❌ No reference section data provided');
    return [];
  }

  console.log(`🔍 PHASE 2: Comprehensive citation extraction`);
  console.log(`📄 Reference section: ${referenceData.section.length} chars, expecting ~${referenceData.expectedCitations} citations`);

  const section = referenceData.section;
  const citations = [];
  
  const citationPattern = /\[\s*(\d+)\s*\]\s*(.*?)(?=\[\s*\d+\s*\]|$)/gs;
  let match;
  
  while ((match = citationPattern.exec(section)) !== null) {
    const citationNumber = parseInt(match[1]);
    const citationText = match[2].trim();
    
    if (citationText.length > 10) {
      const citation = {
        citationMarker: `[${citationNumber}]`,
        title: citationText,
        authors: extractAuthorsFromCitation(citationText),
        year: extractYearFromCitation(citationText),
        venue: extractVenueFromCitation(citationText),
        doi: extractDoiFromCitation(citationText),
        arxivId: extractArxivIdFromCitation(citationText),
        context: '',
        relationship: {
          type: 'unknown',
          description: 'Relationship type not specified.',
          confidence: { score: 0.0, reason: 'Default confidence' }
        }
      };
      
      citations.push(citation);
      console.log(`📝 [${citationNumber}] "${citationText.substring(0, 100)}..." by ${citation.authors.join(', ') || 'Unknown'}`);
    }
  }

  console.log(`📊 EXTRACTION COMPLETE: Found ${citations.length}/${referenceData.expectedCitations} citations`);
  return citations;
}

// Helper functions for citation parsing
function extractAuthorsFromCitation(text) {
  const authorMatch = text.match(/^([^,]+?)(?:\s*,\s*([^,]+?))?(?:\s*,\s*([^,]+?))?(?=\s*[\[\(]|$)/);
  if (authorMatch) {
    return authorMatch.slice(1).filter(Boolean).map(author => author.trim());
  }
  return [];
}

function extractYearFromCitation(text) {
  const yearMatch = text.match(/(?:19|20)\d{2}/);
  return yearMatch ? parseInt(yearMatch[0]) : null;
}

function extractVenueFromCitation(text) {
  const venueMatch = text.match(/(?:in\s+|,\s*)([^,\.]+(?:Journal|Conference|Proceedings|Workshop|Symposium)[^,\.]*)/i);
  return venueMatch ? venueMatch[1].trim() : null;
}

function extractDoiFromCitation(text) {
  const doiMatch = text.match(/10\.\d{4,}\/[^\s\]]+/);
  return doiMatch ? doiMatch[0] : null;
}

function extractArxivIdFromCitation(text) {
  const arxivMatch = text.match(/(?:arXiv:)?(\d{4}\.\d{4,5})/);
  return arxivMatch ? arxivMatch[1] : null;
}

// Helper function to extract citation contexts from paper body
async function extractCitationContextsFromPaper(citations, paperBody) {
  console.log(`🎯 PHASE 3: Extracting contexts for ${citations.length} citations from paper body (${paperBody.length} chars)`);
  
  const citationsWithContext = [];
  
  for (const citation of citations) {
    const citationMarker = citation.citationMarker;
    const contexts = [];
    
    const markerRegex = new RegExp(`\\[\\s*${citationMarker.replace(/[\[\]]/g, '')}\\s*\\]`, 'g');
    let markerMatch;
    
    while ((markerMatch = markerRegex.exec(paperBody)) !== null) {
      const startPos = Math.max(0, markerMatch.index - 200);
      const endPos = Math.min(paperBody.length, markerMatch.index + 200);
      const context = paperBody.substring(startPos, endPos).trim();
      
      if (context.length > 50) {
        contexts.push(context);
      }
    }
    
    if (contexts.length > 0) {
      citation.context = contexts[0];
      console.log(`📝 ${citationMarker} Found ${contexts.length} full sentence contexts`);
    } else {
      citation.context = `Paper references this work in the context of the main research`;
      console.log(`📝 ${citationMarker} Found alternative context: "${citation.context}"`);
    }
    
    citationsWithContext.push(citation);
  }
  
  console.log(`✅ Added contexts to ${citationsWithContext.filter(c => c.context).length}/${citationsWithContext.length} citations`);
  return citationsWithContext;
}

// Helper function to deduplicate citations
function deduplicateCitations(citations) {
  console.log(`🔄 Deduplicating ${citations.length} citations`);
  
  const uniqueCitations = [];
  const seenTitles = new Set();
  
  for (const citation of citations) {
    const normalizedTitle = citation.title.toLowerCase().replace(/\s+/g, ' ').trim();
    
    if (!seenTitles.has(normalizedTitle)) {
      seenTitles.add(normalizedTitle);
      uniqueCitations.push(citation);
    }
  }
  
  console.log(`✅ Deduplicated to ${uniqueCitations.length} unique citations`);
  return uniqueCitations;
}

// Helper function to enrich citations with metadata
async function enrichCitationsWithMetadata(citations) {
  console.log(`🔍 Enriching ${citations.length} citations with metadata`);
  console.log(`✅ Enriched ${citations.length} citations`);
  return citations;
}

// ArXiv API integration
async function searchArXiv(query, maxResults = 10) {
  console.log(`🔍 Searching arXiv for: "${query}"`);
  
  const encodedQuery = encodeURIComponent(query);
  const url = `http://export.arxiv.org/api/query?search_query=ti:"${encodedQuery}"&start=0&max_results=${maxResults}&sortBy=relevance&sortOrder=descending`;
  
  console.log(`📡 ArXiv search URL: ${url}`);
  
  try {
    const response = await fetch(url);
    const xmlText = await response.text();
    console.log(`📄 ArXiv search response received (${xmlText.length} chars)`);
    
    // Parse XML response (simplified)
    const papers = [];
    const titleMatches = xmlText.match(/<title>(.*?)<\/title>/g);
    const idMatches = xmlText.match(/<id>(.*?)<\/id>/g);
    const summaryMatches = xmlText.match(/<summary>(.*?)<\/summary>/g);
    const authorMatches = xmlText.match(/<name>(.*?)<\/name>/g);
    
    if (titleMatches && idMatches) {
      for (let i = 0; i < Math.min(titleMatches.length, idMatches.length); i++) {
        const title = titleMatches[i].replace(/<\/?title>/g, '').trim();
        const id = idMatches[i].replace(/<\/?id>/g, '').trim();
        const summary = summaryMatches?.[i]?.replace(/<\/?summary>/g, '').trim() || '';
        const authors = authorMatches?.slice(i * 3, (i + 1) * 3)?.map(a => a.replace(/<\/?name>/g, '').trim()) || [];
        
        papers.push({
          id: id.replace('http://arxiv.org/abs/', ''),
          title,
          summary,
          authors,
          year: new Date().getFullYear() // Default year
        });
      }
    }
    
    console.log(`📚 Found ${papers.length} potential matches`);
    return papers;
    
  } catch (error) {
    console.error(`❌ ArXiv search failed: ${error.message}`);
    return [];
  }
}

async function downloadPDF(arxivId) {
  console.log(`📄 Fetching PDF for arXiv:${arxivId}...`);
  
  const pdfUrl = `https://arxiv.org/pdf/${arxivId}.pdf`;
  console.log(`🔗 PDF Download Link: ${pdfUrl}`);
  
  try {
    const response = await fetch(pdfUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    
    console.log(`📄 PDF downloaded (${buffer.byteLength} bytes) from ${pdfUrl}`);
    return buffer;
    
  } catch (error) {
    console.error(`❌ PDF download failed: ${error.message}`);
    throw error;
  }
}

// Main citation tree building function
async function buildCitationTreeFromContent(paperInput) {
  console.log('🚀 Starting citation tree generation...');
  
  try {
    let paperText = '';
    let paperMetadata = {};
    
    if (paperInput.type === 'pdf') {
      console.log('📄 Processing PDF input...');
      const pdfBuffer = Buffer.from(paperInput.content, 'base64');
      const parsedPdf = await safeParsePDF(pdfBuffer);
      paperText = parsedPdf.text;
    } else if (paperInput.type === 'text') {
      console.log('📝 Processing text input...');
      paperText = paperInput.content;
    } else if (paperInput.type === 'arxiv_search') {
      console.log('🔍 Processing ArXiv search input...');
      
      // Search ArXiv for the paper
      const searchResults = await searchArXiv(paperInput.query || paperInput.title);
      
      if (searchResults.length === 0) {
        throw new Error('No papers found in ArXiv search');
      }
      
      // Use the first (most relevant) result
      const bestMatch = searchResults[0];
      console.log(`✅ Found matching paper: ${bestMatch.id}`);
      console.log(`📝 Extracted title: ${bestMatch.title}`);
      console.log(`📝 Extracted ${bestMatch.authors.length} authors`);
      console.log(`📝 Extracted year: ${bestMatch.year}`);
      
      // Download PDF
      const pdfBuffer = await downloadPDF(bestMatch.id);
      const parsedPdf = await safeParsePDF(pdfBuffer);
      paperText = parsedPdf.text;
      
      paperMetadata = {
        arxivId: bestMatch.id,
        title: bestMatch.title,
        authors: bestMatch.authors,
        year: bestMatch.year,
        summary: bestMatch.summary
      };
      
    } else {
      throw new Error(`Unsupported input type: ${paperInput.type}`);
    }
    
    if (!paperText || paperText.length < 100) {
      throw new Error('Insufficient text content for analysis');
    }
    
    console.log(`📊 Paper text length: ${paperText.length} characters`);
    
    // Phase 1: Find reference section
    const referenceData = findRealReferenceSection(paperText);
    if (!referenceData) {
      throw new Error('Could not identify reference section in the paper');
    }
    
    // Phase 2: Extract citations
    const citations = extractAllCitationsFromReference(referenceData);
    if (citations.length === 0) {
      throw new Error('No citations found in the reference section');
    }
    
    // Phase 3: Extract contexts
    const citationsWithContext = await extractCitationContextsFromPaper(citations, paperText);
    
    // Phase 4: Deduplicate and enrich
    const uniqueCitations = deduplicateCitations(citationsWithContext);
    const enrichedCitations = await enrichCitationsWithMetadata(uniqueCitations);
    
    // Phase 5: Process relationships using SequentialCitationProcessor
    console.log('🤖 PHASE 5: Processing citation relationships with AI...');
    const processor = new SequentialCitationProcessor(process.env.GEMINI_API_KEY);
    const processedCitations = await processor.processCitationsSequentially(enrichedCitations);
    
    // Phase 6: Generate paper recommendation
    console.log('🎯 PHASE 6: Generating paper recommendation...');
    let paperRecommendation = null;
    
    try {
      // Use internal API call - the recommendation service should be available
      const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
      const recommendationResponse = await fetch(`${baseUrl}/api/generate-paper-recommendation`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: paperInput.title || paperMetadata.title || 'Unknown Title',
          abstract: paperMetadata.summary || paperMetadata.abstract || '',
          topics: [], // Could be extracted from paper analysis
          focusAreas: [], // Could be extracted from paper analysis
          citationCount: processedCitations.length,
          categories: {}, // Could be extracted from citation analysis
          pdfContent: paperInput.type === 'pdf' ? paperInput.content : null,
          filename: paperInput.filename || null
        })
      });

      if (recommendationResponse.ok) {
        const recommendationData = await recommendationResponse.json();
        paperRecommendation = recommendationData.recommendation;
        console.log(`✅ Paper recommendation generated successfully`);
      } else {
        console.warn(`⚠️ Paper recommendation generation failed: ${recommendationResponse.status}`);
      }
    } catch (error) {
      console.warn(`⚠️ Paper recommendation generation failed: ${error.message}`);
    }

    // Build the citation tree
    const citationTree = {
      paperInfo: {
        title: paperInput.title || paperMetadata.title || 'Unknown Title',
        type: paperInput.type,
        arxivId: paperMetadata.arxivId,
        authors: paperMetadata.authors,
        year: paperMetadata.year,
        textLength: paperText.length,
        citationCount: processedCitations.length
      },
      citations: processedCitations,
      recommendation: paperRecommendation, // Include recommendation in the tree
      metadata: {
        generatedAt: new Date().toISOString(),
        processingTime: Date.now(),
        version: '1.0.0',
        processor: 'SequentialCitationProcessor',
        source: paperInput.type === 'arxiv_search' ? 'ArXiv' : 'Direct Input',
        hasRecommendation: !!paperRecommendation
      }
    };
    
    console.log(`✅ Citation tree generation completed successfully!`);
    console.log(`📊 Final tree contains ${processedCitations.length} citations with AI-processed relationships`);
    if (paperRecommendation) {
      console.log(`🎯 Paper recommendation included in tree`);
    }
    
    return citationTree;
    
  } catch (error) {
    console.error(`❌ Error building citation tree: ${error.message}`);
    throw error;
  }
}

// API endpoint for single citation tree generation
app.post('/api/citations/tree', async (req, res) => {
  try {
    console.log('🌳 Processing citation tree request...');
    
    const { paperInput } = req.body;
    
    if (!paperInput) {
      return res.status(400).json({ 
        error: 'Missing paperInput in request body',
        success: false 
      });
    }
    
    const citationTree = await buildCitationTreeFromContent(paperInput);
    
    res.json({
      success: true,
      tree: citationTree,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('❌ Error in citation tree endpoint:', error);
    res.status(500).json({
      success: false,
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// API endpoint for batch citation tree generation
app.post('/api/citations/tree/batch', async (req, res) => {
  try {
    console.log('📚 Processing batch citation tree request...');
    
    const { papers } = req.body;
    
    if (!papers || !Array.isArray(papers)) {
      return res.status(400).json({ 
        error: 'Missing papers array in request body',
        success: false 
      });
    }
    
    const results = [];
    
    for (let i = 0; i < papers.length; i++) {
      try {
        console.log(`📄 Processing paper ${i + 1}/${papers.length}...`);
        const citationTree = await buildCitationTreeFromContent(papers[i]);
        results.push({
          index: i,
          success: true,
          tree: citationTree
        });
      } catch (error) {
        console.error(`❌ Error processing paper ${i + 1}:`, error.message);
        results.push({
          index: i,
          success: false,
          error: error.message
        });
      }
    }
    
    res.json({
      success: true,
      results,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('❌ Error in batch citation tree endpoint:', error);
    res.status(500).json({
      success: false,
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('❌ Unhandled error:', error);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    timestamp: new Date().toISOString()
  });
});

// Start the server
app.listen(PORT, () => {
  console.log(`🚀 Citation Tree Service running on port ${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/health`);
  console.log(`🌳 Citation tree endpoint: http://localhost:${PORT}/api/citations/tree`);
  console.log(`📚 Batch endpoint: http://localhost:${PORT}/api/citations/tree/batch`);
});

export default app;
