/**
 * Paper snapshot KB for the citation graph root: Overview + Useful for you.
 *
 * Primary path: **two-phase** Gemini — (1) build a dense internal cheat sheet from the PDF
 * excerpt (not persisted), (2) write overview + "Useful for you" prose **only** from that cheat sheet.
 * Fallback: single-shot from PDF excerpt. Only `{ overview, values, ... }` is returned for
 * storage on the job — the cheat sheet is never saved.
 */

import { GoogleGenerativeAI } from '@google/generative-ai'
import { logPaperSnapshot } from '@/lib/paperSnapshotMonitor.js'
import { normalizeUsefulForYouProse } from '@/lib/utils/usefulForYouProse.js'

const MODEL = 'gemini-2.5-flash'
const MAX_INPUT_CHARS = 30000
/** Cap cheat sheet size passed into the second call (tokens / stability). */
const MAX_CHEAT_SHEET_CHARS = 12000

/**
 * Prefer intro + methods/results + tail; skip relying on abstract block when possible.
 */
export function samplePdfTextForReadingNotes(fullText) {
  if (!fullText || typeof fullText !== 'string') return ''
  const t = fullText.replace(/\s+/g, ' ').trim()
  if (t.length <= MAX_INPUT_CHARS) return t
  const head = t.slice(0, 18000)
  const tail = t.slice(-11000)
  return `${head}\n\n[... document middle omitted for length ...]\n\n${tail}`
}

function snapshotFromParsed(parsed) {
  const overview = String(parsed?.overview || '').trim()
  let values = normalizeUsefulForYouProse(parsed?.values)
  if (!overview || !values) return null
  return { overview, values }
}

/**
 * Phase 1: dense cheat sheet — internal only; used as context for phase 2.
 */
async function generateCheatSheetFromPdf(sample, title, model) {
  const prompt = `You are extracting a private CHEAT SHEET while reading the FULL TEXT of a paper (below).
The abstract may appear in the excerpt — do NOT treat it as the main source. Prioritize Introduction, Methods, Results, Discussion, and Conclusions.

Paper title: ${title || 'Unknown'}

Return JSON only (no markdown code fences):
{
  "cheatSheet": "plain text, use line breaks. Structure with short headings in ALL CAPS on their own lines: KEY FACTS (numbers, n, doses, sizes), METHODS / SETUP, MAIN CLAIMS / FINDINGS, TERMS & ACRONYMS (brief definitions), LIMITATIONS, OPEN QUESTIONS / FURTHER STUDY. Under each heading use lines starting with \\"- \\" for bullets. Dense and factual; ground every line in the excerpt. Target up to ~6000 characters."
}

Rules:
- Do not invent numbers or claims not supported by the excerpt.
- No long quotes; paraphrase.

TEXT:
${sample}`

  const result = await model.generateContent(prompt)
  const text = result.response.text()
  const parsed = JSON.parse(text.trim())
  const cheatSheet = String(parsed.cheatSheet || '').trim()
  if (!cheatSheet || cheatSheet.length < 80) return null
  return cheatSheet.length > MAX_CHEAT_SHEET_CHARS
    ? cheatSheet.slice(0, MAX_CHEAT_SHEET_CHARS) + '\n[…truncated…]'
    : cheatSheet
}

/**
 * Phase 2: snapshot for UI — written only from the cheat sheet (not from raw PDF again).
 */
async function composeSnapshotFromCheatSheet(cheatSheet, title, model) {
  const prompt = `You are writing the "Paper snapshot" for a research UI. You are given a CHEAT SHEET that was distilled from the paper's full text by another pass. The user already sees the abstract elsewhere — do NOT write an abstract-style summary.

Paper title: ${title || 'Unknown'}

Use ONLY the cheat sheet below as your source. If something is missing there, say so briefly instead of inventing.

Return JSON only (no markdown code fences):
{
  "overview": "At most ~60 words (1–2 tight sentences). Capture the paper’s core contribution, main strengths or novelty, and one line on who it helps or what to study next — grounded in the cheat sheet. Not an abstract restatement.",
  "values": "One or two fluent sentences ONLY (no bullets, no line breaks, no leading hyphens). Write as a research foresighter: weave concrete specifics from the cheat sheet (methods, parameters, organisms, constraints) into connected prose. Prefer a pattern like: what this work equips the reader with (e.g. this pipeline / protocol / analysis offers …), then why it matters or who it is directly relevant to (e.g. labs pursuing …, groups needing …). Max ~60 words. End with a period."
}

CHEAT SHEET:
${cheatSheet}`

  const result = await model.generateContent(prompt)
  const text = result.response.text()
  const parsed = JSON.parse(text.trim())
  return snapshotFromParsed(parsed)
}

/**
 * Single-call fallback (PDF excerpt → overview + values directly).
 */
async function generateSingleShotSnapshot(sample, title, model) {
  const prompt = `You are a PhD researcher taking private reading notes while reading the FULL TEXT of a paper (below). The authors' abstract may appear in the excerpt — do NOT summarize the abstract as "the paper"; readers already have the abstract elsewhere. Prioritize Introduction, Methods, Results, Discussion, figures, and Conclusions.

Paper title: ${title || 'Unknown'}

Write dense, factual notes as JSON only (no markdown code fences):
{
  "overview": "At most ~60 words (1–2 sentences). State the paper’s main contribution, what makes it strong or distinctive, and one concrete angle for follow-up — from the body, not a copy of the abstract.",
  "values": "One or two fluent sentences ONLY (no bullets, no line breaks). Research-foresighter voice: connect concrete details from the excerpt (numbers, methods, setups) into prose that says what this work contains or enables, and who it is directly relevant to. Max ~60 words. Ground every claim in the excerpt; do not invent numbers."
}

Rules:
- Ground every claim in the excerpt; if something is unclear, say so briefly instead of inventing.
- Do not copy-paste long quotes; paraphrase tightly.
- For "values", write connected sentences only — never bullet lists or comma-plus-hyphen fragments.

TEXT:
${sample}`

  const result = await model.generateContent(prompt)
  const text = result.response.text()
  const parsed = JSON.parse(text.trim())
  return snapshotFromParsed(parsed)
}

/**
 * @param {string} pdfText - Extracted linear PDF text (body)
 * @param {{ title?: string }} meta
 * @returns {Promise<null | { overview: string, values: string, source: string, generatedAt: string, model?: string }>}
 */
export async function generatePaperReadingNotes(pdfText, { title = '', jobId = null } = {}) {
  if (!pdfText || typeof pdfText !== 'string' || pdfText.length < 400) {
    logPaperSnapshot('kb_skipped', {
      reason: 'pdf_text_too_short',
      minChars: 400,
      pdfTextLen: typeof pdfText === 'string' ? pdfText.length : 0,
      jobId,
    })
    return null
  }
  if (!process.env.GEMINI_API_KEY) {
    logPaperSnapshot('kb_skipped', { reason: 'missing_gemini_api_key', jobId })
    console.warn('paperKnowledgeBase: GEMINI_API_KEY missing, skipping reading notes')
    return null
  }

  const sample = samplePdfTextForReadingNotes(pdfText)
  logPaperSnapshot('kb_generate_start', {
    jobId,
    pdfTextLen: pdfText.length,
    sampleChars: sample.length,
    titlePreview: (title || '').slice(0, 120),
  })

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
  const model = genAI.getGenerativeModel({
    model: MODEL,
    generationConfig: {
      temperature: 0.25,
      responseMimeType: 'application/json',
    },
  })

  try {
    const cheatSheet = await generateCheatSheetFromPdf(sample, title, model)
    if (!cheatSheet) {
      logPaperSnapshot('kb_two_phase', {
        jobId,
        phase: 'cheat_sheet',
        ok: false,
        reason: 'empty_or_short_cheat_sheet',
      })
    } else {
      logPaperSnapshot('kb_two_phase', {
        jobId,
        phase: 'cheat_sheet',
        ok: true,
        cheatSheetChars: cheatSheet.length,
      })
      const snap = await composeSnapshotFromCheatSheet(cheatSheet, title, model)
      if (snap) {
        logPaperSnapshot('kb_ok', {
          jobId,
          source: 'gemini_cheat_sheet_two_phase',
          overviewChars: snap.overview.length,
          valuesChars: snap.values.length,
        })
        console.log('paperKnowledgeBase: two-phase snapshot OK (cheat sheet not stored)')
        return {
          ...snap,
          source: 'gemini_cheat_sheet_two_phase',
          model: MODEL,
          generatedAt: new Date().toISOString(),
        }
      }
      logPaperSnapshot('kb_two_phase', {
        jobId,
        phase: 'compose_snapshot',
        ok: false,
        reason: 'parse_or_empty_overview_values',
      })
    }
  } catch (e) {
    logPaperSnapshot('kb_two_phase_error', { jobId, message: e.message, stack: e.stack?.slice?.(0, 500) })
    console.warn('paperKnowledgeBase: two-phase path failed, trying single-shot:', e.message)
  }

  try {
    const snap = await generateSingleShotSnapshot(sample, title, model)
    if (snap) {
      logPaperSnapshot('kb_ok', {
        jobId,
        source: 'gemini_pdf_reading_notes',
        path: 'single_shot_fallback',
        overviewChars: snap.overview.length,
        valuesChars: snap.values.length,
      })
      return {
        ...snap,
        source: 'gemini_pdf_reading_notes',
        model: MODEL,
        generatedAt: new Date().toISOString(),
      }
    }
    logPaperSnapshot('kb_failed', { jobId, reason: 'single_shot_empty_parse' })
  } catch (e) {
    logPaperSnapshot('kb_failed', { jobId, reason: 'single_shot_exception', message: e.message })
    console.error('paperKnowledgeBase: generatePaperReadingNotes failed:', e.message)
  }
  logPaperSnapshot('kb_failed', { jobId, reason: 'no_valid_snapshot' })
  return null
}
