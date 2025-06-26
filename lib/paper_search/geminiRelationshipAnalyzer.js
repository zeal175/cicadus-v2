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

// 🔁 Gemini call with retry and quota handling
async function safeGeminiCall(prompt, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const result = await model.generateContent(prompt);
      const response = await result.response;
      let text = response.text();
      
      // Clean and validate the response
      text = text.trim();
      
      // Remove any markdown code blocks if present
      text = text.replace(/```json\s*/g, '').replace(/```\s*$/g, '');
      
      // Ensure the response is complete JSON
      if (!text.startsWith('{') && !text.startsWith('[')) {
        throw new Error("Response doesn't start with valid JSON");
      }
      
      // Try to parse and fix common JSON issues
      try {
        JSON.parse(text);
        return text;
      } catch (parseError) {
        console.warn(`⚠️ JSON parse error: ${parseError.message}`);
        
        // Try to fix common JSON issues
        let fixedText = text;
        
        // Fix unterminated strings by finding the last complete object
        if (parseError.message.includes('Unterminated string')) {
          const lastBrace = fixedText.lastIndexOf('}');
          if (lastBrace > 0) {
            fixedText = fixedText.substring(0, lastBrace + 1);
          }
        }
        
        // Fix unexpected end by ensuring proper closure
        if (parseError.message.includes('Unexpected end')) {
          if (!fixedText.endsWith('}') && !fixedText.endsWith(']')) {
            fixedText += '}';
          }
        }
        
        // Validate the fixed JSON
        JSON.parse(fixedText);
        console.log(`✅ Fixed JSON parsing issue`);
        return fixedText;
      }

    } catch (err) {
      console.error(`Gemini API attempt ${i + 1} failed:`, err.message);
      
      if (err.message.includes("API_KEY_INVALID")) {
        throw new Error("Invalid Gemini API key. Please check your environment variables.");
      }
      
      // Handle quota exceeded (429) errors
      if (err.message.includes("429") || err.message.includes("quota") || err.message.includes("rate")) {
        if (err.message.includes("quota")) {
          console.error("🚫 Gemini API quota exceeded. Falling back to default relationship analysis.");
          throw new Error("QUOTA_EXCEEDED");
        }
        
        const wait = Math.pow(2, i) * 2000; // Longer delays for rate limits
        console.warn(`⏳ Rate limited. Retrying in ${wait / 1000}s...`);
        await delay(wait);
        continue;
      }
      
      if (i === retries - 1) {
        throw err;
      }
      
      // Wait before retry for other errors
      await delay(1000 * (i + 1));
    }
  }
  throw new Error("Failed after max retries");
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
  console.log(`\n🤖 AI RELATIONSHIP ANALYSIS FOR USER:`);
  console.log(`   🔬 Using: Gemini AI Analysis`);
  console.log(`   📝 Prompt Length: ${prompt.length} characters`);
  
  try {
    const responseText = await safeGeminiCall(prompt);
    // The response is already a JSON string, so just parse it.
    const result = JSON.parse(responseText);
    
    // Log the AI analysis result
    if (result?.relationship) {
      console.log(`   ✅ AI ANALYSIS RESULT: ${(result.relationship.type || 'unknown').toUpperCase()}`);
      console.log(`   📖 AI Description: "${result.relationship.description || 'No description'}"`);
      if (result.relationship.confidence) {
        console.log(`   🎯 AI Confidence: ${result.relationship.confidence.toUpperCase()}`);
      }
      if (result.relationship.sentiment) {
        console.log(`   💭 AI Sentiment: ${result.relationship.sentiment}`);
      }
      console.log(`   🔬 Method: Gemini AI Analysis`);
    } else {
      console.log(`   ⚠️  AI ANALYSIS: Incomplete response structure`);
    }
    console.log(`   ═══════════════════════════════════════════`);
    
    return result;
  } catch (error) {
    console.error(`   ❌ AI ANALYSIS FAILED: ${error.message}`);
    
    // Handle quota exceeded errors gracefully
    if (error.message === "QUOTA_EXCEEDED") {
      console.log(`   🚫 REASON: Gemini API quota exceeded`);
      console.log(`   🔄 FALLBACK: Will use keyword analysis instead`);
      console.log(`   ═══════════════════════════════════════════`);
      return { 
        relationship: { 
          type: 'unknown', 
          description: 'AI analysis unavailable due to quota limits. Please try again later.',
          method: 'quota_exceeded'
        } 
      };
    }
    
    console.log(`   🔄 FALLBACK: Will use alternative analysis method`);
    console.log(`   ═══════════════════════════════════════════`);
    
    // Return a default object on failure to maintain a consistent data structure.
    return { 
      relationship: { 
        type: 'unknown', 
        description: 'Analysis failed due to API error.',
        method: 'ai_error'
      } 
    };
  }
}
