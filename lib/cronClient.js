/**
 * Client-side helpers for triggering server-side cron flows
 * These call /api/cron/trigger which holds the secret on the server.
 */

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) {
    const message = data?.error || res.statusText || 'Request failed';
    throw new Error(message);
  }
  return data;
}

export async function triggerResearchCron(query, filters = {}) {
  if (!query || typeof query !== 'string') {
    throw new Error('query is required');
  }
  return postJson('/api/cron/trigger', {
    type: 'research',
    query,
    filters
  });
}

export async function triggerCitationCronById(id, refresh = false) {
  if (!id || typeof id !== 'string') {
    throw new Error('id is required');
  }
  return postJson('/api/cron/trigger', {
    type: 'citations',
    id,
    refresh
  });
}

export async function triggerCitationCronBySearch(search, refresh = false) {
  if (!search || typeof search !== 'string') {
    throw new Error('search is required');
  }
  return postJson('/api/cron/trigger', {
    type: 'citations',
    search,
    refresh
  });
}
