import { GoogleGenerativeAI } from "@google/generative-ai";

// Initialize the API with proper configuration
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ 
  model: "gemini-2.0-flash",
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

// 🔁 Gemini call with retry on 429
async function safeGeminiCall(prompt, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      
      // Clean up markdown code blocks if present
      return text.replace(/```(?:json)?\n|\n```/g, '');
    } catch (err) {
      console.error(`Attempt ${i + 1} failed:`, err.message);
      
      if (err.message.includes("429") || err.message.includes("rate")) {
        const wait = Math.pow(2, i) * 1000;
        console.warn(`⏳ Rate limited. Retrying in ${wait / 1000}s...`);
        await delay(wait);
        continue;
      }
      
      throw err;
    }
  }
  throw new Error("Failed after max retries");
}

export async function analyzeRelationships(text) {
  try {
    // Create structured prompt
    const prompt = `
    Analyze this text and extract ALL citations in JSON format.
    Return ONLY valid JSON, no markdown, no other text.
    Required format:
    {
      "citations": [
        {
          "title": "exact paper title",
          "authors": ["author1", "author2"],
          "year": "YYYY",
          "venue": "journal or conference name",
          "doi": "DOI if available",
          "url": "URL if available"
        }
      ]
    }

    Important:
    1. Extract ALL citations, don't skip any
    2. Keep exact titles and author names
    3. Include all available metadata
    4. Return clean JSON only

    Text to analyze:
    ${text}
    `;

    const responseText = await safeGeminiCall(prompt);
    console.log("Gemini raw response:", responseText);

    try {
      const parsedResponse = JSON.parse(responseText);
      if (!parsedResponse.citations) {
        parsedResponse.citations = [];
      }
      return parsedResponse;
    } catch (parseError) {
      console.error("Failed to parse response as JSON:", parseError);
      
      // Try to extract JSON from response
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const extracted = JSON.parse(jsonMatch[0]);
          if (!extracted.citations) {
            extracted.citations = [];
          }
          return extracted;
        } catch (e) {
          console.error("Failed to parse extracted JSON:", e);
        }
      }
      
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
