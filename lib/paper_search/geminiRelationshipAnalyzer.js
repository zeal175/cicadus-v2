import { GoogleGenerativeAI } from "@google/generative-ai";

// Check for API key
if (!process.env.GEMINI_API_KEY) {
  throw new Error("GEMINI_API_KEY is not set in environment variables");
}

// Initialize the API with proper configuration
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ 
  model: "gemini-2.5-pro",
  generationConfig: {
    responseMimeType: "application/json",
    temperature: 0.2,
  }
});

// ⏳ Enhanced delay helper with jitter
function delay(ms) {
  const jitter = ms * 0.1 * Math.random();
  return new Promise(res => setTimeout(res, ms + jitter));
}

// 🎯 Ultra-optimized timeout configuration for maximum reliability
const TIMEOUT_CONFIG = {
  baseTimeout: 8000,            // Reduced from 10000 for faster fallback
  maxTimeout: 12000,            // Reduced from 15000 for better reliability
  adaptiveMultiplier: 1.0,      // Reduced from 1.1 for consistent timing
  minTimeout: 4000,             // Reduced from 5000 for quick processing
  maxPromptLength: 3000,        // Reduced from 4000 for better parsing
  maxContextLength: 200,        // Reduced from 250 for faster processing
  maxBatchSize: 2,              // Maximum batch size
  progressiveReduction: true,   // Reduce batch size on timeout
  earlyFallback: true           // Enable early fallback on JSON errors
};

// 📊 Enhanced content complexity analyzer
function analyzeContentComplexity(prompt) {
  const wordCount = prompt.split(/\s+/).length;
  const citationCount = (prompt.match(/citation/gi) || []).length;
  const contextLength = prompt.length;
  
  let complexity = 1.0;
  
  // More aggressive complexity reduction
  if (wordCount > 300) complexity *= 1.2;  // Reduced from 500
  if (wordCount > 600) complexity *= 1.3;  // Reduced from 1000
  if (contextLength > 5000) complexity *= 1.3;  // Reduced from 8000
  if (citationCount > 2) complexity *= 1.1;  // Reduced from 3
  
  return Math.min(complexity, 1.5); // Reduced cap from 2.0
}

// ✂️ Context trimming function
function trimContext(context, maxLength = TIMEOUT_CONFIG.maxContextLength) {
  if (!context || context.length <= maxLength) return context;
  
  // Try to find a good breaking point
  const sentences = context.split(/[.!?]+/).filter(s => s.trim().length > 0);
  let trimmed = '';
  
  for (const sentence of sentences) {
    if ((trimmed + sentence).length > maxLength) break;
    trimmed += sentence + '. ';
  }
  
  return trimmed.trim() || context.substring(0, maxLength) + '...';
}

// 📝 Prompt optimization function
function optimizePrompt(prompt, maxLength = TIMEOUT_CONFIG.maxPromptLength) {
  if (prompt.length <= maxLength) return prompt;
  
  // Remove verbose instructions and keep essential parts
  const essentialParts = prompt.split('\n').filter(line => {
    return line.includes('citation') || 
           line.includes('context') || 
           line.includes('{') || 
           line.includes('}') ||
           line.trim().length < 50; // Keep short lines
  });
  
  const optimized = essentialParts.join('\n');
  return optimized.length <= maxLength ? optimized : optimized.substring(0, maxLength) + '...';
}

// 🔁 Enhanced Gemini call with aggressive timeout handling
async function safeGeminiCall(prompt, retries = 2) { // Reduced from 3
  const complexity = analyzeContentComplexity(prompt);
  const adaptiveTimeout = Math.min(
    TIMEOUT_CONFIG.maxTimeout,
    Math.max(TIMEOUT_CONFIG.minTimeout, TIMEOUT_CONFIG.baseTimeout * complexity)
  );
  
  console.log(`🚀 Gemini call (${adaptiveTimeout}ms timeout, complexity: ${complexity.toFixed(2)}x, prompt: ${prompt.length} chars)`);
  
  for (let i = 0; i < retries; i++) {
    try {
      // Optimize prompt if too long
      const optimizedPrompt = optimizePrompt(prompt);
      
      // Create timeout wrapper with adaptive timing
      const generationPromise = model.generateContent(optimizedPrompt);
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('GEMINI_TIMEOUT')), adaptiveTimeout)
      );
      
      const result = await Promise.race([generationPromise, timeoutPromise]);
      const response = await result.response;
      let text = response.text();
      
      // Enhanced cleanup and debugging
      text = text.trim()
        .replace(/```json\s*/g, '')
        .replace(/```\s*$/g, '')
        .replace(/^```\s*/g, '');
      
      // Debug: Log the raw response for troubleshooting
      console.log(`🔍 Raw Gemini response (${text.length} chars):`);
      console.log(`📝 First 200 chars: "${text.substring(0, 200)}..."`);
      console.log(`📝 Last 200 chars: "...${text.substring(Math.max(0, text.length - 200))}"`);
      
      // Handle quoted responses from Gemini
      if (text.startsWith('"') && text.endsWith('"')) {
        console.log(`🔧 Removing outer quotes from Gemini response`);
        text = text.substring(1, text.length - 1);
      }
      
      // Handle responses that start with explanatory text
      if (text.includes('{') && text.includes('}')) {
        const startBrace = text.indexOf('{');
        const endBrace = text.lastIndexOf('}');
        if (startBrace > 0) {
          console.log(`🔧 Extracting JSON from explanatory text (removing first ${startBrace} chars)`);
          text = text.substring(startBrace);
        }
      }
      
      // Quick validation
      if (!text.startsWith('{') && !text.startsWith('[')) {
        console.error(`❌ Response doesn't start with {{ or [: "${text.substring(0, 50)}..."`);
        throw new Error("Invalid JSON format - response doesn't start with { or [");
      }
      
      // Enhanced JSON validation with better error recovery
      try {
        JSON.parse(text);
        console.log(`✅ JSON parsed successfully (${text.length} chars)`);
        return text;
      } catch (parseError) {
        console.warn(`⚠️ Initial JSON parse failed: ${parseError.message}`);
        
        // Enhanced JSON fixing
        let fixedText = text;
        
        // Fix common JSON issues
        fixedText = fixedText.replace(/,\s*}/g, '}'); // Remove trailing commas
        fixedText = fixedText.replace(/,\s*]/g, ']'); // Remove trailing commas in arrays
        fixedText = fixedText.replace(/,\s*$/g, ''); // Remove trailing commas at end
        
        // Find the last complete JSON object/array
        const lastBrace = fixedText.lastIndexOf('}');
        const lastBracket = fixedText.lastIndexOf(']');
        const lastComplete = Math.max(lastBrace, lastBracket);
        
        if (lastComplete > 0 && !fixedText.endsWith('}') && !fixedText.endsWith(']')) {
          console.log(`🔧 Truncating incomplete JSON at position ${lastComplete + 1}`);
          fixedText = fixedText.substring(0, lastComplete + 1);
        }
        
        // Try to parse the fixed text
        try {
          JSON.parse(fixedText);
          console.log(`🔧 Fixed JSON response (${fixedText.length} chars)`);
          return fixedText;
        } catch (finalError) {
          console.error(`❌ JSON repair failed: ${finalError.message}`);
          console.error(`🔍 Attempted to fix: "${fixedText.substring(0, 100)}..."`);
          throw new Error(`JSON parsing failed after repair: ${finalError.message}`);
        }
      }

    } catch (err) {
      const isTimeout = err.message.includes('TIMEOUT');
      const isQuota = err.message.includes('quota') || err.message.includes('429');
      const isRateLimit = err.message.includes('rate') || err.message.includes('limit');
      
      console.warn(`⚠️ Attempt ${i + 1} failed: ${isTimeout ? 'TIMEOUT' : isQuota ? 'QUOTA' : isRateLimit ? 'RATE_LIMIT' : err.message}`);
      
      if (err.message.includes("API_KEY_INVALID")) {
        throw new Error("Invalid Gemini API key");
      }
      
      if (isQuota) {
        console.error("🚫 Quota exceeded");
        throw new Error("QUOTA_EXCEEDED");
      }
      
      if (isRateLimit) {
        console.warn("⏳ Rate limited, waiting longer...");
        await new Promise(resolve => setTimeout(resolve, 3000 * (i + 1))); // Shorter wait for rate limits
        continue;
      }
      
      if (isTimeout) {
        console.warn(`⏰ Timeout after ${adaptiveTimeout}ms`);
        
        // More aggressive content reduction for timeouts
        if (prompt.length > 3000 && i < retries - 1) {
          console.log("📝 Retrying with heavily reduced prompt...");
          prompt = prompt.substring(0, Math.floor(prompt.length * 0.6)); // Reduce by 40%
        }
      }
      
      // Early fallback for JSON errors
      if (err.message.includes('JSON') && TIMEOUT_CONFIG.earlyFallback && i === 0) {
        console.log("🔄 Early fallback enabled for JSON errors - skipping retry");
        throw new Error('JSON_PARSE_FAILED');
      }
      
      if (i === retries - 1) {
        throw err;
      }
      
      // Shorter exponential backoff with jitter
      const delay = Math.min(1000 * Math.pow(2, i), 3000); // Reduced max delay
      console.log(`⏳ Waiting ${delay}ms before retry...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw new Error("All retries exhausted");
}

// New function dedicated to extracting citation data from reference text
export async function extractCitationsWithGemini(referenceChunk) {
  const prompt = `
    Parse these academic citations into structured data.
    Return ONLY valid JSON with this structure:
    {
      "citations": [
        {
          "title": "exact paper title",
          "authors": ["author1", "author2"],
          "year": "YYYY",
          "doi": "DOI if available",
          "url": "URL if available",
          "venue": "journal or conference name if available"
        }
      ]
    }

    Important:
    1. Return ONLY valid JSON, no other text.
    2. Keep exact titles and author names.
    3. Extract ALL citations provided in the text.
    4. Handle various citation formats (numbered, author-year, etc.)

    Citations to analyze:
    ${referenceChunk}`;

  try {
    const responseText = await safeGeminiCall(prompt);
    const parsedResponse = JSON.parse(responseText);
    
    if (Array.isArray(parsedResponse?.citations)) {
      return parsedResponse.citations;
    }
    return [];
  } catch (error) {
    console.error("💥 Failed to extract citations with Gemini:", error.message);
    
    // Handle quota exceeded gracefully
    if (error.message === "QUOTA_EXCEEDED") {
      console.warn("⚠️ Gemini quota exceeded - citation extraction unavailable. Using fallback extraction methods.");
    }
    
    return [];
  }
}

export async function analyzeRelationships(text) {
  try {
    const responseText = await safeGeminiCall(text);
    
    try {
      // Parse the cleaned response
      const parsedResponse = JSON.parse(responseText);
      
      // If a single relationship is returned, adapt it to the citations array format
      if (parsedResponse?.relationship) {
        console.log("Found single relationship, adapting to citations array format.");
        return { 
          citations: [{
            relationship: parsedResponse.relationship 
          }] 
        };
      }

      // Ensure citations array exists and is valid
      if (!Array.isArray(parsedResponse?.citations)) {
        console.warn("No citations array in response, returning empty array");
        return { citations: [] };
      }

      // Clean up each citation object
      const cleanedCitations = parsedResponse.citations
        .filter(citation => citation && typeof citation === 'object')
        .map(citation => ({
          title: String(citation.title || '').trim(),
          authors: Array.isArray(citation.authors) ? 
                  citation.authors.map(author => String(author).trim()) : 
                  typeof citation.authors === 'string' ? [citation.authors.trim()] : [],
          year: citation.year ? String(citation.year).trim() : null,
          doi: citation.doi ? String(citation.doi).trim() : null,
          url: citation.url ? String(citation.url).trim() : null,
          venue: citation.venue ? String(citation.venue).trim() : null
        }))
        .filter(citation => citation.title && citation.title !== "Unknown Title");

      return { citations: cleanedCitations };

    } catch (error) {
      console.error("Failed to process response:", error.message);
      return { citations: [] };
    }

  } catch (error) {
    console.error("💥 Gemini analysis failed:", error.message);
    return { citations: [] };
  }
}

export function formatRelationshipsForTree(root, enrichedChildren) {
  const cleanRoot = {
    ...root,
    id: String(root.id || `root-${Math.random().toString(36).slice(2)}`),
    title: root.title || "Untitled",
    abstract: root.abstract || "No abstract available",
    authors: root.authors || [],
    citations: root.citations ?? 0,
    year: root.year || "",
    url: root.url || "#"
  };

  const children = enrichedChildren.map((child, i) => {
    const meta = child.metadata || {};
    const raw = child || {};
    const rel = child.relationship || {};

    return {
      id: String(raw.id || meta.id || `child-${i}`),
      title: raw.title || meta.title || "Untitled",
      abstract: raw.abstract || meta.abstract || "No abstract available",
      authors: raw.authors || meta.authors || [],
      year: raw.year || meta.year || "",
      citations: raw.citations ?? meta.citations ?? 0,
      url: raw.url || meta.url || "#",
      relationship: {
        type: rel.type || "unknown",
        description: rel.description || ""
      }
    };
  });

  return {
    ...cleanRoot,
    children
  };
}

// Enhanced relationship analysis with aggressive batching
export async function analyzeCitationRelationship(prompt) {
  const validRelationshipTypes = [
    'background',    // Foundational or contextual work
    'methodology',   // Methods, techniques, or approaches
    'comparison',    // Comparative analysis or benchmarking
    'builds_upon',   // Extensions or improvements
    'critique',      // Critical analysis or limitations
    'application',   // Practical applications or implementations
    'unknown'        // Default when relationship can't be determined
  ];

  const enhancedPrompt = `
    Analyze the academic relationship between papers.
    Return ONLY valid JSON with this structure:
    {
      "relationship": {
        "type": "one of: ${validRelationshipTypes.join(', ')}",
        "description": "1-2 sentence explanation of how the child paper is used",
        "confidence": {
          "score": "number between 0.0 and 1.0",
          "reason": "brief explanation of why this confidence level was assigned"
        },
        "key_points": ["up to 3 key points about how this citation is used"]
      }
    }

    Important Guidelines:
    1. Return ONLY valid JSON, no other text
    2. Be decisive - prefer specific relationship types over 'unknown'
    3. Focus on HOW the citation is used, not just what it contains
    4. Keep descriptions concise but informative
    5. Confidence Scoring:
       - High (0.8-1.0): Clear, explicit evidence in context
       - Medium (0.5-0.7): Some evidence but requires interpretation
       - Low (0.0-0.4): Limited evidence or requires speculation
    6. Language Usage:
       - For high confidence (>0.7): Use definitive language (e.g., "is used", "demonstrates", "shows")
       - For medium confidence (0.5-0.7): Use moderately certain language (e.g., "appears to", "indicates")
       - For low confidence (<0.5): Use speculative language (e.g., "likely", "may", "suggests")
    
    ${prompt}`;

  try {
    const responseText = await safeGeminiCall(enhancedPrompt);
    const parsedResponse = JSON.parse(responseText);
    
    // Validate and clean relationship
    if (!parsedResponse?.relationship?.type) {
      throw new Error("Missing relationship type");
    }

    // Normalize relationship type
    const normalizedType = parsedResponse.relationship.type.toLowerCase();
    
    // Validate relationship type
    if (!validRelationshipTypes.includes(normalizedType)) {
      console.warn(`Invalid relationship type "${normalizedType}", defaulting to "unknown"`);
      parsedResponse.relationship.type = "unknown";
    } else {
      parsedResponse.relationship.type = normalizedType;
    }
    
    // Normalize confidence structure
    if (typeof parsedResponse.relationship.confidence === 'string') {
      // Convert legacy string confidence to new structure
      const confidenceMap = {
        'high': 0.9,
        'medium': 0.6,
        'low': 0.3
      };
      const score = confidenceMap[parsedResponse.relationship.confidence.toLowerCase()] || 0.3;
      parsedResponse.relationship.confidence = {
        score: score,
        reason: 'Converted from legacy confidence level'
      };
    } else if (!parsedResponse.relationship.confidence || typeof parsedResponse.relationship.confidence.score !== 'number') {
      parsedResponse.relationship.confidence = {
        score: 0.3,
        reason: 'Default confidence due to missing or invalid confidence data'
      };
    }

    // Adjust description based on confidence score
    const confidence = parsedResponse.relationship.confidence.score;
    const description = parsedResponse.relationship.description;
    
    // Function to adjust language based on confidence
    const adjustLanguage = (text, confidence) => {
      if (confidence < 0.5) {
        // Add speculative language if not present
        if (!text.toLowerCase().includes('likely') && 
            !text.toLowerCase().includes('may') && 
            !text.toLowerCase().includes('suggest')) {
          text = text.replace(/^(The |This )?/, 'This citation likely ');
        }
      } else if (confidence >= 0.8) {
        // Remove speculative language for high confidence
        text = text.replace(/likely |may |suggests? |appears? to |seems? to /gi, '');
        // Ensure definitive language
        if (!text.match(/^(The |This )?citation (is|demonstrates|shows|provides|establishes)/i)) {
          text = text.replace(/^(The |This )?/, 'This citation ');
        }
      }
      return text;
    };

    parsedResponse.relationship.description = adjustLanguage(description, confidence);

    // Add key points if missing
    if (!parsedResponse.relationship.key_points) {
      parsedResponse.relationship.key_points = [];
    }

    return parsedResponse;
  } catch (error) {
    console.warn("⚠️ Relationship analysis failed:", error.message);
    return {
      relationship: {
        type: "unknown",
        description: "Could not determine relationship",
        confidence: {
          score: 0.1,
          reason: "Analysis failed due to error"
        },
        key_points: []
      }
    };
  }
}

// Enhanced batch processing with aggressive timeout handling
export async function analyzeCitationRelationshipBatch(citations, metadata, maxRetries = 2) {
  const results = [];
  const failedCitations = [];
  
  // Aggressive batch sizing based on content complexity
  const getOptimalBatchSize = (citations) => {
    const avgContextLength = citations.reduce((sum, c) => sum + (c.context?.length || 0), 0) / citations.length;
    const totalComplexity = citations.reduce((sum, c) => {
      let complexity = 1;
      if (c.context?.length > 200) complexity *= 1.2;  // Reduced from 500
      if (c.authors?.length > 2) complexity *= 1.1;     // Reduced from 3
      if (c.abstract?.length > 150) complexity *= 1.1;  // Reduced from 200
      return sum + complexity;
    }, 0);
    
    const avgComplexity = totalComplexity / citations.length;
    
    if (avgComplexity > 1.5) return 1; // Very complex, process one at a time
    if (avgComplexity > 1.2) return 1; // Complex, single processing
    return Math.min(2, TIMEOUT_CONFIG.maxBatchSize); // Cap at 2
  };
  
  const BATCH_SIZE = getOptimalBatchSize(citations);
  const subBatches = [];
  for (let i = 0; i < citations.length; i += BATCH_SIZE) {
    subBatches.push(citations.slice(i, i + BATCH_SIZE));
  }

  console.log(`\n🔄 Processing ${subBatches.length} batches of citations (aggressive batch size: ${BATCH_SIZE})`);

  for (let batchIndex = 0; batchIndex < subBatches.length; batchIndex++) {
    const batch = subBatches[batchIndex];
    console.log(`\n📦 Processing batch ${batchIndex + 1}/${subBatches.length} (${batch.length} citations)`);

    // Trim contexts for each citation
    const trimmedBatch = batch.map(citation => ({
      ...citation,
      context: trimContext(citation.context || '')
    }));

    const enhancedPrompt = `
      Analyze these ${batch.length} citations from the paper "${metadata.title}".
      Focus on determining the relationship type by analyzing HOW each citation is used in the parent paper's context.
      
      Parent Paper Abstract: "${metadata.abstract || 'Not available'}"
      
      Citations to analyze:
      ${trimmedBatch.map((citation, idx) => {
        const contextText = citation.context || '';
        const citationNum = idx + 1;
        const shortTitle = citation.title ? citation.title.substring(0, 40) + "..." : "Unknown Title";
        
        console.log(`   🔍 Citation ${citationNum} for analysis: "${shortTitle}"`);
        if (contextText) {
          console.log(`      📝 Using context: "${contextText}"`);
        } else {
          console.log(`      📝 Using context: NO CONTEXT AVAILABLE`);
        }
        
        return `
      Citation ${idx + 1}:
      Citation Context: "${contextText}"
      Paper Abstract: "${citation.abstract || 'Not available'}"
      Title: "${citation.title}"
      `;
      }).join('\n')}
      
      For each citation, analyze:
      1. PRIMARILY focus on the citation context - how is this paper specifically used or referenced?
      2. Use the cited paper's abstract to understand what's being referenced
      3. Determine the relationship based on the USAGE in context, not just topic similarity
      4. Assign confidence based on clarity and specificity of the citation context
      
      IMPORTANT:
      - Do NOT rely on title similarity or overlapping keywords
      - Focus on the specific way the citation is used in the parent paper
      - Look for explicit statements about how the cited work relates to the parent paper
      - Consider the rhetorical role of the citation (e.g., supporting evidence, contrast, foundation)
      
      Return ONLY valid JSON with this structure:
      {
        "relationships": [
          {
            "type": "one of: background, methodology, comparison, builds_upon, critique, application, unknown",
            "description": "Brief explanation focusing on HOW the citation is used (1-2 sentences)",
            "evidence": "Quote or paraphrase the specific part of the context that supports this relationship",
            "confidence": {
              "score": "number between 0.0 and 1.0",
              "reason": "brief explanation of why this confidence level was assigned"
            },
            "key_points": ["up to 3 key points about how this citation is used"]
          }
        ]
      }
      
      CRITICAL: You MUST use ONLY these exact relationship types - no variations, no custom types:
      - background
      - methodology
      - comparison
      - builds_upon
      - critique
      - application
      - unknown
      
      If you cannot determine the relationship, use 'unknown'. Do NOT create new relationship types.

      Confidence Scoring Guidelines:
      - High (0.8-1.0): Clear, explicit evidence in context about how the citation is used
      - Medium (0.5-0.7): Context provides some indication but relationship requires interpretation
      - Low (0.0-0.4): Limited context or unclear usage
      
      Language Usage:
      - For high confidence (>0.7): Use definitive language (e.g., "is used", "demonstrates", "shows")
      - For medium confidence (0.5-0.7): Use moderately certain language (e.g., "appears to", "indicates")
      - For low confidence (<0.5): Use speculative language (e.g., "likely", "may", "suggests")
      
      Example Analysis:
      Context: "We build upon the work of Smith et al. [1] by extending their gradient descent approach with adaptive learning rates."
      Relationship: {
        "type": "builds_upon",
        "description": "This citation is explicitly used as the foundation for an extension of the gradient descent method",
        "evidence": "builds upon the work of Smith et al. by extending their gradient descent approach",
        "confidence": {
          "score": 0.9,
          "reason": "Context explicitly states how the work is extended"
        },
        "key_points": [
          "Explicitly builds upon previous work",
          "Extends gradient descent method",
          "Adds adaptive learning rates"
        ]
      }
      
      CRITICAL INSTRUCTIONS:
      - You MUST return ONLY raw JSON - no quotes, no markdown, no explanations
      - Do NOT wrap your response in quotes or markdown
      - Do NOT add any text before or after the JSON
      - Start directly with { and end with }
      - The response must be parseable by JSON.parse()
      
      FORBIDDEN: Do NOT return responses like:
      - "Here's the analysis: {...}"
      - "markdown json blocks"
      - "The relationships are: {...}"
      
      REQUIRED: Return ONLY this format:
      {"relationships":[{"type":"background","description":"Provides foundational knowledge","evidence":"cited as background","confidence":{"score":0.8,"reason":"clear context"},"key_points":["foundational","background"]}]}
      `;

    let batchSuccess = false;
    let currentBatch = trimmedBatch;
    let currentPrompt = enhancedPrompt;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const analysisPromise = safeGeminiCall(currentPrompt);
        const timeoutPromise = new Promise((_, reject) => {
          const complexity = analyzeContentComplexity(currentPrompt);
          const timeout = Math.min(25000, Math.max(8000, 15000 * complexity)); // Reduced timeouts
          setTimeout(() => reject(new Error('Analysis timeout')), timeout);
        });

        const response = await Promise.race([analysisPromise, timeoutPromise]);
        const parsedResponse = JSON.parse(response);
        
        if (Array.isArray(parsedResponse?.relationships)) {
          // Process each relationship to ensure proper confidence structure and language
          const processedRelationships = parsedResponse.relationships.map(rel => {
            // Normalize confidence
            let confidence = rel.confidence;
            if (typeof confidence === 'string') {
              const confidenceMap = { high: 0.9, medium: 0.6, low: 0.3 };
              confidence = {
                score: confidenceMap[confidence.toLowerCase()] || 0.3,
                reason: 'Converted from legacy confidence level'
              };
            } else if (!confidence || typeof confidence.score !== 'number') {
              confidence = {
                score: 0.3,
                reason: 'Default confidence due to missing or invalid confidence data'
              };
            }

            // Adjust language based on confidence
            const adjustLanguage = (text, conf) => {
              if (conf.score < 0.5) {
                if (!text.toLowerCase().includes('likely') && 
                    !text.toLowerCase().includes('may') && 
                    !text.toLowerCase().includes('suggest')) {
                  text = text.replace(/^(The |This )?/, 'This citation likely ');
                }
              } else if (conf.score >= 0.8) {
                text = text.replace(/likely |may |suggests? |appears? to |seems? to /gi, '');
                if (!text.match(/^(The |This )?citation (is|demonstrates|shows|provides|establishes)/i)) {
                  text = text.replace(/^(The |This )?/, 'This citation ');
                }
              }
              return text;
            };

            return {
              ...rel,
              confidence,
              description: adjustLanguage(rel.description, confidence),
              key_points: rel.key_points || []
            };
          });

          results.push(...processedRelationships);
          batchSuccess = true;
          console.log(`✅ Successfully analyzed batch ${batchIndex + 1} on attempt ${attempt}`);
          break;
        }
      } catch (error) {
          console.warn(`⚠️ Attempt ${attempt} for batch ${batchIndex + 1} failed:`, error.message);
          
          // Early fallback for JSON errors
          if (error.message.includes('JSON') && TIMEOUT_CONFIG.earlyFallback && attempt === 1) {
            console.log(`🔄 Early fallback for JSON errors - skipping retry`);
            failedCitations.push(...batch);
            break;
          }
          
          if (attempt === maxRetries) {
            console.warn(`❌ All attempts failed for batch ${batchIndex + 1}, using fallback`);
            failedCitations.push(...batch);
          } else {
            // Progressive reduction: split batch or reduce prompt
            if (TIMEOUT_CONFIG.progressiveReduction && currentBatch.length > 1) {
              console.log(`🔄 Splitting batch due to timeout...`);
              const midPoint = Math.ceil(currentBatch.length / 2);
              currentBatch = currentBatch.slice(0, midPoint);
              // Recreate prompt with smaller batch
              currentPrompt = enhancedPrompt.replace(
                `Analyze these ${batch.length} citations`,
                `Analyze these ${currentBatch.length} citations`
              );
            }
            
            // Adaptive delay based on error type
            const delay = error.message.includes('timeout') ? 2000 * attempt : 1000 * attempt;
            await new Promise(resolve => setTimeout(resolve, delay));
          }
        }
    }

    if (!batchSuccess) {
      console.log(`🔄 Using fallback for batch ${batchIndex + 1}`);
      const fallbackResults = await Promise.all(
        batch.map(citation => 
          analyzeCitationRelationshipFallback(citation, metadata.abstract)
        )
      );
      results.push(...fallbackResults);
    }

    // Shorter adaptive delay between batches
    if (batchIndex < subBatches.length - 1) {
      const delay = batch.length > 1 ? 1000 : 500; // Reduced delays
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  return results;
}

// Simple fallback function using ONLY the defined relationship types
function analyzeCitationRelationshipFallback(citation, paperContext) {
  // Use ONLY the 7 defined relationship types with their exact names
  const validTypes = [
    'background',
    'methodology', 
    'comparison',
    'builds_upon',
    'critique',
    'application',
    'unknown'
  ];
  
  // Default to 'background' for most citations
  const type = 'background';
  const description = 'Provides background or foundational information';
  const confidence = 0.5;
  
  return {
    type,
    description,
    confidence: { 
      score: confidence, 
      reason: 'Simple fallback using defined relationship types' 
    },
    evidence: `${citation.title} (${citation.authors?.join(', ') || 'Unknown'}) - ${citation.venue || 'No venue'}`,
    key_points: [
      `Citation type: ${type}`,
      `Relevance: ${description}`,
      `Source: ${citation.venue || 'Unknown'}`,
      `Year: ${citation.year || 'Unknown'}`
    ]
  };
}

// Helper function to repair malformed JSON responses
function repairJSONResponse(response) {
  try {
    // Try to extract JSON array from response
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return null;
    
    let jsonStr = jsonMatch[0];
    
    // Common JSON repair patterns
    jsonStr = jsonStr
      .replace(/,\s*}/g, '}')           // Remove trailing commas in objects
      .replace(/,\s*]/g, ']')           // Remove trailing commas in arrays
      .replace(/'/g, '"')               // Replace single quotes with double quotes
      .replace(/(\w+):/g, '"$1":')     // Quote unquoted keys
      .replace(/:\s*([^"{\[\d][^,}\]]*[^,}\s])/g, ':"$1"') // Quote unquoted string values
      .replace(/\n/g, ' ')              // Remove newlines
      .replace(/\s+/g, ' ')             // Normalize whitespace
      .replace(/,\s*}/g, '}')           // Remove trailing commas again
      .replace(/,\s*]/g, ']');          // Remove trailing commas again
    
    return JSON.parse(jsonStr);
  } catch (error) {
    console.warn(`JSON repair failed: ${error.message}`);
    return null;
  }
}

// Helper function for retrying analysis
async function attemptAnalysis(prompt, maxRetries) {
  let lastError;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const responseText = await safeGeminiCall(prompt);
      const parsedResponse = JSON.parse(responseText);
      
      if (!Array.isArray(parsedResponse?.relationships)) {
        throw new Error("Invalid response format");
      }

      return parsedResponse.relationships.map(rel => ({
        type: validateRelationType(rel.type),
        description: rel.description || 'No description provided',
        confidence: rel.confidence || 'low',
        method: 'gemini'
      }));
    } catch (error) {
      lastError = error;
      console.warn(`Attempt ${attempt + 1} failed:`, error.message);
      if (attempt < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
      }
    }
  }
  
  throw lastError;
}

// Helper function to validate relationship type
function validateRelationType(type) {
  const validTypes = [
    'background', 'methodology', 'comparison',
    'builds_upon', 'critique', 'application', 'unknown'
  ];
  
  const normalized = (type || '').toLowerCase();
  return validTypes.includes(normalized) ? normalized : 'unknown';
}
