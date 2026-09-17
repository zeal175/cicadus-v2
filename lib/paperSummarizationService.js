import { GoogleGenerativeAI } from "@google/generative-ai";
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ Missing Supabase environment variables for paper summarization');
}

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

const HIGH_SIGNAL_SECTIONS = ['abstract', 'introduction', 'results', 'discussion', 'conclusion'];

async function getRichContent(savedPaperId, citationTree) {
  const { data: pages } = await supabaseAdmin
    .from('paper_pages')
    .select('content, section_type, page_number')
    .eq('saved_paper_id', savedPaperId)
    .in('section_type', HIGH_SIGNAL_SECTIONS)
    .order('page_number', { ascending: true });

  if (pages?.length > 0) {
    return pages
      .map(p => `[${p.section_type.toUpperCase()}]\n${p.content}`)
      .join('\n\n')
      .slice(0, 5000);
  }
  return (citationTree?.pdfContent || '').slice(0, 5000);
}

/**
 * Generate a RAG-optimized summary for a saved paper
 * @param {string} savedPaperId - The saved paper ID
 * @param {Object} citationTree - The citation tree data
 * @param {string} userId - The user ID
 * @returns {Promise<Object>} - The generated summary
 */
export async function generatePaperSummary(savedPaperId, citationTree, userId) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY environment variable not set');
    }

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    // Extract key information from citation tree
    const title = citationTree?.title || 'Untitled Paper';
    const abstract = citationTree?.abstract || citationTree?.description || '';

    // Ensure authors is always an array
    let authors = citationTree?.authors || [];
    if (!Array.isArray(authors)) {
      if (typeof authors === 'string') {
        authors = authors.split(',').map(a => a.trim()).filter(a => a.length > 0);
      } else {
        authors = [];
      }
    }

    const year = citationTree?.year || null;

    // Prefer structured high-signal sections from paper_pages over raw pdfContent
    const richContent = await getRichContent(savedPaperId, citationTree);

    // Build prompt for summarization
    const summaryPrompt = `You are creating a RAG-optimized summary for a research paper. This summary will be used for semantic search to match user queries with relevant papers.

Paper Information:
Title: ${title}
Authors: ${authors.length > 0 ? authors.join(', ') : 'Unknown'}
Year: ${year || 'Unknown'}

Abstract:
${abstract}

${richContent ? `\nPaper Content (key sections):\n${richContent}` : ''}

Create a comprehensive summary that includes:
1. A concise summary paragraph (2-3 sentences) covering the main topic, methodology, and key findings
2. A list of 5-10 key points that would help match this paper to user queries (focus on concepts, methods, findings, applications)
3. Important technical terms and domain-specific vocabulary
4. Main contributions and innovations
5. A structured synthesis card with exactly four fields:
   - research_question: The central question or hypothesis the paper addresses (1-2 sentences)
   - methodology: How the study was conducted (study design, data, methods — 1-2 sentences)
   - key_finding: The most important result or conclusion (1-2 sentences)
   - limitation: The main constraint, gap, or caveat acknowledged by the authors (1-2 sentences)

Format your response as JSON:
{
  "summary": "2-3 sentence summary paragraph",
  "keyPoints": ["point 1", "point 2", ...],
  "technicalTerms": ["term1", "term2", ...],
  "contributions": ["contribution 1", "contribution 2", ...],
  "synthesisCard": {
    "research_question": "...",
    "methodology": "...",
    "key_finding": "...",
    "limitation": "..."
  }
}`;

    console.log(`📝 Generating summary for paper: ${title}`);

    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: summaryPrompt }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 2000,
      },
    });

    const responseText = result.response.text();

    // Parse JSON response
    let summaryData;
    try {
      // Strip markdown code fences, then extract the outermost JSON object
      let cleanedText = responseText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```\s*$/i, '')
        .trim();
      // If there's surrounding prose, pull out just the JSON object
      const jsonMatch = cleanedText.match(/\{[\s\S]*\}/);
      if (jsonMatch) cleanedText = jsonMatch[0];
      summaryData = JSON.parse(cleanedText);
    } catch (parseError) {
      console.warn('Failed to parse JSON response, building fallback');
      // Build a minimal synthesis card so the column is never left null
      const fallbackSynthesis = {
        research_question: abstract ? abstract.substring(0, 200) : `Research question from: ${title}`,
        methodology: "See paper for methodological details.",
        key_finding: abstract ? abstract.substring(0, 200) : "See paper for key findings.",
        limitation: "See paper for limitations.",
      };
      summaryData = {
        summary: responseText.substring(0, 500),
        keyPoints: extractKeyPointsFromText(responseText),
        technicalTerms: [],
        contributions: [],
        synthesisCard: fallbackSynthesis,
      };
    }

    // Build full summary text for storage
    const summaryText = `${summaryData.summary}\n\nKey Points:\n${summaryData.keyPoints.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n\nContributions:\n${summaryData.contributions.map((c, i) => `${i + 1}. ${c}`).join('\n')}`;

    // Store summary in database
    const { data, error } = await supabaseAdmin
      .from('paper_summaries')
      .upsert({
        saved_paper_id: savedPaperId,
        user_id: userId,
        summary_text: summaryText,
        key_points: summaryData.keyPoints,
        synthesis_card: summaryData.synthesisCard || null,
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'saved_paper_id'
      })
      .select()
      .single();

    if (error) {
      console.error('Error storing paper summary:', error);
      throw error;
    }

    console.log(`✅ Summary generated and stored for paper: ${title}`);

    return {
      id: data.id,
      savedPaperId,
      summary: summaryData.summary,
      keyPoints: summaryData.keyPoints,
      technicalTerms: summaryData.technicalTerms || [],
      contributions: summaryData.contributions || [],
      synthesisCard: summaryData.synthesisCard || null
    };

  } catch (error) {
    console.error('Error generating paper summary:', error);
    throw error;
  }
}

/**
 * Extract key points from text when JSON parsing fails
 */
function extractKeyPointsFromText(text) {
  const lines = text.split('\n').filter(line => line.trim());
  const keyPoints = [];
  
  for (const line of lines) {
    // Look for numbered or bulleted points
    const match = line.match(/^[\d\-\*•]\s*(.+)$/);
    if (match && match[1].length > 10) {
      keyPoints.push(match[1].trim());
    }
    if (keyPoints.length >= 10) break;
  }
  
  return keyPoints.length > 0 ? keyPoints : [text.substring(0, 200)];
}

/**
 * Get summary for a saved paper
 * @param {string} savedPaperId - The saved paper ID
 * @returns {Promise<Object|null>} - The summary or null if not found
 */
export async function getPaperSummary(savedPaperId) {
  try {
    const { data, error } = await supabaseAdmin
      .from('paper_summaries')
      .select('*')
      .eq('saved_paper_id', savedPaperId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        // No summary found
        return null;
      }
      throw error;
    }

    return data;
  } catch (error) {
    console.error('Error getting paper summary:', error);
    throw error;
  }
}

/**
 * Update summaries for all papers in a project
 * @param {string} projectId - The project ID
 * @returns {Promise<void>}
 */
export async function updateProjectSummaries(projectId) {
  try {
    // Get all papers in the project
    const { data: projectPapers, error: projectError } = await supabaseAdmin
      .from('project_papers')
      .select('saved_paper_id, project_id')
      .eq('project_id', projectId);

    if (projectError) {
      throw projectError;
    }

    // Get saved papers data
    const savedPaperIds = projectPapers.map(pp => pp.saved_paper_id);
    
    if (savedPaperIds.length === 0) {
      console.log(`No papers in project ${projectId} to summarize`);
      return;
    }

    const { data: savedPapers, error: papersError } = await supabaseAdmin
      .from('saved_papers')
      .select('*')
      .in('id', savedPaperIds);

    if (papersError) {
      throw papersError;
    }

    console.log(`📝 Updating summaries for ${savedPapers.length} papers in project ${projectId}`);

    // Generate summaries for papers that don't have them
    for (const paper of savedPapers) {
      const existingSummary = await getPaperSummary(paper.id);
      
      if (!existingSummary && paper.citation_tree) {
        try {
          await generatePaperSummary(paper.id, paper.citation_tree, paper.user_id);
        } catch (error) {
          console.error(`Failed to generate summary for paper ${paper.id}:`, error);
          // Continue with other papers
        }
      }
    }

    console.log(`✅ Finished updating summaries for project ${projectId}`);
  } catch (error) {
    console.error('Error updating project summaries:', error);
    throw error;
  }
}



