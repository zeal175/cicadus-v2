/**
 * Browser-only helper: sends IANA zone as `x-timezone` when edge headers are absent
 * (local dev, or proxies that strip cf-timezone).
 */
export function getBrowserTimeZoneHeader() {
  if (typeof Intl === "undefined") return {};
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && typeof tz === "string") return { "x-timezone": tz };
  } catch {
    /* ignore */
  }
  return {};
}
