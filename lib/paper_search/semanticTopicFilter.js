import { GoogleGenerativeAI } from "@google/generative-ai";

const BATCH_SIZE = 15;

function snippet(text, max = 400) {
  if (!text || typeof text !== "string") return "";
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned === "No abstract available") return "";
  return cleaned.length > max ? `${cleaned.slice(0, max)}…` : cleaned;
}

function paperKey(paper, index) {
  return paper.doi || paper.id || paper.paperId || `idx-${index}`;
}

async function rescoreEntirelyDroppedBatch(model, batch, query, keyTerms) {
  const candidates = batch.slice(0, 5);
  const catalog = candidates
    .map((paper, index) => {
      const abstract = snippet(paper.abstract);
      return `${index}. TITLE: ${paper.title || "Untitled"}\n   ABSTRACT: ${abstract || "(none)"}`;
    })
    .join("\n");
  const prompt = `You are performing a strict second-pass relevance check for academic papers.

USER QUERY: "${query}"
KEY TERMS: ${keyTerms || "(none)"}

PAPERS:
${catalog}

Score every listed paper from 0 to 10:
- 0-2: unrelated or merely shares a keyword
- 3-5: tangentially related
- 6-7: substantially relevant
- 8-10: directly addresses the query

Return ONLY valid JSON:
{"scores":[{"index":0,"score":8}]}`;

  try {
    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
    const relevantIndexes = new Set(
      Array.isArray(parsed?.scores)
        ? parsed.scores
            .filter(({ index, score }) =>
              Number.isInteger(Number(index)) &&
              Number(index) >= 0 &&
              Number(index) < candidates.length &&
              Number(score) >= 6
            )
            .map(({ index }) => Number(index))
        : []
    );

    return candidates.filter((_, index) => relevantIndexes.has(index));
  } catch (error) {
    console.error("⚠️ Semantic confidence re-score failed; dropping uncertain batch:", error.message);
    return [];
  }
}

/**
 * Drop papers that share keywords with the query but are about a different topic.
 * On Gemini failure, keep the papers so search still completes.
 */
export async function filterSemanticallyOffTopic(papers, query, intentSignature = {}) {
  if (!Array.isArray(papers) || papers.length === 0) return papers;
  if (!process.env.GEMINI_API_KEY) {
    console.warn("⚠️ GEMINI_API_KEY missing; skipping semantic topic filter");
    return papers;
  }

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  const keyTerms = Array.isArray(intentSignature.keyTerms) ? intentSignature.keyTerms.join(", ") : "";
  const kept = [];

  for (let start = 0; start < papers.length; start += BATCH_SIZE) {
    const batch = papers.slice(start, start + BATCH_SIZE);
    const catalog = batch
      .map((paper, i) => {
        const abstract = snippet(paper.abstract);
        return `${i}. TITLE: ${paper.title || "Untitled"}\n   ABSTRACT: ${abstract || "(none)"}`;
      })
      .join("\n");

    const prompt = `You are filtering research-paper search results.

USER QUERY: "${query}"
KEY TERMS: ${keyTerms || "(none)"}

PAPERS:
${catalog}

Task: keep papers that are actually about the same research topic as the query.
Drop papers that only share a keyword or homonym but are semantically a different subject, domain, or task.

Return ONLY JSON:
{"keep":[<indexes>],"drop":[{"index":<number>,"reason":"<short reason>"}]}`;

    try {
      const result = await model.generateContent(prompt);
      const text = result.response.text().trim();
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
      const keepSet = new Set(
        Array.isArray(parsed?.keep) ? parsed.keep.map((n) => Number(n)).filter(Number.isFinite) : []
      );

      if (keepSet.size === 0 && Array.isArray(parsed?.drop) && parsed.drop.length === batch.length) {
        console.log(`🧠 Semantic topic filter dropped entire batch of ${batch.length}; running strict confidence re-score`);
        const rescued = await rescoreEntirelyDroppedBatch(model, batch, query, keyTerms);
        kept.push(...rescued);
        console.log(`🧠 Semantic confidence re-score rescued ${rescued.length}/${Math.min(batch.length, 5)} candidates`);
        continue;
      }

      if (keepSet.size === 0) {
        console.warn("⚠️ Semantic topic filter returned no keep indexes; keeping batch");
        kept.push(...batch);
        continue;
      }

      const dropped = [];
      batch.forEach((paper, i) => {
        if (keepSet.has(i)) kept.push(paper);
        else dropped.push(`${paper.title?.slice(0, 70)} (${paperKey(paper, start + i)})`);
      });
      if (dropped.length > 0) {
        console.log(`🧠 Semantic topic filter: kept ${keepSet.size}/${batch.length}. Dropped: ${dropped.slice(0, 5).join(" | ")}`);
      }
    } catch (error) {
      console.error("⚠️ Semantic topic filter failed; keeping batch:", error.message);
      kept.push(...batch);
    }
  }

  console.log(`🧠 Semantic topic filter: ${papers.length} → ${kept.length} papers`);
  return kept;
}
