export function summarizeCalloutsByType(callouts) {
  const byType = {};
  for (const c of callouts || []) {
    const t = c?.type || "unknown";
    byType[t] = (byType[t] || 0) + 1;
  }
  return { total: (callouts || []).length, byType };
}

export function calloutMatchRate(totalCallouts, matchedCount) {
  if (!totalCallouts || totalCallouts < 1) return 0;
  return Math.min(1, Math.max(0, matchedCount / totalCallouts));
}
