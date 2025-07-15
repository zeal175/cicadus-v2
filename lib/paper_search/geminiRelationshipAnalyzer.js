import { GoogleGenerativeAI } from "@google/generative-ai";

// Check for API key
if (!process.env.GEMINI_API_KEY) {
  throw new Error("GEMINI_API_KEY is not set in environment variables");
}

// Initialize the API with proper configuration
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ 
  model: "gemini-2.0-flash-lite",
  generationConfig: {
    responseMimeType: "application/json",
    temperature: 0.2,
  }
});

// ⏳ Delay helper
function delay(ms) {
  return new Promise(res => setTimeout(res, ms));
}

// Add validation for API key and model
async function validateGeminiSetup() {
  try {
    const testPrompt = "Test API connection";
    const result = await model.generateContent(testPrompt);
    const response = await result.response;
    if (response) {
      console.log("✅ Gemini API connection successful");
      return true;
    }
  } catch (error) {
    console.error("❌ Gemini API setup error:", error.message);
    if (error.message.includes("API_KEY_INVALID")) {
      throw new Error("Invalid Gemini API key. Please check your environment variables.");
    }
    throw error;
  }
}

// 🔁 Fast Gemini call with timeout and reduced retries
async function safeGeminiCall(prompt, retries = 3) {
  const timeoutMs = 15000; // Increased to 15 seconds for larger batches
  
  for (let i = 0; i < retries; i++) {
    try {
      console.log(`🚀 Gemini call (${i + 1}/${retries}, ${timeoutMs}ms timeout)`);
      
      // Create timeout wrapper
      const generationPromise = model.generateContent(prompt);
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('GEMINI_TIMEOUT')), timeoutMs)
      );
      
      const result = await Promise.race([generationPromise, timeoutPromise]);
      const response = await result.response;
      let text = response.text();
      
      // Fast cleanup
      text = text.trim()
        .replace(/```json\s*/g, '')
        .replace(/```\s*$/g, '');
      
      // Quick validation
      if (!text.startsWith('{') && !text.startsWith('[')) {
        throw new Error("Invalid JSON format");
      }
      
      // Fast JSON validation
      try {
        JSON.parse(text);
        console.log(`⚡ Response received (${text.length} chars)`);
        return text;
      } catch (parseError) {
        // Quick fix for common issues
        let fixedText = text;
        const lastBrace = fixedText.lastIndexOf('}');
        if (lastBrace > 0 && !fixedText.endsWith('}')) {
          fixedText = fixedText.substring(0, lastBrace + 1);
        }
        JSON.parse(fixedText); // Validate fix
        return fixedText;
      }

    } catch (err) {
      const isTimeout = err.message.includes('TIMEOUT');
      const isQuota = err.message.includes('quota') || err.message.includes('429');
      
      console.warn(`⚠️ Attempt ${i + 1} failed: ${isTimeout ? 'TIMEOUT' : isQuota ? 'QUOTA' : err.message}`);
      
      if (err.message.includes("API_KEY_INVALID")) {
        throw new Error("Invalid Gemini API key");
      }
      
      if (isQuota) {
        console.error("🚫 Quota exceeded");
        throw new Error("QUOTA_EXCEEDED");
      }
      
      if (isTimeout) {
        console.warn(`⏰ Timeout after ${timeoutMs}ms`);
        // On timeout, try with a smaller chunk of the prompt if possible
        if (prompt.length > 8000 && i < retries - 1) {
          console.log("📝 Retrying with truncated prompt...");
          prompt = prompt.substring(0, Math.floor(prompt.length * 0.75));
        }
      }
      
      if (i === retries - 1) {
        throw err;
      }
      
      // Exponential backoff for retries
      const delay = Math.min(1000 * Math.pow(2, i), 5000);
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

// Add this function to handle relationship analysis with fallback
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

// Add export to the function
export async function analyzeCitationRelationshipBatch(citations, metadata, maxRetries = 3) {
  const results = [];
  const failedCitations = [];
  const timeoutMs = 15000; // 15 second timeout per batch
  
  // Process citations in smaller sub-batches
  const BATCH_SIZE = 3;
  const subBatches = [];
  for (let i = 0; i < citations.length; i += BATCH_SIZE) {
    subBatches.push(citations.slice(i, i + BATCH_SIZE));
  }

  console.log(`\n🔄 Processing ${subBatches.length} batches of citations (${BATCH_SIZE} per batch)`);

  for (let batchIndex = 0; batchIndex < subBatches.length; batchIndex++) {
    const batch = subBatches[batchIndex];
    console.log(`\n📦 Processing batch ${batchIndex + 1}/${subBatches.length}`);

    const enhancedPrompt = `
      Analyze these ${batch.length} citations from the paper "${metadata.title}".
      Focus on determining the relationship type by analyzing HOW each citation is used in the parent paper's context.
      
      Parent Paper Abstract: "${metadata.abstract || 'Not available'}"
      
      Citations to analyze:
      ${batch.map((citation, idx) => {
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
        }
      }`;

    let batchSuccess = false;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const analysisPromise = safeGeminiCall(enhancedPrompt);
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Analysis timeout')), timeoutMs)
        );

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
        
        if (attempt === maxRetries) {
          console.warn(`❌ All attempts failed for batch ${batchIndex + 1}, using fallback`);
          failedCitations.push(...batch);
        } else {
          await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        }
      }
    }

    if (!batchSuccess) {
      console.log(`🔄 Using fallback for batch ${batchIndex + 1}`);
      const fallbackResults = await Promise.all(
        batch.map(citation => 
          analyzeCitationRelationshipFallback(
            citation.context || '', 
            citation.title,
            citation.abstract
          )
        )
      );
      results.push(...fallbackResults.map(r => ({
        ...r.relationship,
        confidence: {
          score: 0.2,
          reason: "Using fallback analysis due to main analysis failure"
        }
      })));
    }

    if (batchIndex < subBatches.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
  }

  return results;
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
