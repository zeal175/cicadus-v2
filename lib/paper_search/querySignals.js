const RECENCY_TERMS = [
  /\brecent\b/i,
  /\blatest\b/i,
  /\bnew(?:est)?\b/i,
  /\bcurrent\b/i,
  /\bcutting[-\s]?edge\b/i,
  /\bstate[-\s]?of[-\s]?the[-\s]?art\b/i,
  /\bemerging\b/i,
  /\bup[-\s]?to[-\s]?date\b/i,
];

const BROAD_TOPIC_TERMS = new Set([
  "ai",
  "artificial intelligence",
  "machine learning",
  "deep learning",
  "llm",
  "llms",
  "large language models",
  "nlp",
  "computer vision",
  "climate change",
  "healthcare",
  "education",
  "blockchain",
  "robotics",
  "cybersecurity",
  "quantum computing",
]);

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "about",
  "based",
  "best",
  "by",
  "for",
  "from",
  "give",
  "how",
  "in",
  "is",
  "latest",
  "me",
  "new",
  "of",
  "on",
  "paper",
  "papers",
  "recent",
  "research",
  "show",
  "studies",
  "study",
  "the",
  "to",
  "using",
  "with",
]);

function currentYear() {
  return new Date().getFullYear();
}

export function paperAgeYears(year, now = currentYear()) {
  const parsed = Number(year);
  if (!Number.isFinite(parsed) || parsed < 1900) return null;
  return now - parsed;
}

/**
 * 0–1 recency weight. Always prefers the last ~5 years; explicit "recent"
 * queries keep the stronger existing curve.
 */
export function getRecencyBiasScore(year, { wantsRecent = false, now = currentYear() } = {}) {
  const age = paperAgeYears(year, now);
  if (age == null) return 0;

  if (wantsRecent) {
    if (age <= 2) return 1;
    if (age <= 5) return 0.75;
    if (age <= 10) return 0.35;
    return 0;
  }

  if (age <= 0) return 1;
  if (age <= 2) return 0.9;
  if (age <= 5) return 0.55;
  if (age <= 10) return 0.2;
  return 0;
}

/** Additive intent-ranking points. Topic match still dominates (title/abstract 30–50). */
export function getRecencyBiasPoints(year, options = {}) {
  const unit = getRecencyBiasScore(year, options);
  return unit * (options.wantsRecent ? 22 : 16);
}

function contentWords(query) {
  return String(query || "")
    .toLowerCase()
    .replace(/[^\w\s+-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

export function detectRecencyIntent(query) {
  const text = String(query || "");
  const lower = text.toLowerCase();
  const thisYear = currentYear();

  const lastYearsMatch = lower.match(/\blast\s+(\d{1,2})\s+years?\b/);
  if (lastYearsMatch) {
    const parsed = Number.parseInt(lastYearsMatch[1], 10);
    return {
      wantsRecent: true,
      windowYears: Math.max(1, Math.min(parsed || 3, 10)),
      startYear: thisYear - Math.max(1, Math.min(parsed || 3, 10)),
      endYear: thisYear,
      reason: "last-years",
    };
  }

  const sinceYearMatch = lower.match(/\bsince\s+(20\d{2}|19\d{2})\b/);
  if (sinceYearMatch) {
    const startYear = Math.min(Number.parseInt(sinceYearMatch[1], 10), thisYear);
    return {
      wantsRecent: true,
      windowYears: Math.max(1, thisYear - startYear),
      startYear,
      endYear: thisYear,
      reason: "since-year",
    };
  }

  const plusYearMatch = lower.match(/\b(20\d{2}|19\d{2})\s*\+\b/);
  if (plusYearMatch) {
    const startYear = Math.min(Number.parseInt(plusYearMatch[1], 10), thisYear);
    return {
      wantsRecent: true,
      windowYears: Math.max(1, thisYear - startYear),
      startYear,
      endYear: thisYear,
      reason: "year-plus",
    };
  }

  const explicitYears = [...lower.matchAll(/\b(20\d{2}|19\d{2})\b/g)]
    .map((match) => Number.parseInt(match[1], 10))
    .filter((year) => year <= thisYear && year >= thisYear - 5);
  if (explicitYears.length > 0) {
    const startYear = Math.min(...explicitYears);
    return {
      wantsRecent: true,
      windowYears: Math.max(1, thisYear - startYear),
      startYear,
      endYear: thisYear,
      reason: "explicit-recent-year",
    };
  }

  if (RECENCY_TERMS.some((pattern) => pattern.test(text))) {
    const windowYears = 3;
    return {
      wantsRecent: true,
      windowYears,
      startYear: thisYear - windowYears,
      endYear: thisYear,
      reason: "recency-term",
    };
  }

  return {
    wantsRecent: false,
    windowYears: null,
    startYear: null,
    endYear: null,
    reason: null,
  };
}

export function scoreQueryVagueness(query) {
  const normalized = String(query || "").toLowerCase().replace(/\s+/g, " ").trim();
  const words = contentWords(normalized);
  const hasConnector = /\b(for|using|with|in|on|versus|vs|compared|effect|impact|relationship|detection|prediction|classification|evaluation)\b/i.test(
    normalized
  );
  const hasMethodSignal = /\b(method|framework|model|algorithm|approach|architecture|survey|review|benchmark|dataset|clinical|empirical|experimental)\b/i.test(
    normalized
  );
  const isBroadTopic = BROAD_TOPIC_TERMS.has(normalized) || [...BROAD_TOPIC_TERMS].some((term) => normalized === `recent ${term}`);

  let score = 0;
  if (words.length <= 1) score += 0.55;
  else if (words.length <= 3) score += 0.35;
  else if (words.length <= 5) score += 0.15;

  if (isBroadTopic) score += 0.35;
  if (!hasConnector) score += 0.15;
  if (!hasMethodSignal) score += 0.1;
  if (words.length >= 7 && hasConnector) score -= 0.25;
  if (hasMethodSignal && hasConnector) score -= 0.15;

  const boundedScore = Math.max(0, Math.min(1, score));
  const level = boundedScore >= 0.65 ? "vague" : boundedScore >= 0.35 ? "medium" : "specific";

  return {
    score: boundedScore,
    level,
    contentWordCount: words.length,
  };
}

export function essentialCountFromVagueness(levelOrSignal) {
  const level = typeof levelOrSignal === "string" ? levelOrSignal : levelOrSignal?.level;

  if (level === "vague") {
    return { min: 7, max: 10 };
  }

  if (level === "medium") {
    return { min: 5, max: 8 };
  }

  return { min: 5, max: 5 };
}

export function getQuerySignals(query) {
  const recency = detectRecencyIntent(query);
  const vagueness = scoreQueryVagueness(query);
  const essentialCounts = essentialCountFromVagueness(vagueness);

  return {
    recency,
    vagueness,
    essentialCounts,
  };
}
