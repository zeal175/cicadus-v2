import { GoogleGenerativeAI } from "@google/generative-ai";
import { createClient } from '@supabase/supabase-js';
import { getPaperSummary } from './paperSummarizationService.js';
import { getPaperContent, getMultiplePaperContent, extractAndStorePaperContent } from './paperContentService.js';
import { retrieveRelevantPages, isPaperIndexed } from './pageIndexingService.js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ Missing Supabase environment variables for Zen mode RAG');
}

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

/**
 * Retrieve relevant papers from a project using page-indexed full-text search.
 * Falls back to Gemini-based semantic matching for papers not yet page-indexed.
 * 
 * @param {string} projectId - The project ID
 * @param {string} query - User query
 * @param {number} limit - Maximum number of papers to retrieve (default: 10)
 * @param {string[]} selectedPaperIds - Optional saved_papers IDs to constrain Logos/Zen context
 * @returns {Promise<Array>} - Array of relevant papers with relevance scores
 */
export async function retrieveRelevantPapers(projectId, query, limit = 10, selectedPaperIds = []) {
  try {
    const selectedSet = new Set((selectedPaperIds || []).filter(Boolean));
    // Get all papers in the project
    let queryBuilder = supabaseAdmin
      .from('project_papers')
      .select(`
        saved_paper_id,
        saved_papers (
          id,
          name,
          description,
          citation_tree,
          root_paper_id
        )
      `)
      .eq('project_id', projectId);

    if (selectedSet.size > 0) {
      queryBuilder = queryBuilder.in('saved_paper_id', Array.from(selectedSet));
    }

    const { data: projectPapers, error: projectError } = await queryBuilder;

    if (projectError) {
      throw projectError;
    }

    if (!projectPapers || projectPapers.length === 0) {
      console.log(`No papers found in project ${projectId}`);
      return [];
    }

    // Build paper objects with summaries
    const papersWithSummaries = await Promise.all(
      projectPapers.map(async (pp) => {
        const savedPaper = pp.saved_papers;
        if (!savedPaper) return null;

        const summary = await getPaperSummary(savedPaper.id);
        return {
          savedPaperId: savedPaper.id,
          title: savedPaper.name,
          description: savedPaper.description,
          citationTree: savedPaper.citation_tree,
          savedPaper: savedPaper,
          summary: summary?.summary_text || savedPaper.description || '',
          keyPoints: summary?.key_points || []
        };
      })
    );

    const validPapers = papersWithSummaries.filter(p => p !== null);
    if (validPapers.length === 0) return [];

    const savedPaperIds = validPapers.map(p => p.savedPaperId);

    // Try page-indexed retrieval first (fast, deterministic, no LLM cost)
    console.log(`🔍 [ZEN RAG] Attempting page-indexed retrieval for "${query}" across ${savedPaperIds.length} papers`);

    try {
      const rankedPages = await retrieveRelevantPages(query, { savedPaperIds, limit: limit * 2 });

      if (rankedPages.length >= 3) {
        console.log(`✅ [ZEN RAG] Page-indexed retrieval returned ${rankedPages.length} pages`);

        // Group pages by paper and compute per-paper relevance
        const paperScores = new Map();
        for (const page of rankedPages) {
          const pid = page.saved_paper_id;
          if (!paperScores.has(pid)) {
            paperScores.set(pid, { totalRank: 0, pageCount: 0, bestPage: page });
          }
          const entry = paperScores.get(pid);
          entry.totalRank += (page.rank || 1);
          entry.pageCount += 1;
        }

        // Rank papers by aggregate page relevance
        const rankedPapers = validPapers
          .map(paper => {
            const scores = paperScores.get(paper.savedPaperId);
            return {
              ...paper,
              relevanceScore: scores ? scores.totalRank : 0,
              _pageCount: scores ? scores.pageCount : 0,
              _bestPage: scores ? scores.bestPage : null
            };
          })
          .sort((a, b) => b.relevanceScore - a.relevanceScore)
          .slice(0, limit);

        console.log(`✅ [ZEN RAG] Retrieved ${rankedPapers.length} papers via page-indexed search`);
        return rankedPapers;
      }
    } catch (pageErr) {
      console.warn(`⚠️ [ZEN RAG] Page-indexed retrieval failed, falling back to Gemini: ${pageErr.message}`);
    }

    // Fallback: Gemini-based semantic matching (for papers not yet page-indexed)
    console.log(`🔄 [ZEN RAG] Falling back to Gemini-based semantic search`);
    return await retrieveRelevantPapersViaGemini(validPapers, query, limit);

  } catch (error) {
    console.error('Error retrieving relevant papers:', error);
    throw error;
  }
}

export async function retrieveRelevantSavedPapers(userId, query, limit = 10, selectedPaperIds = []) {
  try {
    const selectedSet = new Set((selectedPaperIds || []).filter(Boolean));
    let queryBuilder = supabaseAdmin
      .from('saved_papers')
      .select('id, name, description, citation_tree, root_paper_id')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(500);

    if (selectedSet.size > 0) {
      queryBuilder = queryBuilder.in('id', Array.from(selectedSet));
    }

    const { data: savedPapers, error } = await queryBuilder;
    if (error) throw error;

    if (!savedPapers || savedPapers.length === 0) {
      console.log(`No saved papers found for Logos chat user ${userId}`);
      return [];
    }

    const papersWithSummaries = await Promise.all(
      savedPapers.map(async (savedPaper) => {
        const summary = await getPaperSummary(savedPaper.id);
        return {
          savedPaperId: savedPaper.id,
          title: savedPaper.name,
          description: savedPaper.description,
          citationTree: savedPaper.citation_tree,
          savedPaper,
          summary: summary?.summary_text || savedPaper.description || '',
          keyPoints: summary?.key_points || [],
        };
      })
    );

    const validPapers = papersWithSummaries.filter(Boolean);
    if (validPapers.length === 0) return [];

    const savedPaperIds = validPapers.map((paper) => paper.savedPaperId);
    try {
      const rankedPages = await retrieveRelevantPages(query, { savedPaperIds, limit: limit * 2 });
      if (rankedPages.length >= 3) {
        const paperScores = new Map();
        for (const page of rankedPages) {
          const pid = page.saved_paper_id;
          if (!paperScores.has(pid)) {
            paperScores.set(pid, { totalRank: 0, pageCount: 0, bestPage: page });
          }
          const entry = paperScores.get(pid);
          entry.totalRank += (page.rank || 1);
          entry.pageCount += 1;
        }

        return validPapers
          .map((paper) => {
            const scores = paperScores.get(paper.savedPaperId);
            return {
              ...paper,
              relevanceScore: scores ? scores.totalRank : 0,
              _pageCount: scores ? scores.pageCount : 0,
              _bestPage: scores ? scores.bestPage : null,
            };
          })
          .sort((a, b) => b.relevanceScore - a.relevanceScore)
          .slice(0, limit);
      }
    } catch (pageErr) {
      console.warn(`⚠️ [LOGOS RAG] Page-indexed retrieval failed, falling back to Gemini: ${pageErr.message}`);
    }

    return await retrieveRelevantPapersViaGemini(validPapers, query, limit);
  } catch (error) {
    console.error('Error retrieving relevant saved papers:', error);
    throw error;
  }
}

/**
 * Legacy Gemini-based paper ranking. Used as fallback when page-indexed data is unavailable.
 */
async function retrieveRelevantPapersViaGemini(validPapers, query, limit) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY environment variable not set');
  }

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

  const searchPrompt = `You are a semantic search system. Given a user query and a list of research papers with summaries, rank the papers by relevance to the query.

User Query: "${query}"

Papers:
${validPapers.map((paper, idx) => `
${idx + 1}. Title: ${paper.title}
   Summary: ${paper.summary.substring(0, 500)}
   Key Points: ${paper.keyPoints.slice(0, 5).join(', ')}
`).join('\n')}

Return a JSON array of paper indices (1-based) ranked by relevance, most relevant first. Include only the top ${limit} papers.

Format: [1, 3, 5, ...] (array of indices)`;

  console.log(`🔍 Performing Gemini semantic search for query: "${query}"`);

  const result = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: searchPrompt }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 500,
    },
  });

  const responseText = result.response.text().trim();

  let rankedIndices;
  try {
    const cleanedText = responseText
      .replace(/```json\s*/g, '')
      .replace(/```\s*$/g, '')
      .trim();
    rankedIndices = JSON.parse(cleanedText);
  } catch (parseError) {
    console.warn('Failed to parse semantic search response, using all papers');
    rankedIndices = validPapers.map((_, idx) => idx + 1);
  }

  const rankedPapers = rankedIndices
    .slice(0, limit)
    .map(idx => {
      const paper = validPapers[idx - 1];
      if (!paper) return null;
      return {
        ...paper,
        relevanceScore: limit - rankedIndices.indexOf(idx) + 1
      };
    })
    .filter(p => p !== null);

  console.log(`✅ Retrieved ${rankedPapers.length} relevant papers via Gemini`);
  return rankedPapers;
}

/**
 * Get PDF URL from citation tree or saved paper
 * @param {Object} citationTree - Citation tree object
 * @param {Object} savedPaper - Saved paper object
 * @returns {string|null} - PDF URL or null
 */
function getPdfUrlFromPaper(citationTree, savedPaper) {
  // Try citation tree pdfUrl first
  if (citationTree?.pdfUrl) {
    return citationTree.pdfUrl;
  }

  // Try to construct from arXiv ID
  if (citationTree?.arxivId) {
    return `https://arxiv.org/pdf/${citationTree.arxivId}.pdf`;
  }

  // Try to extract arXiv ID from URL
  if (citationTree?.url && citationTree.url.includes('arxiv.org')) {
    const arxivMatch = citationTree.url.match(/arxiv\.org\/(?:abs|pdf)\/(\d+\.\d+)/);
    if (arxivMatch) {
      return `https://arxiv.org/pdf/${arxivMatch[1]}.pdf`;
    }
  }

  // Try saved paper URL
  if (savedPaper?.url && savedPaper.url.includes('arxiv.org')) {
    return savedPaper.url.replace('/abs/', '/pdf/') + '.pdf';
  }

  return null;
}

/**
 * Build RAG context from retrieved papers.
 * Uses page-indexed data (passage-level) when available, falls back to flat text excerpts.
 * 
 * @param {Array} papers - Array of relevant papers (from retrieveRelevantPapers)
 * @param {string} query - User query
 * @param {string} userId - User ID for content extraction
 * @returns {Promise<string>} - Formatted context string
 */
export async function buildRAGContext(papers, query, userId = null) {
  try {
    if (papers.length === 0) {
      return 'No relevant papers found in the knowledge base.';
    }

    const savedPaperIds = papers.slice(0, 5).map(p => p.savedPaperId);

    // Try page-indexed retrieval for passage-level context
    let pageContextMap = new Map(); // paperId → [page excerpts]
    try {
      const rankedPages = await retrieveRelevantPages(query, {
        savedPaperIds,
        limit: 20
      });

      if (rankedPages.length > 0) {
        console.log(`📄 [ZEN RAG] Using ${rankedPages.length} page-indexed passages for context`);
        for (const page of rankedPages) {
          const pid = page.saved_paper_id;
          if (!pageContextMap.has(pid)) {
            pageContextMap.set(pid, []);
          }
          pageContextMap.get(pid).push({
            content: page.content,
            pageNumber: page.page_number,
            sectionType: page.section_type,
            paperTitle: page.paper_title
          });
        }
      }
    } catch (pageErr) {
      console.warn(`⚠️ [ZEN RAG] Page retrieval failed for context building: ${pageErr.message}`);
    }

    // For papers without page-indexed data, fall back to full text excerpts
    const papersNeedingFlatText = papers.slice(0, 5).filter(p => !pageContextMap.has(p.savedPaperId));

    let contentMap = new Map();
    if (papersNeedingFlatText.length > 0) {
      const flatIds = papersNeedingFlatText.map(p => p.savedPaperId);
      const paperContents = await getMultiplePaperContent(flatIds);
      contentMap = new Map(paperContents.map(pc => [pc.saved_paper_id, pc]));

      // Try to download missing PDFs
      if (userId) {
        const stillMissing = papersNeedingFlatText.filter(p => !contentMap.has(p.savedPaperId));
        const extractionPromises = stillMissing.slice(0, 3).map(async (paper) => {
          try {
            const pdfUrl = getPdfUrlFromPaper(paper.citationTree, paper.savedPaper);
            if (!pdfUrl) return null;
            const fallbackContent = paper.citationTree?.pdfContent || null;
            return await extractAndStorePaperContent(paper.savedPaperId, pdfUrl, userId, fallbackContent);
          } catch (err) {
            console.error(`❌ Error extracting content for paper ${paper.savedPaperId}:`, err.message);
            return null;
          }
        });

        const extracted = await Promise.all(extractionPromises);
        extracted.forEach(c => { if (c) contentMap.set(c.saved_paper_id, c); });
      }
    }

    // Build the context string
    let context = `Knowledge Base Context (${papers.length} relevant papers):\n\n`;

    for (let i = 0; i < papers.length; i++) {
      const paper = papers[i];

      context += `[Paper ${i + 1}]\n`;
      context += `Title: ${paper.title}\n`;

      if (paper.citationTree?.authors) {
        const authorsStr = Array.isArray(paper.citationTree.authors)
          ? paper.citationTree.authors.join(', ')
          : typeof paper.citationTree.authors === 'string'
            ? paper.citationTree.authors
            : String(paper.citationTree.authors);
        context += `Authors: ${authorsStr}\n`;
      }

      if (paper.citationTree?.year) {
        context += `Year: ${paper.citationTree.year}\n`;
      }

      context += `Summary: ${paper.summary}\n`;

      // Use page-indexed passages if available (passage-level, section-labeled)
      const pageExcerpts = pageContextMap.get(paper.savedPaperId);
      if (pageExcerpts && pageExcerpts.length > 0) {
        context += `Relevant Passages:\n`;
        for (const pe of pageExcerpts.slice(0, 3)) {
          const sectionLabel = pe.sectionType !== 'body' ? ` (${pe.sectionType})` : '';
          const truncated = pe.content.length > 600 ? pe.content.substring(0, 600) + '...' : pe.content;
          context += `  [Page ${pe.pageNumber}${sectionLabel}]: ${truncated}\n`;
        }
      } else {
        // Fallback to flat text excerpt
        let content = contentMap.get(paper.savedPaperId);
        if (!content?.full_text && paper.citationTree?.pdfContent) {
          content = { full_text: paper.citationTree.pdfContent };
        }

        if (content?.full_text) {
          const excerpt = extractRelevantExcerpt(content.full_text, query, 1000);
          if (excerpt) {
            context += `Relevant Excerpt: ${excerpt}\n`;
          }
        } else {
          context += `Note: Full text not available, using summary only.\n`;
        }
      }

      context += '\n';
    }

    return context;

  } catch (error) {
    console.error('Error building RAG context:', error);
    throw error;
  }
}

/**
 * Extract relevant excerpt from full text based on query
 * Enhanced to find multiple relevant passages
 */
export function extractRelevantExcerpt(fullText, query, maxLength = 1000) {
  const queryTerms = query.toLowerCase().split(/\s+/).filter(term => term.length > 2);
  
  // Find sentences containing query terms
  const sentences = fullText.split(/[.!?]+/).filter(s => s.trim().length > 20);
  
  // Score each sentence by relevance
  const scoredSentences = sentences.map(sentence => {
    const lowerSentence = sentence.toLowerCase();
    const matches = queryTerms.filter(term => lowerSentence.includes(term)).length;
    const proximity = lowerSentence.indexOf(queryTerms[0]); // Position of first query term
    return {
      sentence: sentence.trim(),
      score: matches * 10 - (proximity > 0 ? proximity / 100 : 0) // More matches = higher score
    };
  });

  // Sort by score and get top sentences
  scoredSentences.sort((a, b) => b.score - a.score);
  const topSentences = scoredSentences.slice(0, 5).map(s => s.sentence);

  if (topSentences.length > 0) {
    // Combine top sentences, but limit total length
    let combined = topSentences.join(' ');
    if (combined.length > maxLength) {
      // Try to get a good chunk around the best sentence
      const bestSentence = topSentences[0];
      const bestIndex = fullText.indexOf(bestSentence);
      if (bestIndex >= 0) {
        const start = Math.max(0, bestIndex - maxLength / 2);
        combined = fullText.substring(start, start + maxLength);
      } else {
        combined = combined.substring(0, maxLength);
      }
    }
    return combined;
  }

  // Fallback: return beginning of text
  return fullText.substring(0, maxLength);
}

/**
 * Generate Zen mode response using RAG
 * @param {string} query - User query
 * @param {string} context - RAG context from papers
 * @param {string} projectId - Project ID
 * @param {Array} conversationHistory - Previous conversation messages
 * @param {Array} papers - Array of relevant papers for citation mapping
 * @returns {Promise<Object>} - Response with answer and citations
 */
export async function generateZenModeResponse(query, context, projectId, conversationHistory = [], papers = []) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY environment variable not set');
    }

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });

    // Build paper reference list for the prompt
          const paperReferences = papers.map((paper, idx) => {
            let authorsStr = '';
            if (paper.citationTree?.authors) {
              if (Array.isArray(paper.citationTree.authors)) {
                authorsStr = ` by ${paper.citationTree.authors.slice(0, 3).join(', ')}`;
              } else if (typeof paper.citationTree.authors === 'string') {
                // If it's a string, try to split by comma and take first 3
                const authorsList = paper.citationTree.authors.split(',').slice(0, 3).map(a => a.trim());
                authorsStr = ` by ${authorsList.join(', ')}`;
              }
            }
            return `[Paper ${idx + 1}] ${paper.title}${authorsStr}${paper.citationTree?.year ? ` (${paper.citationTree.year})` : ''}`;
          }).join('\n');

    const systemPrompt = `You are a research assistant operating in "Logos Mode" - a NotebookLM-style workspace over a selected set of papers. You can ONLY answer questions based on the selected papers and the provided knowledge base context. 

Your task is to provide a comprehensive, well-structured literature review-style response that is both scholarly and conversational.

**CRITICAL RULES:**
1. You MUST only use information from the selected papers listed in PAPER REFERENCES and the provided context
2. If the answer is not supported by the selected papers, say "I don't have information about this in the selected papers"
3. Use superscript numbers (¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ¹⁰) to reference papers throughout
4. Be precise, accurate, and cite sources properly
5. Structure your response like a literature review with clear sections
6. Be conversational yet scholarly - like explaining to a colleague
7. Do not use outside knowledge, unstated assumptions, or papers not listed below
8. Always mention which selected paper(s) support each key point

**OUTPUT FORMAT** (follow this structure):

[Title - One clear, compelling sentence that captures the main theme. 8-15 words.]

[Prelude - 2-3 sentences that introduce the topic, explain its significance, and preview what you'll cover. End with superscript references like ¹ ² ³]

## Key Findings

[Organize your response into clear subsections based on the query. Use markdown headers (###) for different aspects or themes. Each paragraph should:]

- Explain concepts clearly and accessibly
- Provide specific details from the papers
- Show connections and implications
- End with superscript references (¹ ² ³)

### [Subsection 1 - e.g., "Definition and Core Concepts"]
[Explain the main concepts, definitions, or foundational ideas. Use specific examples from the papers. End with references like ¹ ²]

[Additional paragraphs as needed, each ending with superscript references]

### [Subsection 2 - e.g., "Methodological Approaches" or "Key Applications"]
[Explain methods, approaches, or applications discussed in the papers. Show how they work and why they matter. End with references like ³ ⁴]

[Continue with more subsections as relevant to the query]

## Summary

[2-3 sentences that synthesize the key points, explain the significance, and connect back to the user's query. End with superscript references.]

**PAPER REFERENCES:**
${paperReferences}

**KNOWLEDGE BASE CONTEXT:**
${context}

**USER QUERY:** ${query}

**IMPORTANT:**
- Use superscript numbers (¹ ² ³) to reference papers - [Paper 1] = ¹, [Paper 2] = ², etc.
- Each paragraph should end with relevant superscript references
- Be conversational but maintain scholarly rigor
- Structure content logically with clear markdown headers
- Focus on explaining WHY things matter, not just WHAT they are
- Make connections between different papers and concepts
- If information is missing from the selected papers, refuse that part explicitly`;

    // Build conversation history
    const formattedHistory = conversationHistory
      .slice(-10) // Last 10 messages
      .map(msg => ({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: msg.content }]
      }));

    let result;
    if (formattedHistory.length === 0) {
      // Single message
      result = await model.generateContent({
        contents: [{ role: "user", parts: [{ text: systemPrompt }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 4000,
        },
      });
    } else {
      // Chat with history
      const chat = model.startChat({
        history: [
          { role: "user", parts: [{ text: systemPrompt }] },
          ...formattedHistory.slice(0, -1)
        ],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 4000,
        },
      });

      const lastMessage = formattedHistory[formattedHistory.length - 1];
      result = await chat.sendMessage(lastMessage.parts[0].text);
    }

    const responseText = result.response.text();

    // Extract citations from response (both [Paper N] and superscript numbers)
    const citations = extractCitations(responseText);
    const superscriptCitations = extractSuperscriptCitations(responseText);

    return {
      answer: responseText,
      citations: [...new Set([...citations, ...superscriptCitations])].sort((a, b) => a - b),
      mode: 'zen'
    };

  } catch (error) {
    console.error('Error generating Zen mode response:', error);
    throw error;
  }
}

/**
 * Extract paper citations from response text (both [Paper N] format and superscript)
 */
function extractCitations(text) {
  const citationPattern = /\[Paper\s+(\d+)\]/gi;
  const matches = [...text.matchAll(citationPattern)];
  const uniqueCitations = [...new Set(matches.map(m => parseInt(m[1])))];
  return uniqueCitations.sort((a, b) => a - b);
}

/**
 * Extract superscript citations (¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ¹⁰)
 */
function extractSuperscriptCitations(text) {
  // Map superscript characters to numbers
  const superscriptMap = {
    '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5,
    '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9, '¹⁰': 10
  };
  
  const citations = [];
  const superscriptPattern = /[¹²³⁴⁵⁶⁷⁸⁹¹⁰]/g;
  const matches = text.match(superscriptPattern);
  
  if (matches) {
    for (const match of matches) {
      const num = superscriptMap[match];
      if (num) citations.push(num);
    }
  }
  
  return [...new Set(citations)].sort((a, b) => a - b);
}



