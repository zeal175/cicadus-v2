import crypto from "crypto";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { createClient } from "@supabase/supabase-js";
import {
  capText,
  getSurfacePerks,
  normalizeSurface,
  normalizeMode,
  SELECTION_MAX,
  SURROUNDING_MAX,
} from "@/lib/inlineUnderstand/perkContract";
import {
  matchSavedPaperFromPage,
  fetchLibraryCompareContext,
  formatLibraryBlock,
} from "@/lib/inlineUnderstand/libraryContext";
import { parseModelJson } from "@/lib/inlineUnderstand/parseModelJson";

const MODEL = "gemini-2.5-flash";
const CACHE_TTL_MS = 5 * 60 * 1000;
const responseCache = new Map();

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function cacheKey(userId, spanHash, mode) {
  return `${userId}:${spanHash}:${mode}`;
}

function hashSpan(selectedText, pageUrl, mode) {
  return crypto
    .createHash("sha256")
    .update(`${selectedText}|${pageUrl || ""}|${mode}`)
    .digest("hex")
    .slice(0, 32);
}

function isSamePageUrl(sourceUrl, pageUrl) {
  if (!sourceUrl || !pageUrl) return false;
  try {
    const a = new URL(sourceUrl);
    const b = new URL(pageUrl);
    const strip = (u) =>
      `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}`.toLowerCase();
    return strip(a) === strip(b);
  } catch {
    return false;
  }
}

function buildPrompt({
  mode,
  selectedText,
  surroundingPassage,
  pageTitle,
  pageUrl,
  followUp,
  priorAnswer,
  libraryBlock,
  matchedPaper,
}) {
  const contextBlock = `
PAGE TITLE: ${pageTitle || "Unknown"}
PAGE URL: ${pageUrl || "Unknown"}
SELECTED PASSAGE (the claim to verify — do not copy it back):
${selectedText}

SURROUNDING CONTEXT (same page):
${surroundingPassage || "(none provided)"}
${libraryBlock ? `\n${libraryBlock}` : ""}
`.trim();

  const modeInstructions = {
    context: `Identify what ROLE this passage plays (claim, method, result, limitation, definition). Max 2 short sentences. Do not paraphrase. Lead with the role, then why it matters.`,

    compare: `Compare this passage to the BROADER scholarly literature — not the user's saved library.
You MUST web-search for related papers, reviews, methods, and conflicting findings.
This is a compact overlay card — essential only, no throat-clearing ("The passage introduces…").
- AGREE / CONFLICT / GAPS: max 3 lines each, max 12 words, named method/finding + [n]. No "Agrees ·" prefix.
- Use **bold** for named techniques/terms and *italic* for contrast words.
- Cite as [1] or [1, 2] — one bracket group per claim.
- answer: ONE paragraph, 40–60 words. Name the technique, what is new, and how the field sits. Do not repeat the rails.`,

    "fact-check": `Verify this CLAIM against independent literature via web search.
- First line of answer: Supported, Contested, Unsupported, or Unclear.
- Then ONE tight paragraph (40–60 words) with **key terms** and [n] cites.
- Do NOT mark Supported if the only evidence is this page or the user's library.
- If search finds nothing independent: Unclear.
- Write in your own words. Do not quote the passage or copy abstracts. Max 5 consecutive words from any source.
- Source snippets: original 12-word gist, never pasted text.`,

    simplify: `Plain language tied to this page's research framing. Max 100 words. Not a dictionary entry.`,
    explain: `Same as context — role of passage, max 3 sentences.`,
  };

  let prompt = `You are Cicadus, an evidence-first research companion. You help researchers situate a passage in the literature — not paraphrase what they can already read.

${contextBlock}

TASK (${mode}): ${modeInstructions[mode] || modeInstructions.compare}

Rules:
- Never compete with reading the same paragraph back to the user.
- Prefer field/web evidence for compare and fact-check. The saved library is an overlay, never the search corpus.
- ${matchedPaper ? "This page may be in the user's library — still search the field; mention the library paper only if it adds something." : "This page is not in the user's library — search the field; they can save papers later."}
- Return ONLY valid JSON (no markdown fences, no trailing commas).
- Overlay copy must be dense: no filler, no restating the quote.
- Never paste source text, abstracts, or the selected passage.`;

  if (mode === "compare") {
    prompt += `
{
  "answer": "One dense paragraph, 40-60 words, **terms** and [1]",
  "agrees": ["Short claim with [1]"],
  "conflicts": ["Short tension with [2]"],
  "gaps": ["What is not addressed"],
  "libraryNotes": [{ "paperTitle": "string", "note": "string", "savedPaperId": "uuid or null" }],
  "sources": [{ "title": "string", "url": "string", "snippet": "string", "sourceType": "web|library|page" }]
}`;
  } else if (mode === "fact-check") {
    prompt += `
{
  "answer": "Verdict word, then 40-60 original words with **terms** and [1]",
  "verdict": "supported|contested|unsupported|unclear",
  "sources": [{ "title": "string", "url": "string", "snippet": "12-word original gist", "sourceType": "web|library|page" }]
}`;
  } else {
    prompt += `
{
  "answer": "string",
  "verdict": null,
  "sources": [{ "title": "string", "url": "string", "snippet": "string", "sourceType": "web|library|page" }]
}`;
  }

  if (followUp && priorAnswer) {
    prompt += `

FOLLOW-UP: ${followUp}
PRIOR ANSWER: ${priorAnswer}
Keep the original passage in scope. Same JSON schema.`;
  }

  return prompt;
}

function normalizeVerdict(raw, mode) {
  if (mode !== "fact-check") return null;
  const v = String(raw || "").toLowerCase().trim();
  if (["supported", "contested", "unsupported", "unclear"].includes(v)) return v;
  const firstLine = String(raw || "").split("\n")[0].toLowerCase();
  if (firstLine.includes("supported")) return "supported";
  if (firstLine.includes("contested")) return "contested";
  if (firstLine.includes("unsupported")) return "unsupported";
  return "unclear";
}

function normalizeSources(raw, pageUrl) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 5).map((s) => ({
    title: String(s.title || "Source").slice(0, 200),
    url: String(s.url || "").slice(0, 2000),
    snippet: String(s.snippet || "").slice(0, 500),
    sourceType: s.sourceType || (isSamePageUrl(s.url, pageUrl) ? "page" : "web"),
  }));
}

function enforceFactCheckExternal({ verdict, answer, sources, pageUrl }) {
  const external = sources.filter(
    (s) => s.sourceType === "library" || !isSamePageUrl(s.url, pageUrl)
  );
  if (verdict === "supported" && external.length === 0) {
    return {
      verdict: "unclear",
      answer: `Unclear\n\nOnly stated on this page — not verified elsewhere.\n\n${answer.replace(/^supported\s*/i, "").trim()}`,
    };
  }
  if (verdict === "contested" && external.length === 0) {
    return { verdict: "unclear", answer: answer.replace(/^contested\s*/i, "Unclear\n\n") };
  }
  return { verdict, answer };
}

function buildEvidenceLine({ mode, sources, matchedPaper, libraryPassageCount }) {
  const parts = ["Field search"];
  if (mode === "fact-check" || mode === "compare") {
    const ext = sources.filter((s) => s.sourceType === "web").length;
    if (ext) parts.push(`${ext} web source${ext !== 1 ? "s" : ""}`);
    if (libraryPassageCount) parts.push(`${libraryPassageCount} library overlay`);
  } else {
    parts[0] = "Page anchor";
  }
  if (matchedPaper) parts.push("In your library");
  return parts.join(" · ");
}

function extractGroundingSources(response) {
  const chunks =
    response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  return chunks
    .map((c) => ({
      title: String(c.web?.title || "Source").slice(0, 200),
      url: String(c.web?.uri || "").slice(0, 2000),
      snippet: "",
      sourceType: "web",
    }))
    .filter((s) => s.url)
    .slice(0, 6);
}

function mergeSources(parsed, grounded, pageUrl) {
  const fromModel = normalizeSources(parsed, pageUrl);
  const seen = new Set(fromModel.map((s) => s.url).filter(Boolean));
  const extra = grounded.filter((s) => s.url && !seen.has(s.url));
  return [...fromModel, ...extra].slice(0, 8);
}

let genAIClient = null;
function getGenAI() {
  if (!genAIClient) genAIClient = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return genAIClient;
}

function isRecitation(err, finishReason) {
  return (
    finishReason === "RECITATION" ||
    /recitation/i.test(String(err?.message || ""))
  );
}

function candidateText(response) {
  const parts = response?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || "").join("").trim();
}

function recitationError(message, finishReason, groundingSources) {
  const err = new Error(message || "Candidate was blocked due to RECITATION");
  err.recitation = true;
  err.finishReason = finishReason || "RECITATION";
  err.groundingSources = groundingSources || [];
  return err;
}

async function callGemini({ prompt, useSearch, jsonMode, temperature = 0.3 }) {
  const modelConfig = { model: MODEL };
  if (useSearch) {
    modelConfig.tools = [{ googleSearch: {} }];
  }
  const model = getGenAI().getGenerativeModel(modelConfig);
  const generationConfig = {
    temperature,
    maxOutputTokens: 3072,
  };
  if (jsonMode && !useSearch) {
    generationConfig.responseMimeType = "application/json";
  }
  const result = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig,
  });
  const response = result.response;
  const finishReason = response?.candidates?.[0]?.finishReason;
  const groundingSources = extractGroundingSources(response);

  let text = "";
  try {
    text = response.text();
  } catch (err) {
    text = candidateText(response);
    if (!text) {
      if (isRecitation(err, finishReason)) {
        throw recitationError(err.message, finishReason, groundingSources);
      }
      throw err;
    }
  }

  if (!text && isRecitation(null, finishReason)) {
    throw recitationError(null, finishReason, groundingSources);
  }

  return { text, groundingSources, finishReason };
}

const RECITATION_RETRY_TAIL = `

CRITICAL: A prior attempt was blocked for copying source text.
Rewrite entirely in your own words. Do not quote the passage, abstracts, or search snippets.
Cite papers as short title + year + [n] only. Max 5 consecutive words from any source.`;

function recitationFallbackPayload(groundingSources) {
  const sources = groundingSources || [];
  const answer = sources.length
    ? "Unclear\n\nSources were found, but the wording could not be shown here. Open the citations to verify this claim."
    : "Unclear\n\nCould not verify this claim without copying source text. Try a slightly different selection.";
  return { answer, verdict: "unclear", sources };
}

async function generateWithRecitationRetry({ prompt, useSearch }) {
  try {
    const raw = await callGemini({ prompt, useSearch, jsonMode: !useSearch });
    return { raw, fallback: false };
  } catch (err) {
    if (!err.recitation) throw err;
    console.warn("[inline-understand] recitation blocked; retrying paraphrase-only");
    try {
      const raw = await callGemini({
        prompt: prompt + RECITATION_RETRY_TAIL,
        useSearch,
        jsonMode: !useSearch,
        temperature: 0.55,
      });
      return { raw, fallback: false };
    } catch (retryErr) {
      const grounded =
        retryErr.groundingSources?.length
          ? retryErr.groundingSources
          : err.groundingSources || [];
      if (retryErr.recitation || err.recitation) {
        console.warn("[inline-understand] recitation persisted; returning unclear with sources");
        return {
          raw: {
            text: JSON.stringify(recitationFallbackPayload(grounded)),
            groundingSources: grounded,
          },
          fallback: true,
        };
      }
      throw retryErr;
    }
  }
}

export async function generateInlineUnderstanding({
  userId,
  surface,
  selectedText,
  surroundingPassage,
  pageUrl,
  pageTitle,
  mode,
  followUp,
  priorAnswer,
  understandingId,
}) {
  const normalizedSurface = normalizeSurface(surface);
  const normalizedMode = normalizeMode(mode);
  const perks = getSurfacePerks(normalizedSurface);

  const quote = capText(selectedText, SELECTION_MAX);
  const surrounding = capText(surroundingPassage, SURROUNDING_MAX);

  const spanHash = hashSpan(quote, pageUrl, normalizedMode);
  const ck = cacheKey(userId, spanHash, normalizedMode);
  const cached = responseCache.get(ck);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS && !followUp && !understandingId) {
    return { ...cached.payload, cached: true };
  }

  const needsFieldSearch =
    perks.enableWebGrounding &&
    (normalizedMode === "fact-check" || normalizedMode === "compare");
  const needsLibrary = needsFieldSearch;

  let matchedPaper = null;
  let libraryContext = { passages: [], conflictPairs: [], librarySize: 0 };

  if (needsLibrary) {
    matchedPaper = await matchSavedPaperFromPage(userId, pageUrl, pageTitle);
    libraryContext = await fetchLibraryCompareContext(
      userId,
      quote,
      matchedPaper?.savedPaperId || null,
      { deep: perks.preferDocumentPages }
    );
  }

  const libraryBlock = needsLibrary
    ? formatLibraryBlock(libraryContext, matchedPaper)
    : "";

  const prompt = buildPrompt({
    mode: normalizedMode,
    selectedText: quote,
    surroundingPassage: surrounding,
    pageTitle,
    pageUrl,
    followUp,
    priorAnswer,
    libraryBlock,
    matchedPaper,
  });

  const useSearch = needsFieldSearch;

  let parsed;
  let grounded = [];
  let recitationFallback = false;
  try {
    const { raw, fallback } = await generateWithRecitationRetry({ prompt, useSearch });
    recitationFallback = fallback;
    grounded = raw.groundingSources || [];
    try {
      parsed = parseModelJson(raw.text);
    } catch (parseErr) {
      console.error(
        "[inline-understand] JSON parse failed:",
        parseErr.message,
        String(raw.text || "").slice(0, 400)
      );
      if (grounded.length) {
        parsed = {
          answer:
            "Unclear\n\nSources were found, but the result could not be parsed cleanly. Open the citations to verify this claim.",
          verdict: "unclear",
          sources: grounded,
        };
        recitationFallback = true;
      } else {
        throw parseErr;
      }
    }
  } catch (err) {
    console.error("[inline-understand] Gemini error:", err.message);
    throw new Error("Cannot support this yet");
  }

  let answer = String(parsed.answer || "").trim();
  if (!answer) throw new Error("Cannot support this yet");

  let verdict = normalizeVerdict(parsed.verdict || answer, normalizedMode);
  let sources = mergeSources(parsed.sources, grounded, pageUrl);

  if (normalizedMode === "fact-check") {
    const enforced = enforceFactCheckExternal({ verdict, answer, sources, pageUrl });
    verdict = enforced.verdict;
    answer = enforced.answer;
  }

  const compare = normalizedMode === "compare"
    ? {
        agrees: Array.isArray(parsed.agrees) ? parsed.agrees.slice(0, 3) : [],
        conflicts: Array.isArray(parsed.conflicts) ? parsed.conflicts.slice(0, 3) : [],
        gaps: Array.isArray(parsed.gaps) ? parsed.gaps.slice(0, 2) : [],
        libraryNotes: Array.isArray(parsed.libraryNotes) ? parsed.libraryNotes.slice(0, 2) : [],
      }
    : null;

  const evidenceLine = buildEvidenceLine({
    mode: normalizedMode,
    sources,
    matchedPaper,
    libraryPassageCount: libraryContext.passages?.length || 0,
  });

  const extra = {
    compare,
    matchedPaper: matchedPaper || null,
    evidenceLine,
    libraryPassageCount: libraryContext.passages?.length || 0,
  };

  const retrievedAt = new Date().toISOString();
  const row = {
    user_id: userId,
    surface: normalizedSurface,
    page_url: pageUrl || null,
    page_title: pageTitle || null,
    quote,
    surrounding_passage: surrounding || null,
    mode: normalizedMode,
    question: followUp || null,
    answer,
    verdict,
    sources,
    extra,
    saved_paper_id: matchedPaper?.savedPaperId || null,
    model: MODEL,
    retrieved_at: retrievedAt,
  };

  let saved;
  if (understandingId && followUp) {
    const { data: existing } = await supabaseAdmin
      .from("inline_understandings")
      .select("id, follow_up, answer")
      .eq("id", understandingId)
      .eq("user_id", userId)
      .maybeSingle();

    if (existing) {
      const { data, error } = await supabaseAdmin
        .from("inline_understandings")
        .update({
          answer,
          verdict,
          sources,
          extra,
          saved_paper_id: matchedPaper?.savedPaperId || null,
          follow_up: {
            question: followUp,
            answer,
            sources,
            priorAnswer: existing.answer,
          },
          model: MODEL,
          retrieved_at: retrievedAt,
        })
        .eq("id", understandingId)
        .select("*")
        .single();
      if (error) throw error;
      saved = data;
    }
  }

  if (!saved && understandingId && !followUp) {
    const { data, error } = await supabaseAdmin
      .from("inline_understandings")
      .update({
        mode: normalizedMode,
        answer,
        verdict,
        sources,
        extra,
        saved_paper_id: matchedPaper?.savedPaperId || null,
        model: MODEL,
        retrieved_at: retrievedAt,
      })
      .eq("id", understandingId)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error) throw error;
    saved = data;
  }

  if (!saved) {
    const { data, error } = await supabaseAdmin
      .from("inline_understandings")
      .insert(row)
      .select("*")
      .single();
    if (error) throw error;
    saved = data;
  }

  const payload = {
    understandingId: saved.id,
    mode: saved.mode,
    answer: saved.answer,
    verdict: saved.verdict,
    sources: saved.sources || [],
    compare: extra.compare,
    matchedPaper: extra.matchedPaper,
    evidenceLine: extra.evidenceLine,
    model: saved.model,
    retrievedAt: saved.retrieved_at,
    surface: saved.surface,
    perks,
  };

  if (!followUp && !recitationFallback) {
    responseCache.set(ck, { at: Date.now(), payload });
  }

  return payload;
}

export async function listInlineUnderstandings(userId, limit = 20) {
  const { data, error } = await supabaseAdmin
    .from("inline_understandings")
    .select("id, page_url, page_title, quote, mode, answer, verdict, created_at, surface, extra")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(Math.min(limit, 50));

  if (error) throw error;
  return data || [];
}

export async function deleteInlineUnderstanding(userId, id) {
  const { error } = await supabaseAdmin
    .from("inline_understandings")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw error;
  return true;
}
