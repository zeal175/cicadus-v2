/**
 * Unpaywall API integration.
 * Resolves DOIs to open access PDF URLs using the Unpaywall database (30M+ OA articles).
 *
 * API: GET https://api.unpaywall.org/v2/{doi}?email={email}
 * Free: only requires a valid email address (UNPAYWALL_EMAIL env var).
 *
 * This module is primarily used by pdfResolver.js to find open access PDFs
 * for papers discovered via Scopus, Crossref, OpenAlex, PubMed, etc.
 */

import axios from 'axios';

const UNPAYWALL_BASE = 'https://api.unpaywall.org/v2';
const MIN_REQUEST_INTERVAL_MS = 100;
let lastRequestTime = 0;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getEmail() {
  return process.env.UNPAYWALL_EMAIL || '';
}

/**
 * Resolve a DOI to an open access PDF URL via Unpaywall.
 *
 * @param {string} doi - The DOI to resolve (e.g. "10.1109/ACCESS.2023.1234567")
 * @returns {Promise<{pdfUrl: string|null, oaStatus: string|null, source: string, host: string|null}>}
 */
export async function resolveDoiToPdf(doi) {
  if (!doi) return { pdfUrl: null, oaStatus: null, source: 'unpaywall', host: null };

  const email = getEmail();
  if (!email) {
    console.warn('⚠️ UNPAYWALL_EMAIL not set. Skipping Unpaywall lookup.');
    return { pdfUrl: null, oaStatus: null, source: 'unpaywall', host: null };
  }

  // Clean DOI - strip leading https://doi.org/ if present
  const cleanDoi = doi.replace(/^https?:\/\/doi\.org\//i, '').trim();
  if (!cleanDoi) return { pdfUrl: null, oaStatus: null, source: 'unpaywall', host: null };

  try {
    // Throttle requests
    const now = Date.now();
    const elapsed = now - lastRequestTime;
    if (elapsed < MIN_REQUEST_INTERVAL_MS) {
      await delay(MIN_REQUEST_INTERVAL_MS - elapsed);
    }
    lastRequestTime = Date.now();

    const url = `${UNPAYWALL_BASE}/${encodeURIComponent(cleanDoi)}`;
    console.log(`🔓 Unpaywall lookup: ${cleanDoi}`);

    const response = await axios.get(url, {
      params: { email },
      timeout: 10000,
      headers: {
        'User-Agent': 'Cicadus-Research/1.0 (https://cicadus.ai)',
      },
    });

    const data = response.data;
    if (!data) {
      return { pdfUrl: null, oaStatus: null, source: 'unpaywall', host: null };
    }

    const oaStatus = data.oa_status || null; // 'gold', 'green', 'hybrid', 'bronze', 'closed'
    const bestLocation = data.best_oa_location;

    if (bestLocation && bestLocation.url_for_pdf) {
      console.log(`✅ Unpaywall found PDF for ${cleanDoi}: ${bestLocation.url_for_pdf} (${oaStatus})`);
      return {
        pdfUrl: bestLocation.url_for_pdf,
        oaStatus,
        source: 'unpaywall',
        host: bestLocation.host_type || null, // 'publisher', 'repository'
      };
    }

    // Try other OA locations if best_oa_location has no PDF
    if (data.oa_locations && Array.isArray(data.oa_locations)) {
      for (const loc of data.oa_locations) {
        if (loc.url_for_pdf) {
          console.log(`✅ Unpaywall found alternate PDF for ${cleanDoi}: ${loc.url_for_pdf} (${oaStatus})`);
          return {
            pdfUrl: loc.url_for_pdf,
            oaStatus,
            source: 'unpaywall',
            host: loc.host_type || null,
          };
        }
      }
    }

    console.log(`⚠️ Unpaywall: no PDF URL for ${cleanDoi} (status: ${oaStatus})`);
    return { pdfUrl: null, oaStatus, source: 'unpaywall', host: null };
  } catch (error) {
    if (error.response?.status === 404) {
      // DOI not found in Unpaywall - this is normal for many papers
      return { pdfUrl: null, oaStatus: 'not_found', source: 'unpaywall', host: null };
    }
    if (error.response?.status === 422) {
      console.warn(`⚠️ Unpaywall: invalid DOI format: ${cleanDoi}`);
      return { pdfUrl: null, oaStatus: 'invalid_doi', source: 'unpaywall', host: null };
    }
    console.error(`❌ Unpaywall error for ${cleanDoi}: ${error.message}`);
    return { pdfUrl: null, oaStatus: null, source: 'unpaywall', host: null };
  }
}

/**
 * Batch resolve multiple DOIs. Processes sequentially to respect rate limits.
 *
 * @param {string[]} dois - Array of DOIs to resolve
 * @returns {Promise<Map<string, {pdfUrl: string|null, oaStatus: string|null}>>}
 */
export async function batchResolve(dois) {
  const results = new Map();
  for (const doi of dois) {
    if (!doi) continue;
    const result = await resolveDoiToPdf(doi);
    results.set(doi, result);
  }
  return results;
}
