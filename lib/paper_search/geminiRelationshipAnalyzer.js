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
  const enhancedPrompt = `
    Analyze the academic relationship between papers.
    Return ONLY valid JSON with this structure:
    {
      "relationship": {
        "type": "one of: background, methodology, comparison, builds_upon, critique, unknown",
        "description": "1-2 sentence explanation of how the child paper is used",
        "confidence": "high/medium/low",
        "key_points": ["up to 3 key points about how this citation is used"]
      }
    }

    Important:
    1. Return ONLY valid JSON, no other text
    2. Be decisive - prefer specific relationship types over 'unknown'
    3. Focus on HOW the citation is used, not just what it contains
    4. Keep descriptions concise but informative
    
    ${prompt}`;

  try {
    const responseText = await safeGeminiCall(enhancedPrompt);
    const parsedResponse = JSON.parse(responseText);
    
    // Validate and clean relationship
    if (!parsedResponse?.relationship?.type) {
      throw new Error("Missing relationship type");
    }

    // Normalize relationship type
    parsedResponse.relationship.type = parsedResponse.relationship.type.toLowerCase();
    
    // Add confidence if missing
    if (!parsedResponse.relationship.confidence) {
      parsedResponse.relationship.confidence = "medium";
    }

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
        confidence: "low",
        key_points: []
      }
    };
  }
}

// Add export to the function
export async function analyzeCitationRelationshipBatch(citations, metadata, batchSize = 5) {
  const results = [];
  const prompt = `
    Analyze citation relationships for this academic paper.
    Parent Paper: "${metadata.title}"
    
    Analyze these ${citations.length} citations:
    ${citations.map((citation, idx) => `
      Citation ${idx + 1}:
      Title: "${citation.title}"
      Context: "${citation.context || 'No context available'}"
    `).join('\n')}
    
    For each citation, determine:
    1. How it's used in the parent paper
    2. The relationship type (background, methodology, comparison, builds_upon, critique)
    3. A brief explanation of the relationship
    
    Respond with JSON array:
    {
      "relationships": [
        {
          "type": "relationship_type",
          "description": "1-2 sentence explanation",
          "confidence": "high/medium/low"
        }
      ]
    }`;

  try {
    const responseText = await safeGeminiCall(prompt);
    const parsedResponse = JSON.parse(responseText);
    
    if (!Array.isArray(parsedResponse?.relationships)) {
      console.warn("⚠️ Invalid response format from relationship analysis");
      return citations.map(() => ({
        type: "unknown",
        description: "Analysis failed - invalid response format",
        confidence: "low",
        method: "batch_error"
      }));
    }
    
    return parsedResponse.relationships;
  } catch (error) {
    console.error("💥 Batch relationship analysis failed:", error);
    return citations.map(() => ({
      type: "unknown",
      description: `Analysis failed: ${error.message}`,
      confidence: "low",
      method: "batch_error"
    }));
  }
}
