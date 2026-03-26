/**
 * Unified multi-source PDF resolver.
 *
 * Given a paper object (with DOI, arXiv ID, URLs, source metadata), tries each
 * source in priority order until a valid PDF URL is found:
 *
 *   1. arXiv direct URL  (from arXiv ID or URL)
 *   2. Semantic Scholar   (openAccessPdf field already on the paper)
 *   3. OpenAlex           (openAccessUrl field already on the paper)
 *   4. CORE               (paper.downloadUrl or DOI-based discover endpoint)
 *   5. Unpaywall          (DOI-based lookup)
 *   6. Fallback           (DOI landing page -- not a PDF, but better than nothing)
 *
 * This module replaces the arXiv-only PDF URL construction that previously lived
 * inline in citation-jobs/process/route.js.
 */

import { resolveDoiToPdf } from './unpaywall.js';
import { resolveDoiViaCORE } from './core.js';

/**
 * Extract an arXiv ID from a paper object.
 * Returns null if not an arXiv paper.
 */
function extractArxivId(paper) {
  if (paper.arxivId) return paper.arxivId;

  const url = paper.url || '';
  const arxivMatch = url.match(/arxiv\.org(?:\/abs|\/pdf)?\/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
  if (arxivMatch) return arxivMatch[1];

  // Check links array
  if (paper.links?.urls) {
    for (const u of paper.links.urls) {
      const m = u.match(/arxiv\.org(?:\/abs|\/pdf)?\/(\d{4}\.\d{4,5}(?:v\d+)?)/i);
      if (m) return m[1];
    }
  }

  return null;
}

/**
 * Resolve a paper to a PDF URL using the multi-source chain.
 *
 * @param {object} paper - Paper object with doi, url, arxivId, openAccessPdfUrl, openAccessUrl, downloadUrl, links, etc.
 * @param {object} options - Optional configuration
 * @param {boolean} options.download - If true, also downloads the PDF and returns the buffer (default: false)
 * @param {number} options.timeout - HTTP timeout in ms (default: 15000)
 * @returns {Promise<{pdfUrl: string|null, resolvedVia: string, buffer: Buffer|null}>}
 */
export async function resolvePaperPdf(paper, options = {}) {
  const { download = false, timeout = 15000 } = options;

  // -------------------------------------------------------------------
  // 1. arXiv direct URL
  // -------------------------------------------------------------------
  const arxivId = extractArxivId(paper);
  if (arxivId) {
    const pdfUrl = `https://arxiv.org/pdf/${arxivId}.pdf`;
    console.log(`📄 PDF resolved via arXiv: ${pdfUrl}`);
    const result = { pdfUrl, resolvedVia: 'arxiv', buffer: null };
    if (download) result.buffer = await downloadPdf(pdfUrl, timeout);
    return result;
  }

  // -------------------------------------------------------------------
  // 2. Semantic Scholar openAccessPdf (already on the paper object)
  // -------------------------------------------------------------------
  const ssPdfUrl = paper.openAccessPdfUrl || paper.openAccessPdf?.url || null;
  if (ssPdfUrl) {
    console.log(`📄 PDF resolved via Semantic Scholar OA: ${ssPdfUrl}`);
    const result = { pdfUrl: ssPdfUrl, resolvedVia: 'semanticScholar', buffer: null };
    if (download) result.buffer = await downloadPdf(ssPdfUrl, timeout);
    if (!download || result.buffer) return result;
    // If download failed, continue to next source
    console.warn(`⚠️ Semantic Scholar PDF download failed, trying next source`);
  }

  // -------------------------------------------------------------------
  // 3. OpenAlex open access URL (already on the paper object)
  // -------------------------------------------------------------------
  const oaUrl = paper.openAccessUrl || null;
  if (oaUrl) {
    console.log(`📄 PDF resolved via OpenAlex OA: ${oaUrl}`);
    const result = { pdfUrl: oaUrl, resolvedVia: 'openalex', buffer: null };
    if (download) result.buffer = await downloadPdf(oaUrl, timeout);
    if (!download || result.buffer) return result;
    console.warn(`⚠️ OpenAlex PDF download failed, trying next source`);
  }

  // -------------------------------------------------------------------
  // 4. CORE -- use paper.downloadUrl if present, otherwise DOI lookup
  // -------------------------------------------------------------------
  const coreDownloadUrl = paper.downloadUrl || null;
  if (coreDownloadUrl) {
    console.log(`📄 PDF resolved via CORE downloadUrl: ${coreDownloadUrl}`);
    const result = { pdfUrl: coreDownloadUrl, resolvedVia: 'core', buffer: null };
    if (download) result.buffer = await downloadPdf(coreDownloadUrl, timeout);
    if (!download || result.buffer) return result;
    console.warn(`⚠️ CORE downloadUrl failed, trying CORE DOI discover`);
  }

  if (paper.doi) {
    try {
      const coreResult = await resolveDoiViaCORE(paper.doi);
      if (coreResult.downloadUrl) {
        console.log(`📄 PDF resolved via CORE discover: ${coreResult.downloadUrl}`);
        const result = { pdfUrl: coreResult.downloadUrl, resolvedVia: 'core_discover', buffer: null };
        if (download) result.buffer = await downloadPdf(coreResult.downloadUrl, timeout);
        if (!download || result.buffer) return result;
      }
    } catch (err) {
      console.warn(`⚠️ CORE DOI discover failed: ${err.message}`);
    }
  }

  // -------------------------------------------------------------------
  // 5. Unpaywall -- DOI-based lookup
  // -------------------------------------------------------------------
  if (paper.doi) {
    try {
      const upResult = await resolveDoiToPdf(paper.doi);
      if (upResult.pdfUrl) {
        console.log(`📄 PDF resolved via Unpaywall: ${upResult.pdfUrl}`);
        const result = { pdfUrl: upResult.pdfUrl, resolvedVia: 'unpaywall', buffer: null };
        if (download) result.buffer = await downloadPdf(upResult.pdfUrl, timeout);
        if (!download || result.buffer) return result;
      }
    } catch (err) {
      console.warn(`⚠️ Unpaywall lookup failed: ${err.message}`);
    }
  }

  // -------------------------------------------------------------------
  // 6. Direct PDF links in paper.links
  // -------------------------------------------------------------------
  if (paper.links?.urls) {
    const directPdf = paper.links.urls.find((u) => u.includes('.pdf'));
    if (directPdf) {
      console.log(`📄 PDF resolved via direct link: ${directPdf}`);
      const result = { pdfUrl: directPdf, resolvedVia: 'direct_link', buffer: null };
      if (download) result.buffer = await downloadPdf(directPdf, timeout);
      if (!download || result.buffer) return result;
    }
  }

  // -------------------------------------------------------------------
  // 7. DOI landing page fallback (not a PDF, but useful as a reference)
  // -------------------------------------------------------------------
  if (paper.doi) {
    const doiUrl = `https://doi.org/${paper.doi.replace(/^https?:\/\/doi\.org\//i, '')}`;
    console.log(`⚠️ No PDF found, falling back to DOI landing page: ${doiUrl}`);
    return { pdfUrl: null, resolvedVia: 'doi_landing', buffer: null, landingUrl: doiUrl };
  }

  console.log(`❌ No PDF source found for paper: "${paper.title}"`);
  return { pdfUrl: null, resolvedVia: 'none', buffer: null };
}

/**
 * Download a PDF from a URL and return the buffer.
 *
 * @param {string} url - The PDF URL
 * @param {number} timeout - HTTP timeout in ms
 * @returns {Promise<Buffer|null>}
 */
async function downloadPdf(url, timeout = 15000) {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      signal: AbortSignal.timeout(timeout),
    });

    if (!response.ok) {
      console.warn(`⚠️ PDF download HTTP ${response.status} for ${url}`);
      return null;
    }

    const contentType = response.headers.get('content-type') || '';
    // Some URLs redirect to HTML login pages rather than PDFs
    if (contentType.includes('text/html')) {
      console.warn(`⚠️ PDF URL returned HTML (possible paywall): ${url}`);
      return null;
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 1000) {
      console.warn(`⚠️ PDF too small (${buffer.length} bytes), likely not a real PDF: ${url}`);
      return null;
    }

    console.log(`✅ PDF downloaded: ${buffer.length} bytes from ${url}`);
    return buffer;
  } catch (err) {
    console.warn(`⚠️ PDF download failed for ${url}: ${err.message}`);
    return null;
  }
}

/**
 * Batch resolve PDFs for multiple papers.
 * Processes sequentially to respect rate limits on external APIs.
 *
 * @param {Array} papers - Array of paper objects
 * @param {object} options - Options passed to resolvePaperPdf
 * @returns {Promise<Map<string, {pdfUrl: string|null, resolvedVia: string}>>}
 */
export async function batchResolvePdfs(papers, options = {}) {
  const results = new Map();
  for (const paper of papers) {
    const key = paper.doi || paper.id || paper.title;
    const result = await resolvePaperPdf(paper, options);
    results.set(key, result);
  }
  return results;
}
