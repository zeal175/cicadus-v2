/**
 * Optional local debug ingest (e.g. NDJSON / agent tooling on port 7242).
 * Off by default — does not run fetch unless enabled (avoids noise and any edge-case issues).
 *
 * Enable: LOCAL_DEBUG_INGEST=true
 * Optional URL override: LOCAL_DEBUG_INGEST_URL=http://127.0.0.1:7242/ingest/...
 */
export function debugIngest(payload) {
  if (process.env.LOCAL_DEBUG_INGEST !== 'true') return;
  const url =
    process.env.LOCAL_DEBUG_INGEST_URL ||
    'http://127.0.0.1:7242/ingest/7176a970-5c5f-4c6f-b65b-5e465e5cc164';
  try {
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, timestamp: Date.now() }),
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}
