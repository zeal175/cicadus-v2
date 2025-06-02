import { GoogleGenerativeAI } from "@google/generative-ai";

// Check for API key
if (!process.env.GEMINI_API_KEY) {
  throw new Error("GEMINI_API_KEY is not set in environment variables");
}

// Initialize the API with proper configuration
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ 
  model: "gemini-2.0-flash", // Changed from gemini-2.0-flash to gemini-2.0-flash
  generationConfig: {
    temperature: 0.1, // Lower temperature for more consistent output
    topP: 0.8,
    topK: 40,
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

// 🔁 Gemini call with retry on 429
async function safeGeminiCall(prompt, retries = 3) {
  // Validate setup before making calls
  await validateGeminiSetup();

  for (let i = 0; i < retries; i++) {
    try {
      const result = await model.generateContent({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          topP: 0.8,
          topK: 40,
        }
      });

      const response = await result.response;
      const text = response.text();
      
      // Clean up the response text
      let cleaned = text
        .replace(/```json\s*|\s*```/g, '')  // Remove markdown code blocks
        .replace(/^[\s\n]*{/, '{')          // Clean start
        .replace(/}[\s\n]*$/, '}')          // Clean end
        .replace(/\\\"/g, '"')              // Fix escaped quotes
        .replace(/\\n/g, ' ')               // Replace newlines with spaces
        .replace(/\s+/g, ' ')               // Normalize spaces
        .trim();

      // Try to extract the JSON object
      const jsonMatch = cleaned.match(/\{(?:[^{}]|{[^{}]*})*\}/);
      if (jsonMatch) {
        cleaned = jsonMatch[0];
      }

      // Validate JSON structure
      try {
        JSON.parse(cleaned);
        console.log("Valid JSON response:", cleaned);
        return cleaned;
      } catch (parseError) {
        console.warn("Invalid JSON in response, attempting to fix...");
        
        // Try to fix common JSON issues
        cleaned = cleaned
          .replace(/,(\s*[}\]])/g, '$1')     // Remove trailing commas
          .replace(/([^":\s])"/g, '$1,"')    // Fix missing comma before quote
          .replace(/"([^"]*),([^"]*)"/g, '"$1$2"') // Remove commas in strings
          .replace(/\\/g, '\\\\')            // Escape backslashes
          .replace(/([^\\])"/g, '$1\\"')     // Escape unescaped quotes
          .replace(/^\\"/, '"')              // Fix start quote
          .replace(/\\"$/, '"')              // Fix end quote
          .replace(/\s+/g, ' ');             // Normalize spaces again

        // Validate fixed JSON
        try {
          JSON.parse(cleaned);
          console.log("Fixed JSON response:", cleaned);
          return cleaned;
        } catch (e) {
          console.error("Failed to fix JSON:", e.message);
          throw new Error("Invalid JSON response");
        }
      }

    } catch (err) {
      console.error(`Attempt ${i + 1} failed:`, err.message);
      
      if (err.message.includes("API_KEY_INVALID")) {
        throw new Error("Invalid Gemini API key. Please check your environment variables.");
      }
      
      if (err.message.includes("429") || err.message.includes("rate")) {
        const wait = Math.pow(2, i) * 1000;
        console.warn(`⏳ Rate limited. Retrying in ${wait / 1000}s...`);
        await delay(wait);
        continue;
      }
      
      if (i === retries - 1) {
        throw err;
      }
    }
  }
  throw new Error("Failed after max retries");
}

export async function analyzeRelationships(text) {
  try {
    const responseText = await safeGeminiCall(text);
    
    try {
      // Parse the cleaned response
      const parsedResponse = JSON.parse(responseText);
      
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
        type: rel.type || "background",
        reason: rel.reason || ""
      }
    };
  });

  return {
    ...cleanRoot,
    children
  };
}

// Add this function to handle relationship analysis
export async function analyzeCitationRelationship(prompt) {
  try {
    const responseText = await safeGeminiCall(prompt);
    
    try {
      const parsedResponse = JSON.parse(responseText);
      
      // Validate relationship object
      if (!parsedResponse?.relationship) {
        console.warn("No relationship data in response");
        return {
          relationship: {
            type: "unknown",
            description: "Could not determine relationship",
            sentiment: "neutral",
            confidence: 0,
            relevantContext: null
          }
        };
      }

      // Clean and validate the relationship data
      const relationship = {
        type: String(parsedResponse.relationship.type || "unknown"),
        description: String(parsedResponse.relationship.description || ""),
        sentiment: String(parsedResponse.relationship.sentiment || "neutral"),
        confidence: Number(parsedResponse.relationship.confidence || 0),
        relevantContext: String(parsedResponse.relationship.relevantContext || "")
      };

      // Validate relationship type
      const validTypes = ["background", "methodology", "comparison", "builds_upon", "critique", "unknown"];
      if (!validTypes.includes(relationship.type)) {
        relationship.type = "unknown";
      }

      // Validate sentiment
      const validSentiments = ["positive", "neutral", "critical"];
      if (!validSentiments.includes(relationship.sentiment)) {
        relationship.sentiment = "neutral";
      }

      // Ensure confidence is between 0 and 1
      relationship.confidence = Math.max(0, Math.min(1, relationship.confidence));

      return { relationship };

    } catch (error) {
      console.error("Failed to process relationship analysis:", error.message);
      return {
        relationship: {
          type: "unknown",
          description: "Error processing relationship",
          sentiment: "neutral",
          confidence: 0,
          relevantContext: null
        }
      };
    }

  } catch (error) {
    console.error("💥 Relationship analysis failed:", error.message);
    return {
      relationship: {
        type: "unknown",
        description: "Analysis failed",
        sentiment: "neutral",
        confidence: 0,
        relevantContext: null
      }
    };
  }
}
