import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

// ⏳ Delay helper
function delay(ms) {
  return new Promise(res => setTimeout(res, ms));
}

// 🔁 Gemini call with retry on 429
async function safeGeminiCall(prompt, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const result = await model.generateContent({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 8192,
        },
      });
      return await result.response.text();
    } catch (err) {
      if (err.message.includes("429")) {
        const wait = Math.pow(2, i) * 1000;
        console.warn(`⏳ Gemini rate limited. Retrying in ${wait / 1000}s...`);
        await delay(wait);
      } else {
        throw err;
      }
    }
  }
  throw new Error("Gemini failed after max retries.");
}

export async function analyzeRelationships(mainPaper, citedPapers) {
  try {
    if (!mainPaper?.title || !mainPaper?.abstract || !Array.isArray(citedPapers) || citedPapers.length === 0) {
      console.warn("⚠️ Skipping Gemini analysis due to missing metadata.");
      return citedPapers.map((p, i) => ({
        ...p,
        id: String(p.id || p.paperId || `child-${i}`),
        relationship: {
          type: "background",
          reason: "Fallback: insufficient metadata for relationship analysis"
        }
      }));
    }

    const prompt = `
You are an expert in academic citation analysis. Analyze the semantic relationship between the main paper and each cited paper by examining:
1. How the cited paper's content is specifically used in the main paper
2. The contextual purpose of the citation
3. The temporal and intellectual progression between papers

MAIN PAPER:
Title: ${mainPaper.title}
Year: ${mainPaper.year || 'Unknown'}
Abstract: ${mainPaper.abstract || 'No abstract'}

CITED PAPERS:
${citedPapers.map((paper, i) => `
PAPER ${i + 1}:
ID: ${paper.id || paper.paperId}
Title: ${paper.title}
Year: ${paper.year || 'Unknown'}
Abstract: ${paper.abstract || 'No abstract'}
`).join('\n')}

Classify each relationship into ONE of these categories:
1. "methodology" - The main paper uses or adapts methods from this paper
2. "background" - Provides foundational concepts or context
3. "improvement" - The main paper builds upon or enhances ideas from this paper
4. "application" - The main paper applies concepts from this paper in a new context
5. "validation" - Used to validate or support the main paper's findings
6. "comparison" - Used to compare or contrast approaches
7. "critique" - The main paper critically analyzes or challenges this paper

For each paper, provide:
- Specific examples of how the cited paper's content is used
- Direct connections between the papers' methodologies or findings
- Evidence of intellectual progression or knowledge building

Format response as JSON:
[
  {
    "paperId": "abc123",
    "relationshipType": "methodology",
    "explanation": "Detailed explanation with specific examples..."
  }
]`;

    const responseText = await safeGeminiCall(prompt);
    const jsonMatch = responseText.match(/```(?:json)?\s*\n([\s\S]*?)\n```/);
    const jsonStr = jsonMatch ? jsonMatch[1].trim() : responseText.trim();

    if (jsonStr === "[]" || jsonStr === "") {
      console.warn("⚠️ Gemini returned empty relationship array.");
      return citedPapers.map((p, i) => ({
        ...p,
        id: String(p.id || p.paperId || `child-${i}`),
        relationship: {
          type: "background",
          reason: "Gemini returned empty relationship set"
        }
      }));
    }

    let relationships = [];
    try {
      relationships = JSON.parse(jsonStr);
    } catch (err) {
      console.error("❌ JSON parse failed:", err);
      console.log("🧾 Raw Gemini response:", responseText);
      return citedPapers.map((p, i) => ({
        ...p,
        id: String(p.id || p.paperId || `child-${i}`),
        relationship: {
          type: "background",
          reason: "Gemini returned malformed response"
        }
      }));
    }

    return citedPapers.map((paper, i) => {
      const paperId = String(paper.id || paper.paperId || `child-${i}`);
      const r = relationships.find(r => r.paperId === paperId);
      return {
        ...paper,
        id: paperId,
        relationship: r
          ? { type: r.relationshipType, reason: r.explanation }
          : { type: "background", reason: "No relationship match found" }
      };
    });

  } catch (error) {
    console.error("💥 Gemini relationship analysis failed:", error.message);
    return citedPapers.map((p, i) => ({
      ...p,
      id: String(p.id || p.paperId || `child-${i}`),
      relationship: {
        type: "background",
        reason: error.message.includes("429")
          ? "Gemini rate limit hit"
          : "Gemini failed, fallback used"
      }
    }));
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
