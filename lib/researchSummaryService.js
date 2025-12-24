import { GoogleGenerativeAI } from "@google/generative-ai";
import { analyzeResearchGaps, generateFollowUpQuestions } from "./researchGapAnalysis.js";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

/**
 * Generate iterative summary after each search iteration
 * Used to refine subsequent searches and provide progress insights
 */
export async function generateIterativeSummary(query, results, searchHistory, iteration) {
  if (!results || results.length === 0) {
    return `Iteration ${iteration}: No papers found. Refining search strategy...`;
  }

  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });

  const topPapers = results.slice(0, 5);
  const paperTitles = topPapers.map(p => `- ${p.title || 'Untitled'} (${p.year || 'Unknown'})`).join('\n');

  const prompt = `After iteration ${iteration} of research search, generate a brief summary (2-3 sentences) that:

1. Describes what was found in this iteration
2. Highlights key themes or patterns
3. Suggests how to refine the next search

User query: "${query}"
Papers found this iteration: ${results.length}
Top papers:
${paperTitles}

${searchHistory.length > 0 ? `Previous iterations found: ${searchHistory.map(h => h.results.length).join(', ')} papers` : ''}

Generate a concise summary that helps understand progress and guide next steps. Be specific about themes and patterns discovered.`;

  try {
    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.6,
        maxOutputTokens: 300,
      },
    });

    return result.response.text().trim();
  } catch (error) {
    console.error('Error generating iterative summary:', error);
    return `Iteration ${iteration}: Found ${results.length} papers. Continuing search...`;
  }
}

/**
 * Generate comprehensive literature review-style summary
 * Framed to help researchers understand the field and position their work
 */
export async function generateLiteratureReviewSummary(query, papers, searchMetadata, gapAnalysis) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });

  // Prepare paper context - use top 30 papers by relevance (already sorted by caller)
  const topPapers = papers.slice(0, 30);
  const paperContext = topPapers.map((paper, index) => {
    const title = paper.title || 'Untitled';
    const year = paper.year || 'Unknown';
    const authors = Array.isArray(paper.authors) 
      ? paper.authors.slice(0, 2).map(a => typeof a === 'string' ? a : `${a.given || ''} ${a.family || ''}`).join(', ')
      : (paper.authors || 'Unknown');
    const abstract = (paper.abstract || paper.excerpt || '').substring(0, 200);
    
    return `${index + 1}. ${title} (${year}) - ${authors}
   ${abstract}${abstract.length >= 200 ? '...' : ''}`;
  }).join('\n\n');

  const sources = [...new Set(papers.map(p => p.source || 'unknown'))];
  const yearRange = papers.length > 0 ? {
    min: Math.min(...papers.map(p => parseInt(p.year) || 0).filter(y => y > 0)),
    max: Math.max(...papers.map(p => parseInt(p.year) || 0).filter(y => y > 0))
  } : null;

  const prompt = `You are writing a comprehensive literature review summary to help researchers understand the current state of research and identify where their work can contribute.

CRITICAL: Stay focused on the user's query: "${query}"
- All analysis must be directly relevant to this specific research topic
- Do not deviate into tangential or loosely related areas
- The top 30 papers provided are already sorted by relevance to this query
- Keep the summary tightly aligned with what the user asked about

Research Topic: "${query}"

Papers Analyzed: ${papers.length} papers from ${sources.join(', ')} (top 30 by relevance to query)
${yearRange ? `Publication Years: ${yearRange.min} - ${yearRange.max}` : ''}

Key Papers (sorted by relevance to query):
${paperContext}

${gapAnalysis ? `Research Gaps Identified:
${gapAnalysis.gaps?.slice(0, 5).map(g => `- ${g}`).join('\n') || 'Various gaps identified'}

Unexplored Areas:
${gapAnalysis.unexploredAreas?.slice(0, 3).map(a => `- ${a}`).join('\n') || 'Several areas need exploration'}` : ''}

Generate a literature review summary structured as follows:

**Title**: A clear, descriptive title for this research overview

**Introduction (Prelude)**: 2-3 sentences that:
- Set the context for this research area
- Explain why this topic matters
- Frame the current state of knowledge
- Help researchers understand where they're entering the field

**Current State of Research (Key Findings)**: 4-6 sentences covering:
- What the field currently knows
- Main themes and approaches found
- Key contributions and findings
- How research has evolved
- Current consensus and debates

**Challenges & Limitations**: 3-4 sentences about:
- What current research struggles with
- Methodological limitations
- Theoretical gaps
- Practical constraints
- Areas where understanding is incomplete

**Future Directions & Opportunities**: 3-4 sentences highlighting:
- Where the field is heading
- Promising research directions
- Opportunities for new contributions
- How researchers can advance the field
- Specific areas that need attention

**Conclusion**: 2-3 sentences that:
- Synthesize the research landscape
- Emphasize opportunities for contribution
- Help researchers understand how their work fits
- Encourage meaningful research contributions

Write in an academic but accessible tone. Frame everything to help researchers understand:
1. Where the field stands
2. What's been done
3. What's missing
4. Where they can contribute

Return as JSON:
{
  "title": "...",
  "prelude": "...",
  "keyFindings": "...",
  "challengesAndLimitations": "...",
  "futureDirections": "...",
  "conclusion": "..."
}`;

  try {
    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 3000,
        responseMimeType: "application/json",
      },
    });

    const responseText = result.response.text();
    const cleanedText = responseText
      .replace(/```json\s*/g, '')
      .replace(/```\s*/g, '')
      .trim();

    let summary;
    try {
      summary = JSON.parse(cleanedText);
    } catch (parseError) {
      console.error('Error parsing literature review summary:', parseError);
      // Fallback summary
      summary = generateFallbackSummary(query, papers, gapAnalysis);
    }

    // Ensure all required fields exist
    return {
      title: summary.title || `${query}: Research Overview`,
      prelude: summary.prelude || `This literature review examines ${papers.length} papers on ${query}.`,
      keyFindings: summary.keyFindings || summary.currentStateOfResearch || "Research findings are available.",
      challengesAndLimitations: summary.challengesAndLimitations || "Various challenges exist in this research area.",
      futureDirections: summary.futureDirections || "Future research directions are emerging.",
      conclusion: summary.conclusion || "This research area offers opportunities for meaningful contributions."
    };
  } catch (error) {
    console.error('Error generating literature review summary:', error);
    return generateFallbackSummary(query, papers, gapAnalysis);
  }
}

/**
 * Generate fallback summary if AI generation fails
 */
function generateFallbackSummary(query, papers, gapAnalysis) {
  const sources = [...new Set(papers.map(p => p.source || 'unknown'))];
  const yearRange = papers.length > 0 ? {
    min: Math.min(...papers.map(p => parseInt(p.year) || 0).filter(y => y > 0)),
    max: Math.max(...papers.map(p => parseInt(p.year) || 0).filter(y => y > 0))
  } : null;

  return {
    title: `${query}: Research Overview`,
    prelude: `This analysis examines ${papers.length} papers on ${query} from ${sources.join(', ')} sources${yearRange ? `, published between ${yearRange.min} and ${yearRange.max}` : ''}.`,
    keyFindings: `The research reveals multiple approaches and findings related to ${query}. Key themes emerge across the literature, showing both established knowledge and emerging directions.`,
    challengesAndLimitations: gapAnalysis?.gaps?.length > 0 
      ? `Current research faces several challenges: ${gapAnalysis.gaps.slice(0, 3).join('; ')}.`
      : "Various methodological and theoretical challenges exist in this research area.",
    futureDirections: gapAnalysis?.opportunities?.length > 0
      ? `Promising directions include: ${gapAnalysis.opportunities.slice(0, 3).join('; ')}.`
      : "Future research can build on existing findings and explore new directions.",
    conclusion: `This research area presents opportunities for meaningful contributions. Understanding the current landscape helps researchers identify where their work can advance the field.`
  };
}

/**
 * Generate enhanced summary with gap analysis and follow-up questions
 */
export async function generateEnhancedSummaryWithGaps(query, papers, searchMetadata) {
  // Generate gap analysis
  const gapAnalysis = await analyzeResearchGaps(papers, query);

  // Generate literature review summary
  const summary = await generateLiteratureReviewSummary(query, papers, searchMetadata, gapAnalysis);

  // Generate follow-up questions
  const followUpQuestions = await generateFollowUpQuestions(query, papers, gapAnalysis, summary);

  return {
    ...summary,
    researchGaps: gapAnalysis.gaps || [],
    unexploredAreas: gapAnalysis.unexploredAreas || [],
    opportunities: gapAnalysis.opportunities || [],
    methodologicalGaps: gapAnalysis.methodologicalGaps || [],
    theoreticalGaps: gapAnalysis.theoreticalGaps || [],
    gapAnalysisSummary: gapAnalysis.summary || '',
    followUpQuestions: followUpQuestions || []
  };
}

