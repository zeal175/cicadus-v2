/**
 * Quality filtering and ranking system for research papers
 * Provides enhanced quality metrics and ranking algorithms
 */

/**
 * Calculate quality score for a paper
 * Combines multiple factors: citations, recency, venue quality, etc.
 */
export function calculateQualityScore(paper) {
  let score = 0;
  const factors = {
    citationCount: 0,
    recency: 0,
    venueQuality: 0,
    abstractQuality: 0,
    peerReviewStatus: 0,
    sourceReliability: 0
  };

  // Citation count (0-30 points) - Log-scaled for better field normalization
  const citationCount = paper.citationCount || paper.citedByCount || 0;
  // Use log scale: log(citations + 1) to normalize across fields
  // Max score at 100+ citations, but scales more fairly for lower counts
  if (citationCount === 0) {
    factors.citationCount = 0;
  } else {
    // Log scale: log10(citations + 1) * 10, capped at 30
    const logScore = Math.log10(citationCount + 1) * 10;
    factors.citationCount = Math.min(30, Math.round(logScore));
  }

  // Recency (0-20 points) - Non-linear curve (recent papers weighted more)
  const currentYear = new Date().getFullYear();
  const paperYear = parseInt(paper.year) || 0;
  const age = currentYear - paperYear;
  
  // Non-linear recency curve: exponential decay for older papers
  if (age <= 1) {
    factors.recency = 20; // Very recent (last year)
  } else if (age <= 2) {
    factors.recency = 18; // Recent (2 years)
  } else if (age <= 3) {
    factors.recency = 16; // Recent (3 years)
  } else if (age <= 5) {
    factors.recency = 12; // Moderately recent (4-5 years)
  } else if (age <= 10) {
    // Exponential decay: 10 * e^(-0.15 * (age - 5))
    factors.recency = Math.max(5, Math.round(10 * Math.exp(-0.15 * (age - 5))));
  } else if (age <= 20) {
    // Further decay for older papers
    factors.recency = Math.max(2, Math.round(5 * Math.exp(-0.1 * (age - 10))));
  } else {
    factors.recency = 1; // Historical (>20 years)
  }

  // Venue quality (0-20 points)
  const venue = paper.venue || paper.journal || paper.publicationVenue || '';
  const venueLower = venue.toLowerCase();
  
  // Top-tier venues (conferences/journals)
  const topTierVenues = [
    'nature', 'science', 'cell', 'lancet', 'nejm', 'ieee', 'acm', 'nips', 'neurips',
    'icml', 'iclr', 'aaai', 'ijcai', 'cvpr', 'iccv', 'eccv', 'acl', 'emnlp', 'naacl'
  ];
  
  if (topTierVenues.some(v => venueLower.includes(v))) {
    factors.venueQuality = 20;
  } else if (venue && venue.length > 0) {
    // Check for journal indicators
    if (venueLower.includes('journal') || venueLower.includes('proceedings')) {
      factors.venueQuality = 12;
    } else {
      factors.venueQuality = 8;
    }
  }

  // Abstract quality (0-15 points)
  const abstract = paper.abstract || '';
  if (abstract.length > 200) {
    factors.abstractQuality = 15;
  } else if (abstract.length > 100) {
    factors.abstractQuality = 10;
  } else if (abstract.length > 50) {
    factors.abstractQuality = 5;
  }

  // Peer review status (0-10 points)
  // Assume peer-reviewed if from reputable source
  const source = paper.source || '';
  const peerReviewedSources = ['crossref', 'pubmed', 'semantic scholar', 'openalex'];
  if (peerReviewedSources.some(s => source.toLowerCase().includes(s))) {
    factors.peerReviewStatus = 10;
  } else if (source.toLowerCase().includes('arxiv')) {
    factors.peerReviewStatus = 5; // Preprint
  }

  // Source reliability (0-5 points)
  const reliableSources = ['semantic scholar', 'crossref', 'pubmed', 'openalex'];
  if (reliableSources.some(s => source.toLowerCase().includes(s))) {
    factors.sourceReliability = 5;
  } else if (source.toLowerCase().includes('arxiv')) {
    factors.sourceReliability = 3;
  } else {
    factors.sourceReliability = 1;
  }

  // Calculate total score (0-100)
  score = Object.values(factors).reduce((sum, val) => sum + val, 0);
  
  // Normalize to 0-1 scale
  const normalizedScore = score / 100;

  return {
    qualityScore: normalizedScore,
    rawScore: score,
    factors,
    tier: getQualityTier(normalizedScore),
    isHeuristic: true, // Mark as heuristic, not absolute truth
    indicators: {
      venueTier: factors.venueQuality >= 15 ? 'top-tier' : factors.venueQuality >= 10 ? 'mid-tier' : 'other',
      citationVelocity: citationCount > 50 ? 'high' : citationCount > 20 ? 'medium' : 'low',
      recentImpact: age <= 3 && citationCount > 10,
      peerReviewStatus: factors.peerReviewStatus >= 10 ? 'peer-reviewed' : factors.peerReviewStatus >= 5 ? 'preprint' : 'unknown'
    }
  };
}

/**
 * Get quality tier based on score
 */
function getQualityTier(score) {
  if (score >= 0.8) return 'excellent';
  if (score >= 0.65) return 'high';
  if (score >= 0.5) return 'good';
  if (score >= 0.35) return 'fair';
  return 'basic';
}

/**
 * Rank papers by quality and relevance
 */
export function rankPapersByQuality(papers, userQuery) {
  // Calculate quality scores
  const papersWithScores = papers.map(paper => ({
    ...paper,
    qualityMetrics: calculateQualityScore(paper)
  }));

  // Sort by combined quality and relevance
  const ranked = papersWithScores.sort((a, b) => {
    // Primary: Quality score
    const qualityDiff = b.qualityMetrics.qualityScore - a.qualityMetrics.qualityScore;
    if (Math.abs(qualityDiff) > 0.1) {
      return qualityDiff;
    }

    // Secondary: Relevance score (if available)
    const relevanceA = a.relevanceScore || 0;
    const relevanceB = b.relevanceScore || 0;
    if (Math.abs(relevanceA - relevanceB) > 0.1) {
      return relevanceB - relevanceA;
    }

    // Tertiary: Citation count
    const citationsA = a.citationCount || a.citedByCount || 0;
    const citationsB = b.citationCount || b.citedByCount || 0;
    if (citationsA !== citationsB) {
      return citationsB - citationsA;
    }

    // Quaternary: Recency
    const yearA = parseInt(a.year) || 0;
    const yearB = parseInt(b.year) || 0;
    return yearB - yearA;
  });

  return ranked;
}

/**
 * Down-rank papers by quality (don't filter - just mark low-confidence)
 * Returns papers with quality metrics and confidence labels
 */
export function rankPapersByQualityWithConfidence(papers) {
  return papers.map(paper => {
    const metrics = calculateQualityScore(paper);
    const qualityScore = metrics.qualityScore;
    
    // Mark low-quality papers but don't filter them out
    let confidence = 'high';
    let confidenceLabel = '';
    
    if (qualityScore < 0.25) {
      confidence = 'low';
      confidenceLabel = 'Low signal';
    } else if (qualityScore < 0.35) {
      confidence = 'medium';
      confidenceLabel = 'Moderate signal';
    }
    
    return {
      ...paper,
      qualityMetrics: {
        ...metrics,
        confidence,
        confidenceLabel
      }
    };
  });
}

/**
 * Filter papers by quality threshold (DEPRECATED - use rankPapersByQualityWithConfidence instead)
 * Kept for backward compatibility but should not be used for filtering
 */
export function filterPapersByQuality(papers, minQualityScore = 0.3) {
  console.warn('filterPapersByQuality is deprecated - use rankPapersByQualityWithConfidence instead');
  return papers.filter(paper => {
    const metrics = calculateQualityScore(paper);
    return metrics.qualityScore >= minQualityScore;
  });
}

/**
 * Group papers by quality tiers
 */
export function groupPapersByQualityTier(papers) {
  const papersWithScores = papers.map(paper => ({
    ...paper,
    qualityMetrics: calculateQualityScore(paper)
  }));

  const tiers = {
    excellent: [],
    high: [],
    good: [],
    fair: [],
    basic: []
  };

  papersWithScores.forEach(paper => {
    const tier = paper.qualityMetrics.tier;
    if (tiers[tier]) {
      tiers[tier].push(paper);
    }
  });

  return tiers;
}

