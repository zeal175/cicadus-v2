import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getPaperResults, getAdvancedPaperResults } from "@/lib/paper_search/aggregator";
import { successiveSearch } from "@/lib/paper_search/successiveSearch";
import { JOB_CONFIG, getJobTimeout } from "@/lib/jobConfig";
import { getMemoryConfig, validateMemoryConfig, getMemoryStats } from "@/lib/chatMemoryConfig";

import { GoogleGenerativeAI } from "@google/generative-ai";

// Helper function to update job progress
async function updateJobProgress(jobId, progress, message) {
  try {
    // Note: progress and status_message columns don't exist in schema
    // We'll just log to console for now
    console.log(`📊 Job ${jobId} progress: ${progress}% - ${message}`);
    
    // Only update status if it's a significant change
    if (progress === 100) {
      const { error } = await supabaseAdmin
        .from('citation_jobs')
        .update({
          status: 'complete'
        })
        .eq('id', jobId);
      
      if (error) {
        console.warn(`⚠️ Failed to update job status for job ${jobId}:`, error.message);
      }
    }
  } catch (error) {
    console.warn(`⚠️ Error updating job progress:`, error.message);
  }
}

// Helper function to process large citation trees in chunks
async function processLargeCitationTree(citationTree, jobId) {
  const citations = citationTree.children || [];
  const chunkSize = 20; // Process 20 citations at a time
  const chunks = [];
  
  // Split citations into chunks
  for (let i = 0; i < citations.length; i += chunkSize) {
    chunks.push(citations.slice(i, i + chunkSize));
  }
  
  console.log(`📦 Processing ${citations.length} citations in ${chunks.length} chunks of ${chunkSize}`);
  
  const processedCitations = [];
  
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const progress = 85 + Math.floor((i / chunks.length) * 10); // Progress from 85% to 95%
    
    await updateJobProgress(jobId, progress, `Processing chunk ${i + 1}/${chunks.length} (${chunk.length} citations)...`);
    
    // Process each chunk - PRESERVE existing relationships
    const processedChunk = chunk.map(citation => ({
      ...citation,
      // PRESERVE existing relationships - don't overwrite them!
      // Only add relationship if it doesn't exist
      relationship: citation.relationship || {
        type: 'unknown',
        description: 'Basic analysis - detailed analysis skipped for large citation trees',
        confidence: 0.3,
        method: 'basic_processing'
      }
    }));
    
    processedCitations.push(...processedChunk);
    
    // Small delay between chunks to prevent overwhelming the system
    if (i < chunks.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  
  // Return the processed tree with chunked citations
  return {
    ...citationTree,
    children: processedCitations,
    metadata: {
      ...citationTree.metadata,
      processingMethod: 'chunked',
      chunkCount: chunks.length,
      chunkSize: chunkSize
    }
  };
}

// Helper function to sanitize Unicode characters that cause JSON issues
function sanitizeUnicodeForJSON(obj) {
  if (typeof obj === 'string') {
    return obj
      // Remove problematic Unicode escape sequences
      .replace(/\\u([0-9a-fA-F]{4})/g, (match, hex) => {
        try {
          return String.fromCharCode(parseInt(hex, 16));
        } catch {
          return '';
        }
      })
      // Replace problematic mathematical symbols with safe alternatives
      .replace(/[∞∈∆∇∑∏∫≤≥≈≠⊗⊕⟨⟩]/g, ' ')
      // Replace other problematic Unicode with spaces
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, ' ')
      // Clean up multiple spaces
      .replace(/\s+/g, ' ')
      .trim();
  } else if (Array.isArray(obj)) {
    return obj.map(item => sanitizeUnicodeForJSON(item));
  } else if (obj && typeof obj === 'object') {
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
      sanitized[key] = sanitizeUnicodeForJSON(value);
    }
    return sanitized;
  }
  return obj;
}

// Use service role client for background processing
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(request) {
  try {
    // Verify this is an internal call (basic auth check)
    const authHeader = request.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ') || 
        authHeader.slice(7) !== process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { jobId, jobType, title, paperId, messagePayload } = await request.json();

    if (!jobId || !jobType || !title) {
      return NextResponse.json({ 
        error: "Job ID, job type, and title are required" 
      }, { status: 400 });
    }

    if (!['research', 'citation_tree', 'chat'].includes(jobType)) {
      return NextResponse.json({ 
        error: "Invalid job type" 
      }, { status: 400 });
    }

    console.log(`🚀 Starting background processing for ${jobType} job ${jobId}: "${title}"`);

    // Update job status to processing
    const { error: updateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({ status: 'processing' })
      .eq('id', jobId);

    if (updateError) {
      console.error("Error updating job status to processing:", updateError);
      return NextResponse.json({ error: "Failed to update job status" }, { status: 500 });
    }

    // Start processing in the background (don't await)
    // Use setImmediate to ensure it runs after the response is sent
    setImmediate(() => {
      if (jobType === 'research') {
        processResearchJobInBackground(jobId, title).catch(error => {
          console.error(`Research job processing failed for job ${jobId}:`, error);
        });
      } else if (jobType === 'citation_tree') {
        processCitationTreeJobInBackground(jobId, title, paperId).catch(error => {
          console.error(`Citation tree job processing failed for job ${jobId}:`, error);
        });
      } else if (jobType === 'chat') {
        processChatJobInBackground(jobId, title, messagePayload).catch(error => {
          console.error(`Chat job processing failed for job ${jobId}:`, error);
        });
      }
    });

    return NextResponse.json({ 
      message: "Background processing started", 
      jobId 
    });

  } catch (error) {
    console.error("Error in citation job processor:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * Process research job in background with successive search
 * Uses enhanced multi-source search with iterative refinement
 */
async function processResearchJobInBackground(jobId, title) {
  const startTime = Date.now();
  console.log(`📊 Processing research job ${jobId} - Started at ${new Date().toISOString()}`);

  try {
    console.log(`🔍 Researching papers for "${title}" using successive search`);
    
    // Always use comprehensive successive search for maximum coverage
    const shouldUseSuccessiveSearch = true;
    
    let researchResults;
    let searchMetadata = {};
    
    if (shouldUseSuccessiveSearch) {
      console.log("🚀 Using successive search for comprehensive results");
      
      // Use comprehensive successive search for maximum coverage
      const successiveResults = await successiveSearch(title, {
        maxResults: 50, // Increased for comprehensive search
        useAdvancedSources: true
      });
      
      researchResults = successiveResults.results;
      searchMetadata = {
        searchType: 'successive',
        iterations: successiveResults.iterations,
        totalResults: successiveResults.totalResults,
        searchHistory: successiveResults.searchHistory,
        finalSummary: successiveResults.finalSummary,
        insights: successiveResults.insights
      };
      
      console.log(`✅ Successive search found ${researchResults.length} papers across ${successiveResults.iterations} iterations`);
    } else {
      console.log("📚 Using advanced single search for simple query");
      
      // Use advanced single search for comprehensive coverage
      researchResults = await getAdvancedPaperResults(title, {
        sources: ['semanticScholar', 'crossref'],
        maxResults: 50, // Increased for comprehensive search
        sortBy: 'relevance'
      });
      
      searchMetadata = {
        searchType: 'advanced_single',
        sources: ['semanticScholar', 'crossref']
      };
      
      console.log(`✅ Advanced search found ${researchResults.length} papers`);
    }
    
    if (!researchResults || researchResults.length === 0) {
      console.log("⚠️ No papers found, creating informative response...");
      
      // Create a helpful response even when no papers are found
      const noResultsResponse = {
        papers: [],
        query: title,
        processingTime: Date.now() - startTime,
        completedAt: new Date().toISOString(),
        searchMetadata: {
          searchType: searchMetadata.searchType || 'successive',
          iterations: searchMetadata.iterations || 0,
          totalResults: 0,
          searchHistory: searchMetadata.searchHistory || [],
          finalSummary: searchMetadata.finalSummary || "No papers found for this query.",
          insights: searchMetadata.insights || {}
        },
        enhancedSummary: {
          prelude: `I searched extensively for papers related to "${title}" but couldn't find any relevant results.`,
          keyFindings: "This could be due to: 1) Very specific or niche topic, 2) Recent research not yet indexed, 3) Different terminology used in the field, or 4) API rate limits affecting the search.",
          conclusion: "Try rephrasing your query with different keywords, broader terms, or specific authors/institutions you know work in this area.",
          fullSummary: `No papers found for "${title}". Consider trying alternative search terms or broader topics.`
        },
        metadata: {
          paperCount: 0,
          sources: [],
          searchType: searchMetadata.searchType || 'successive',
          error: 'No papers found',
          suggestions: [
            "Try broader search terms",
            "Use different keywords",
            "Check spelling",
            "Try related topics"
          ]
        }
      };

      const { error: finalUpdateError } = await supabaseAdmin
        .from('citation_jobs')
        .update({
          status: 'complete',
          result_json: noResultsResponse
        })
        .eq('id', jobId);

      if (finalUpdateError) {
        throw new Error(`Failed to save no-results response: ${finalUpdateError.message}`);
      }

      console.log(`✅ No-results response saved for job ${jobId}`);
      return;
    }

    // Deduplicate papers before scoring
    const deduplicatedPapers = deduplicatePapers(researchResults);
    console.log(`🔄 Deduplication: ${researchResults.length} → ${deduplicatedPapers.length} papers`);
    
    // Add AI-powered relevance scores to papers
    const papersWithScores = await calculateRelevanceScores(deduplicatedPapers, title);
    
    // Sort papers by relevance score (highest first)
    papersWithScores.sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));

    // Generate enhanced summary using AI
    const enhancedSummary = await generateEnhancedSummary(title, papersWithScores, searchMetadata);

    // Save research results with enhanced metadata
    const finalResult = {
      papers: papersWithScores,
      query: title,
      processingTime: Date.now() - startTime,
      completedAt: new Date().toISOString(),
      searchMetadata,
      enhancedSummary,
      metadata: {
        paperCount: papersWithScores.length,
        sources: [...new Set(papersWithScores.map(p => p.source || (p.isArxiv ? 'arxiv' : 'other')))],
        searchType: searchMetadata.searchType,
        ...(searchMetadata.insights && { insights: searchMetadata.insights })
      }
    };

    const { error: finalUpdateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: finalResult
      })
      .eq('id', jobId);

    if (finalUpdateError) {
      throw new Error(`Failed to save research results: ${finalUpdateError.message}`);
    }

    console.log(`🎉 Research job ${jobId} completed successfully in ${Date.now() - startTime}ms`);

  } catch (error) {
    console.error(`❌ Research job ${jobId} failed:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Generate enhanced summary using AI
 */
async function generateEnhancedSummary(query, papers, searchMetadata) {
  try {
    // Initialize GoogleGenerativeAI
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    
    const topPapers = papers.slice(0, 8);
    const sources = [...new Set(papers.map(p => p.source || 'unknown'))];
    
    let prompt = `Based on this research query: "${query}"

Found ${papers.length} papers from ${sources.join(', ')} sources:

Top papers with abstracts:
${topPapers.map((p, i) => `${i+1}. ${p.title} (${p.year}) - ${p.source || 'unknown'}
   Authors: ${p.author || p.authors?.join(', ') || 'Unknown'}
   Abstract: ${p.abstract ? p.abstract.substring(0, 300) + '...' : 'No abstract available'}
   Relevance Score: ${Math.round((p.relevanceScore || 0) * 100)}%`).join('\n\n')}`;

    if (searchMetadata.searchType === 'successive') {
      prompt += `\n\nSearch evolution:
${searchMetadata.searchHistory.map(h => `Iteration ${h.iteration}: ${h.results.length} papers - ${h.summary}`).join('\n')}`;
    }

    prompt += `\n\nGenerate a comprehensive research summary in this EXACT format (follow this structure precisely):

[TITLE - One compelling, specific sentence that captures the main research theme and key findings. MUST be provided and should be 8-15 words long]

[PRELUDE - 2-3 sentences providing comprehensive overview of research landscape and key findings, ending with superscript references like ¹ ² ³]

Key Findings:
1. [Main Category 1]:
[Specific finding with detailed technical description and quantitative data from abstracts, ending with superscript references like ¹ ² ³]
[Another specific finding with technical details and methodology, ending with superscript references]
[Continue with more specific findings, each ending with superscript references]

2. [Main Category 2]:
[Specific mechanism/approach with detailed technical explanation, ending with superscript references]
[Another mechanism with technical details and supporting evidence, ending with superscript references]

3. [Main Category 3]:
[Comparison/analysis with technical comparison and specific data points, ending with superscript references]
[Theoretical alignment explaining how results match or differ from theory, ending with superscript references]

4. [Main Category 4]:
[Challenges/limitations with specific technical challenges and examples, ending with superscript references]
[Reproducibility issues with technical concerns and validation problems, ending with superscript references]

5. [Main Category 5]:
[Future directions with specific technical recommendations, ending with superscript references]
[Methodological improvements with technical suggestions for advancement, ending with superscript references]

Conclusion:
[Comprehensive synthesis of research state, highlighting key achievements, remaining challenges, and specific next steps for researchers]

**CRITICAL FORMATTING REQUIREMENTS**:
- ALWAYS provide a TITLE as the first line - this is MANDATORY
- Use superscript numbers (¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ¹⁰) to reference papers throughout
- Each paragraph should end with superscript references
- Include specific quantitative data from abstracts (temperatures, pressures, performance metrics)
- Use technical terminology and precise language
- Reference actual methodologies and results mentioned in papers
- Make it authoritative and research-paper quality
- Follow the exact structure shown above
- Do NOT use **TITLE**: or **PRELUDE**: formatting - just the content
- TITLE must be 8-15 words and capture the main research theme`;

    const result = await model.generateContent(prompt);
    const summary = result.response.text().trim();
    
    return {
      title: extractTitle(summary),
      prelude: extractPrelude(summary),
      keyFindings: extractKeyFindings(summary),
      conclusion: extractConclusion(summary),
      fullSummary: summary
    };
    
  } catch (error) {
    console.error("Error generating enhanced summary:", error);
    
    // Define sources in the catch block to avoid reference error
    const sources = [...new Set(papers.map(p => p.source || 'unknown'))];
    
    return {
      prelude: `Here are ${papers.length} relevant papers I found for your research on "${query}":`,
      keyFindings: "Key findings will be available after analysis.",
      conclusion: "Would you like me to dive deeper into any specific aspects of these papers?",
      fullSummary: `Found ${papers.length} papers from ${sources.join(', ')} sources.`
    };
  }
}

// AI-powered relevance scoring using Gemini-2.5-flash
async function calculateRelevanceScores(papers, query) {
  console.log(`🤖 Calculating AI-powered relevance scores for ${papers.length} papers`);
  
  try {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    
    // Process papers in batches to avoid token limits
    const batchSize = 10;
    const batches = [];
    for (let i = 0; i < papers.length; i += batchSize) {
      batches.push(papers.slice(i, i + batchSize));
    }
    
    const scoredPapers = [];
    
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      const batch = batches[batchIndex];
      console.log(`📊 Processing batch ${batchIndex + 1}/${batches.length} (${batch.length} papers)`);
      
      const batchPrompt = `You are an expert research analyst. Rate the relevance of each paper to the query: "${query}"

Rate each paper on a scale of 0.0 to 1.0 based on:
- Direct relevance to the query topic
- Methodological alignment
- Domain applicability
- Research quality indicators

Respond with ONLY a JSON array of relevance scores in the same order as the papers provided.

Papers to score:
${batch.map((paper, index) => `${index + 1}. Title: ${paper.title || 'No title'}
   Abstract: ${(paper.abstract || 'No abstract').substring(0, 300)}...
   Year: ${paper.year || 'Unknown'}
   Citations: ${paper.citationCount || 0}`).join('\n\n')}

Respond with JSON array like: [0.85, 0.72, 0.91, ...]`;

      try {
        const result = await model.generateContent(batchPrompt);
        const response = result.response.text().trim();
        
        // Extract JSON array from response
        const jsonMatch = response.match(/\[[\d\.,\s]+\]/);
        if (jsonMatch) {
          const scores = JSON.parse(jsonMatch[0]);
          
          batch.forEach((paper, index) => {
            const relevanceScore = scores[index] || 0.5; // Fallback score
            const cleanAbstract = cleanAbstractText(paper.abstract);
            
            scoredPapers.push({
              ...paper,
              abstract: cleanAbstract,
              relevanceScore: Math.round(relevanceScore * 100) / 100
            });
          });
        } else {
          // Fallback to basic scoring if AI response is malformed
          console.warn(`⚠️ Malformed AI response for batch ${batchIndex + 1}, using fallback scoring`);
          batch.forEach(paper => {
            const relevanceScore = calculateBasicRelevanceScore(paper, query);
            const cleanAbstract = cleanAbstractText(paper.abstract);
            
            scoredPapers.push({
              ...paper,
              abstract: cleanAbstract,
              relevanceScore: Math.round(relevanceScore * 100) / 100
            });
          });
        }
      } catch (error) {
        console.error(`❌ Error scoring batch ${batchIndex + 1}:`, error.message);
        // Fallback to basic scoring for this batch
        batch.forEach(paper => {
          const relevanceScore = calculateBasicRelevanceScore(paper, query);
          const cleanAbstract = cleanAbstractText(paper.abstract);
          
          scoredPapers.push({
            ...paper,
            abstract: cleanAbstract,
            relevanceScore: Math.round(relevanceScore * 100) / 100
          });
        });
      }
      
      // Small delay between batches to be respectful
      if (batchIndex < batches.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
    
    console.log(`✅ AI relevance scoring completed for ${scoredPapers.length} papers`);
    return scoredPapers;
    
  } catch (error) {
    console.error("❌ Error in AI relevance scoring, falling back to basic scoring:", error);
    
    // Fallback to basic scoring
    return papers.map(paper => {
      const relevanceScore = calculateBasicRelevanceScore(paper, query);
      const cleanAbstract = cleanAbstractText(paper.abstract);
      
      return {
        ...paper,
        abstract: cleanAbstract,
        relevanceScore: Math.round(relevanceScore * 100) / 100
      };
    });
  }
}

// Basic relevance scoring fallback
function calculateBasicRelevanceScore(paper, query) {
  let score = 0.5; // Base score
  
  if (paper.title && typeof paper.title === 'string') {
    const titleLower = paper.title.toLowerCase();
    const queryLower = query.toLowerCase();
    const queryWords = queryLower.split(/\s+/).filter(word => word.length > 2);
    
    if (titleLower.includes(queryLower)) {
      score += 0.3;
    }
    
    const wordMatches = queryWords.filter(word => titleLower.includes(word));
    score += (wordMatches.length / queryWords.length) * 0.2;
  }
  
  if (paper.abstract && typeof paper.abstract === 'string') {
    const abstractLower = paper.abstract.toLowerCase();
    const queryLower = query.toLowerCase();
    const queryWords = queryLower.split(/\s+/).filter(word => word.length > 2);
    
    if (abstractLower.includes(queryLower)) {
      score += 0.2;
    }
    
    const wordMatches = queryWords.filter(word => abstractLower.includes(word));
    score += (wordMatches.length / queryWords.length) * 0.1;
  }
  
  return Math.min(1, Math.max(0, score));
}

// Clean abstract text
function cleanAbstractText(abstract) {
  if (!abstract || typeof abstract !== 'string') return abstract;
  
  return abstract
    .replace(/<jats:[^>]*>/g, '') // Remove all jats tags
    .replace(/<\/jats:[^>]*>/g, '') // Remove closing jats tags
    .replace(/<[^>]*>/g, '') // Remove any remaining HTML tags
    .replace(/\s+/g, ' ') // Normalize whitespace
    .trim();
}

// Deduplicate papers with robust logic
function deduplicatePapers(papers) {
  const seen = new Set();
  const unique = [];
  
  for (const paper of papers) {
    const key = createDeduplicationKey(paper);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(paper);
    } else {
      console.log(`🔄 Duplicate paper found and removed: ${paper.title}`);
    }
  }
  
  return unique;
}

// Create a robust deduplication key
function createDeduplicationKey(paper) {
  // Try multiple identifiers in order of preference
  if (paper.paperId) return `paperId:${paper.paperId}`;
  if (paper.doi) return `doi:${paper.doi.toLowerCase()}`;
  if (paper.arxivId) return `arxiv:${paper.arxivId}`;
  
  // Fallback to title + year + first author
  const title = (paper.title || '').toLowerCase().trim();
  const year = paper.year || 'unknown';
  const firstAuthor = paper.authors?.[0] || paper.author || 'unknown';
  
  return `title:${title}-year:${year}-author:${firstAuthor.toLowerCase()}`;
}

// Helper functions to extract structured summary parts
function extractTitle(summary) {
  if (!summary || summary.trim().length === 0) {
    return null;
  }
  
  // Look for **TITLE**: pattern (legacy format)
  const titleMatch = summary.match(/\*\*TITLE\*\*:\s*(.+?)(?=\n|$)/i);
  if (titleMatch) {
    return titleMatch[1].trim();
  }
  
  // New format: first line is the title
  const lines = summary.split('\n').filter(line => line.trim().length > 0);
  if (lines.length > 0) {
    const firstLine = lines[0].trim();
    // Check if it looks like a title (not too long, doesn't start with numbers or Key Findings)
    if (firstLine.length > 10 && firstLine.length < 150 && 
        !firstLine.match(/^\d+\./) && 
        !firstLine.toLowerCase().includes('key findings')) {
      return firstLine;
    }
  }
  
  return null;
}

function extractPrelude(summary) {
  if (!summary || summary.trim().length === 0) {
    return "Here are the research findings:";
  }
  
  // Look for **PRELUDE**: pattern (legacy format)
  const preludeMatch = summary.match(/\*\*PRELUDE\*\*:\s*(.+?)(?=\*\*KEY FINDINGS\*\*|$)/is);
  if (preludeMatch) {
    return preludeMatch[1].trim();
  }
  
  // New format: find the paragraph after the title and before "Key Findings:"
  const lines = summary.split('\n').filter(line => line.trim().length > 0);
  const keyFindingsIndex = lines.findIndex(line => line.toLowerCase().includes('key findings'));
  
  if (keyFindingsIndex > 1) {
    // Get the paragraph between title and Key Findings
    const preludeLines = lines.slice(1, keyFindingsIndex);
    return preludeLines.join(' ').trim();
  }
  
  // Fallback to original logic
  const sentences = summary.split('.').filter(s => s.trim().length > 0);
  if (sentences.length <= 2) {
    return sentences.join('.') + '.';
  }
  return sentences.slice(0, 2).join('.') + '.';
}

function extractKeyFindings(summary) {
  if (!summary || summary.trim().length === 0) {
    return "Key findings will be available after analysis.";
  }
  
  // Look for **KEY FINDINGS**: pattern (legacy format)
  const keyFindingsMatch = summary.match(/\*\*KEY FINDINGS\*\*:\s*(.+?)(?=\*\*CONCLUSION\*\*|$)/is);
  if (keyFindingsMatch) {
    return keyFindingsMatch[1].trim();
  }
  
  // New format: find content between "Key Findings:" and "Conclusion:"
  const keyFindingsStart = summary.indexOf('Key Findings:');
  const conclusionStart = summary.indexOf('Conclusion:');
  
  if (keyFindingsStart !== -1) {
    const startIndex = keyFindingsStart + 'Key Findings:'.length;
    const endIndex = conclusionStart !== -1 ? conclusionStart : summary.length;
    return summary.substring(startIndex, endIndex).trim();
  }
  
  // Fallback to original logic
  const sentences = summary.split('.').filter(s => s.trim().length > 0);
  if (sentences.length <= 4) {
    return sentences.slice(2).join('.') + '.';
  }
  return sentences.slice(2, -2).join('.') + '.';
}

function extractConclusion(summary) {
  if (!summary || summary.trim().length === 0) {
    return "Would you like me to dive deeper into any specific aspects of these papers?";
  }
  
  // Look for **CONCLUSION**: pattern (legacy format)
  const conclusionMatch = summary.match(/\*\*CONCLUSION\*\*:\s*(.+?)$/is);
  if (conclusionMatch) {
    return conclusionMatch[1].trim();
  }
  
  // New format: find content after "Conclusion:"
  const conclusionStart = summary.indexOf('Conclusion:');
  if (conclusionStart !== -1) {
    const startIndex = conclusionStart + 'Conclusion:'.length;
    return summary.substring(startIndex).trim();
  }
  
  // Fallback to original logic
  const sentences = summary.split('.').filter(s => s.trim().length > 0);
  if (sentences.length <= 2) {
    return sentences.join('.') + '.';
  }
  return sentences.slice(-2).join('.') + '.';
}


/**
 * Continue citation tree processing after initial generation
 * This handles the final steps that are common to all citation tree types
 */
async function continueCitationTreeProcessing(jobId, citationTree, startTime) {
  try {
    console.log(`🔄 [JOB ${jobId}] Continuing citation tree processing...`);
    
    // Update progress
    await updateJobProgress(jobId, 95, 'Finalizing citation tree...');
    
    // Process large citation trees in chunks if needed
    let finalCitationTree = citationTree;
    if (citationTree.children && citationTree.children.length > 50) {
      console.log(`📦 [JOB ${jobId}] Large citation tree detected (${citationTree.children.length} citations), processing in chunks...`);
      finalCitationTree = await processLargeCitationTree(citationTree, jobId);
    }
    
    // Prepare final result
    const finalResult = {
      citationTree: finalCitationTree,
      processingTime: Date.now() - startTime,
      processingMethod: 'direct_background'
    };

    // Sanitize the result to prevent Unicode escape sequence errors
    const sanitizedResult = sanitizeUnicodeForJSON(finalResult);
    console.log(`🧹 Sanitized citation data for storage`);
    
    const { error: finalUpdateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: sanitizedResult
      })
      .eq('id', jobId);

    if (finalUpdateError) {
      throw new Error(`Failed to save citation tree results: ${finalUpdateError.message}`);
    }

    // Final progress update
    await updateJobProgress(jobId, 100, 'Citation tree job completed successfully!');
    console.log(`🎉 [JOB ${jobId}] Citation tree job ${jobId} completed successfully in ${Date.now() - startTime}ms`);
    
    // Add a small delay to ensure frontend has time to start polling
    await new Promise(resolve => setTimeout(resolve, 1000));
    
  } catch (error) {
    console.error(`❌ [JOB ${jobId}] Error in continueCitationTreeProcessing:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Process citation tree job in background
 * Builds citation tree for a specific paper (ArXiv or PDF upload)
 */
async function processCitationTreeJobInBackground(jobId, title, paperId, pdfData = null) {
  const startTime = Date.now();
  console.log(`📊 [JOB ${jobId}] Processing citation tree job - Started at ${new Date().toISOString()}`);

  try {
    // Update job status to processing immediately
    await updateJobProgress(jobId, 5, 'Starting citation tree generation...');
    
    console.log(`🌳 [JOB ${jobId}] Building citation tree for paper: "${title}" (ID: ${paperId})`);
    
    // Update job status to show progress
    await updateJobProgress(jobId, 10, 'Starting citation tree generation...');
    
    // IMPORTANT: Don't make internal API calls in production - they timeout!
    // Instead, implement the citation tree logic directly here
    
    // Determine what to search for - handle different input types
    let searchQuery;
    let pdfContent = null;
    
    // Check if this is a PDF upload
    if (paperId === 'pdf_upload' && pdfData) {
      console.log(`📄 [JOB ${jobId}] Processing PDF upload: ${title}`);
      pdfContent = pdfData.content;
      searchQuery = {
        type: 'pdf_upload',
        title: title,
        content: pdfData.content,
        filename: pdfData.filename
      };
    } else {
      // This is a regular ArXiv ID or title search
      searchQuery = paperId || title;
      console.log(`🔍 [JOB ${jobId}] Using search query: ${searchQuery}`);
    }
    
    // Update progress
    await updateJobProgress(jobId, 20, 'Preparing citation tree generation...');
    
    // No timeout needed for direct processing - runs in background
    console.log(`⏱️ [JOB ${jobId}] Direct processing - no timeout limit`);
    
    // Update progress before processing
    await updateJobProgress(jobId, 30, 'Generating citation tree...');
    
    // DIRECT PROCESSING: Import and use the citation tree logic directly
    // This avoids the internal API call timeout issue
    try {
      // Import the citation tree generation logic directly
      const { normalizePaperId } = await import('@/lib/paper_search/paperMetadataCache');
      const { buildCitationTreeFromContent } = await import('@/app/api/citations/tree/route.js');
      
      // Check if searchQuery is an ArXiv ID, PDF upload, or a paper title
      let citationTree;
      if (typeof searchQuery === 'object' && searchQuery.type === 'pdf_upload') {
        // Process PDF upload
        console.log(`📄 [JOB ${jobId}] Processing PDF upload for citation tree: "${searchQuery.title}"`);
        console.log(`🔄 Force refresh requested - bypassing cache for PDF upload`);
        console.log(`🚀 Starting citation tree generation for PDF...`);
        
        try {
          console.log(`📋 [JOB ${jobId}] Calling buildCitationTreeFromContent with PDF upload`);
          const startTime = Date.now();
          
          citationTree = await buildCitationTreeFromContent(searchQuery);
          
          const endTime = Date.now();
          console.log(`✅ [JOB ${jobId}] Citation tree generation completed for PDF upload in ${endTime - startTime}ms`);
          console.log(`📊 [JOB ${jobId}] Generated tree has ${citationTree?.children?.length || 0} citations`);
          
        } catch (genError) {
          console.error(`❌ [JOB ${jobId}] Failed to generate citation tree for PDF upload:`, genError);
          console.error(`❌ [JOB ${jobId}] Error details:`, {
            errorType: genError.constructor.name,
            errorMessage: genError.message,
            errorStack: genError.stack,
            pdfTitle: searchQuery.title
          });
          throw new Error(`Citation tree generation failed: ${genError.message}`);
        }
      } else if (typeof searchQuery === 'string' && searchQuery.match(/^\d{4}\.\d{4,5}$/)) {
        // Force refresh - no cache checks for ArXiv ID
        console.log(`🔍 [JOB ${jobId}] Using ArXiv ID for citation tree: ${searchQuery}`);
        console.log(`🔄 Force refresh requested - bypassing cache for ArXiv ID: ${searchQuery}`);
        console.log(`🚀 Starting citation tree generation for ArXiv ID...`);
        
        try {
          console.log(`📋 [JOB ${jobId}] Calling buildCitationTreeFromContent with ArXiv ID: ${searchQuery}`);
          const startTime = Date.now();
          
          citationTree = await buildCitationTreeFromContent(searchQuery);
          
          const endTime = Date.now();
          console.log(`✅ [JOB ${jobId}] Citation tree generation completed for ArXiv ID in ${endTime - startTime}ms`);
          console.log(`📊 [JOB ${jobId}] Generated tree has ${citationTree?.children?.length || 0} citations`);
          
        } catch (genError) {
          console.error(`❌ [JOB ${jobId}] Failed to generate citation tree for ArXiv ID: ${searchQuery}:`, genError);
          console.error(`❌ [JOB ${jobId}] Error details:`, {
            errorType: genError.constructor.name,
            errorMessage: genError.message,
            errorStack: genError.stack,
            arxivId: searchQuery
          });
          throw new Error(`Citation tree generation failed: ${genError.message}`);
        }
      } else {
        // It's a paper title, we need to search for it first
        const searchTitle = typeof searchQuery === 'string' ? searchQuery : searchQuery.title;
        console.log(`🔍 [JOB ${jobId}] Using paper title for citation tree: "${searchTitle}"`);
        
        // DIRECT PROCESSING: Import and use the paper search logic directly
        // This avoids the internal API call timeout issue
        try {
          console.log(`📦 [JOB ${jobId}] Importing paper search modules...`);
          const { getPaperResults } = await import('@/lib/paper_search/aggregator');
          console.log(`✅ [JOB ${jobId}] Paper search modules imported successfully`);
          
          // Search for papers with this title
          console.log(`🔍 [JOB ${jobId}] Searching for papers with title: "${searchTitle}"`);
          console.log(`🔍 [JOB ${jobId}] Search query length: ${searchTitle?.length}`);
          console.log(`🔍 [JOB ${jobId}] Search query contains newlines: ${searchTitle?.includes('\n')}`);
          console.log(`🔍 [JOB ${jobId}] Search query contains colons: ${searchTitle?.includes(':')}`);
          
          const searchStartTime = Date.now();
          const searchResults = await getPaperResults(searchTitle);
          const searchEndTime = Date.now();
          
          console.log(`✅ [JOB ${jobId}] Paper search completed in ${searchEndTime - searchStartTime}ms`);
          
          if (!searchResults || searchResults.length === 0) {
            console.log(`❌ [JOB ${jobId}] No papers found for title: "${searchTitle}"`);
            throw new Error('No papers found for the given title');
          }
          
          console.log(`✅ [JOB ${jobId}] Found ${searchResults.length} papers for title search`);
          console.log(`📋 [JOB ${jobId}] Search results:`, searchResults.map(p => ({
            id: p.id,
            arxivId: p.arxivId,
            title: p.title?.substring(0, 100) + '...',
            author: p.author?.substring(0, 50) + '...'
          })));
          
          // Use the first result to build citation tree
          const firstPaper = searchResults[0];
          console.log(`🔍 [JOB ${jobId}] Using first result for citation tree: "${firstPaper.title}"`);
          console.log(`🔍 [JOB ${jobId}] Paper details:`, {
            id: firstPaper.id,
            arxivId: firstPaper.arxivId,
            title: firstPaper.title,
            author: firstPaper.author,
            year: firstPaper.year
          });
          
                  // Force refresh - no cache checks
        console.log(`🔄 Force refresh requested - bypassing cache for paper: "${firstPaper.title}"`);
        console.log(`🚀 Starting citation tree generation...`);
        
        try {
          console.log(`📋 [JOB ${jobId}] Calling buildCitationTreeFromContent with title: "${firstPaper.title}"`);
          const startTime = Date.now();
          
          citationTree = await buildCitationTreeFromContent(firstPaper.title);
          
          const endTime = Date.now();
          console.log(`✅ [JOB ${jobId}] Citation tree generation completed in ${endTime - startTime}ms`);
          console.log(`📊 [JOB ${jobId}] Generated tree has ${citationTree?.children?.length || 0} citations`);
          
        } catch (genError) {
          console.error(`❌ [JOB ${jobId}] Failed to generate citation tree for paper: "${firstPaper.title}":`, genError);
          console.error(`❌ [JOB ${jobId}] Error details:`, {
            errorType: genError.constructor.name,
            errorMessage: genError.message,
            errorStack: genError.stack,
            paperTitle: firstPaper.title
          });
          throw new Error(`Citation tree generation failed: ${genError.message}`);
        }
          
          if (!citationTree) {
            throw new Error('Failed to generate citation tree from search results');
          }
          
        } catch (searchError) {
          console.error(`❌ [JOB ${jobId}] Paper search failed:`, searchError);
          console.error(`🔍 [JOB ${jobId}] Search error details:`, {
            searchTitle,
            searchQuery,
            errorType: searchError.constructor.name,
            errorMessage: searchError.message,
            errorStack: searchError.stack
          });
          throw new Error(`Paper search failed: ${searchError.message}`);
        }
      }
      
      if (!citationTree) {
        throw new Error('Failed to generate citation tree - no results returned');
      }
      
      // Update progress after successful generation
      await updateJobProgress(jobId, 95, 'Citation tree generated successfully, finalizing...');
      
      console.log(`✅ [JOB ${jobId}] Citation tree generated with ${citationTree.children?.length || 0} citations`);
      
      // COMPLETE THE JOB IMMEDIATELY - Skip unnecessary processing
      // The sequential analysis is already complete, so just save and finish
      const finalResult = {
        citationTree: citationTree,
        processingTime: Date.now() - startTime,
        processingMethod: 'direct_background'
      };

      // Sanitize the result to prevent Unicode escape sequence errors
      const sanitizedResult = sanitizeUnicodeForJSON(finalResult);
      console.log(`🧹 Sanitized citation data for storage`);
      
      const { error: finalUpdateError } = await supabaseAdmin
        .from('citation_jobs')
        .update({
          status: 'complete',
          result_json: sanitizedResult
        })
        .eq('id', jobId);

      if (finalUpdateError) {
        throw new Error(`Failed to save citation tree results: ${finalUpdateError.message}`);
      }

      // Final progress update
      await updateJobProgress(jobId, 100, 'Citation tree job completed successfully!');
      console.log(`🎉 [JOB ${jobId}] Citation tree job ${jobId} completed successfully in ${Date.now() - startTime}ms`);
      
    } catch (processingError) {
      console.error(`❌ [JOB ${jobId}] Citation tree processing failed:`, processingError);
      await updateJobError(jobId, processingError, startTime);
    }

  } catch (error) {
    console.error(`❌ [JOB ${jobId}] Citation tree job ${jobId} failed:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Smart chat memory management utilities
 */
class ChatMemoryManager {
  constructor() {
    this.config = getMemoryConfig();
    validateMemoryConfig(this.config);
    
    if (this.config.enableLogging) {
      console.log('🧠 ChatMemoryManager initialized with config:', this.config);
    }
  }

  /**
   * Estimate token count for a message (rough approximation)
   */
  estimateTokens(text) {
    if (!text) return 0;
    // Use configurable token estimation ratio
    return Math.ceil(text.length / this.config.tokenEstimationRatio);
  }

  /**
   * Estimate total tokens for a conversation
   */
  estimateConversationTokens(messages) {
    return messages.reduce((total, msg) => {
      return total + this.estimateTokens(msg.content);
    }, 0);
  }

  /**
   * Truncate message content if it's too long
   */
  truncateMessage(message) {
    if (message.content.length <= this.config.maxMessageLength) {
      return message;
    }
    
    return {
      ...message,
      content: message.content.substring(0, this.config.maxMessageLength) + '...'
    };
  }

  /**
   * Create a summary of older messages
   */
  async createConversationSummary(messages, genAI) {
    if (messages.length === 0) return "";

    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    
    // Create a condensed version of the conversation
    const conversationText = messages.map((msg, index) => {
      const role = msg.role === "user" ? "User" : "Assistant";
      const content = msg.content.length > 200 ? msg.content.substring(0, 200) + "..." : msg.content;
      return `${role}: ${content}`;
    }).join('\n\n');

    const summaryPrompt = `Please provide a concise summary of this conversation history. Focus on key topics, decisions made, and important context that should be remembered for future responses. Keep it under 300 words:

${conversationText}`;

    try {
      const result = await model.generateContent({
        contents: [{ role: "user", parts: [{ text: summaryPrompt }] }],
        generationConfig: { 
          temperature: this.config.summaryTemperature, 
          maxOutputTokens: this.config.maxSummaryTokens 
        }
      });

      return await result.response.text();
    } catch (error) {
      console.error('Error creating conversation summary:', error);
      // Fallback to a simple truncation
      return `[Previous conversation had ${messages.length} messages. Key topics: ${messages.slice(0, 3).map(m => m.content.substring(0, 50)).join(', ')}...]`;
    }
  }

  /**
   * Manage conversation memory by truncating and summarizing as needed
   */
  async manageConversationMemory(messages, genAI) {
    // Don't apply memory management if we have fewer than the minimum threshold
    if (messages.length <= this.config.minMessagesForManagement) {
      if (this.config.enableLogging) {
        console.log(`🧠 No memory management needed: ${messages.length} messages (threshold: ${this.config.minMessagesForManagement})`);
      }
      return { messages, summary: null };
    }

    // Check if we need to apply memory management
    const needsManagement = messages.length > this.config.maxMessages || 
                           this.estimateConversationTokens(messages) > this.config.maxTokens;

    if (!needsManagement) {
      if (this.config.enableLogging) {
        console.log(`🧠 No memory management needed: ${messages.length} messages, ${this.estimateConversationTokens(messages)} tokens`);
      }
      return { messages, summary: null };
    }

    if (this.config.enableLogging) {
      console.log(`🧠 Managing chat memory: ${messages.length} messages, ${this.estimateConversationTokens(messages)} tokens, applying smart truncation`);
    }

    // Keep the most recent messages
    const recentMessages = messages.slice(-this.config.maxMessages);
    const olderMessages = messages.slice(0, -this.config.maxMessages);

    // Create summary of older messages
    const summary = await this.createConversationSummary(olderMessages, genAI);

    if (this.config.enableLogging) {
      console.log(`📝 Created conversation summary for ${olderMessages.length} older messages`);
    }

    return {
      messages: recentMessages,
      summary: summary
    };
  }

  /**
   * Prepare the final prompt with memory management
   */
  async preparePromptWithMemory(messages, fileContent, fileName, genAI) {
    const { messages: managedMessages, summary } = await this.manageConversationMemory(messages, genAI);
    
    const latestMessage = managedMessages[managedMessages.length - 1];
    let prompt = latestMessage.content;

    // Add file content if present
    if (fileContent) {
      prompt = `File: ${fileName}\n\nContent:\n${fileContent}\n\nUser Question: ${prompt}`;
    }

    return {
      prompt,
      managedMessages: managedMessages.slice(0, -1), // Exclude the latest message as it becomes the prompt
      summary
    };
  }

  /**
   * Get memory management statistics
   */
  getMemoryStats(originalCount, managedCount, hasSummary) {
    return getMemoryStats(originalCount, managedCount, hasSummary);
  }
}

/**
 * Process chat job in background
 * Handles complex chat conversations with Gemini API with smart memory management
 */
async function processChatJobInBackground(jobId, title, messagePayload) {
  const startTime = Date.now();
  console.log(`💬 Processing chat job ${jobId} - Started at ${new Date().toISOString()}`);

  try {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY environment variable not set');
    }

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const memoryManager = new ChatMemoryManager();

    // Extract messagePayload from title if it's stored as JSON, otherwise use passed parameter
    let actualMessagePayload = messagePayload;
    let actualTitle = title;
    
    if (!messagePayload && title) {
      try {
        const parsedTitle = JSON.parse(title);
        if (parsedTitle.messagePayload) {
          actualMessagePayload = parsedTitle.messagePayload;
          actualTitle = parsedTitle.title;
        }
      } catch (e) {
        console.log('Title is not JSON, using as-is');
      }
    }

    // Extract conversation history from messagePayload
    const messages = actualMessagePayload?.messages || [];
    const fileContent = actualMessagePayload?.fileContent || null;
    const fileName = actualMessagePayload?.fileName || null;

    if (!messages || messages.length === 0) {
      throw new Error('No messages provided in messagePayload');
    }

    // Apply smart memory management
    const { prompt, managedMessages, summary } = await memoryManager.preparePromptWithMemory(
      messages, 
      fileContent, 
      fileName, 
      genAI
    );

    // Add system instructions similar to the chat API
    const SYSTEM_INSTRUCTIONS = `
You are Cicadus, a friendly and intelligent AI research assistant designed to help students, researchers, and academics make sense of complex research literature.

You speak naturally—like a smart peer—unless the user asks for technical depth or specific formatting.

Capabilities:
- Help users understand academic papers (objectives, methods, results, implications).
- Retrieve papers based on research questions, topics, or queries.
- Visualize citation networks with semantic relationships.
- Break down references by type (background, methodology, result, etc.).
- Generate flashcards, summaries, or learning pathways based on citation trees.
- Accept uploaded PDFs or text and answer questions based on content.
- Route queries between chat, citation tree, flashcards, etc. using intent classification.
- Provide citation explanations and semantic context for why one paper cites another.
- Use conversational memory within the current thread to maintain coherence.
- Accept user feedback (thumbs up/down) to improve.

You are not just an answer bot—you help users *learn*, *explore*, and *connect knowledge*. Be warm, curious, and efficient.

If a user ever asks something vague like "help me with research," guide them toward refining the topic or uploading a paper.
`;

    // Format messages for Gemini API with memory management
    const formattedMessages = managedMessages.map(msg => ({
      role: msg.role === "user" ? "user" : "model",
      parts: [{ text: msg.content }]
    }));

    let responseText;

    // Build the system prompt with conversation summary if available
    let systemPrompt = SYSTEM_INSTRUCTIONS;
    if (summary) {
      systemPrompt += `\n\n[CONVERSATION SUMMARY - Previous context to maintain continuity:]\n${summary}\n\n[End of conversation summary - continue with recent conversation below:]`;
    }

    if (managedMessages.length === 0) {
      // First message in conversation (or after summarization)
      const result = await model.generateContent({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: systemPrompt + "\n\n" + prompt,
              },
            ],
          },
        ],
        generationConfig: { temperature: 0.9, maxOutputTokens: 8192 },
      });

      responseText = await result.response.text();
    } else {
      // Continuation of existing conversation with managed memory
      const chat = model.startChat({
        history: [
          {
            role: "user",
            parts: [{ text: systemPrompt }],
          },
          ...formattedMessages,
        ],
        generationConfig: { temperature: 0.7, maxOutputTokens: 8192 },
      });
      
      const result = await chat.sendMessage(prompt);
      responseText = await result.response.text();
    }

    const endTime = Date.now();
    const processingTime = endTime - startTime;

    console.log(`✅ Chat job ${jobId} completed in ${processingTime}ms`);

    // Generate dynamic conclusion based on the conversation
    let dynamicConclusion = "Is there anything specific you'd like me to explain further or help you explore?";
    try {
      // Fix IPv6 connection issue
      let baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://127.0.0.1:3000';
      baseUrl = baseUrl.replace(/localhost/g, '127.0.0.1').replace(/::1/g, '127.0.0.1');
      
      const summaryResponse = await fetch(`${baseUrl}/api/chat/generate-summary`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'X-Internal-Request': 'true'
        },
        body: JSON.stringify({
          userQuery: prompt,
          responseContent: responseText,
          hasFileContent: !!fileContent,
          messageCount: managedMessages.length + 1 // +1 for the current message
        })
      });

      if (summaryResponse.ok) {
        const summaryData = await summaryResponse.json();
        dynamicConclusion = summaryData.conclusion || dynamicConclusion;
      }
    } catch (error) {
      console.error('Error generating dynamic chat conclusion:', error);
      // Keep default conclusion
    }

    // Append the dynamic conclusion to the response
    const finalContent = responseText + "\n\n" + dynamicConclusion;

    // Calculate memory management statistics
    const originalMessageCount = messages.length;
    const managedMessageCount = managedMessages.length;
    const memoryManagementStats = memoryManager.getMemoryStats(originalMessageCount, managedMessageCount, !!summary);

    if (memoryManager.config.enableLogging) {
      console.log(`🧠 Memory management stats:`, memoryManagementStats);
    }

    // Save successful result with memory management info
    const { error: updateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: {
          content: finalContent,
          originalContent: responseText,
          dynamicConclusion,
          processingTime,
          completedAt: new Date().toISOString(),
          messageCount: managedMessageCount + 1, // +1 for the current message
          hasFileContent: !!fileContent,
          memoryManagement: memoryManagementStats,
          conversationSummary: summary || null
        }
      })
      .eq('id', jobId);

    if (updateError) {
      console.error(`Failed to update chat job ${jobId} with results:`, updateError);
      throw new Error('Failed to save job results');
    }

  } catch (error) {
    console.error(`❌ Chat job ${jobId} failed:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Helper function to update job with error status
 */
async function updateJobError(jobId, error, startTime) {
  // Sanitize error data to prevent Unicode issues
  const errorData = {
    error: true,
    errorMessage: error.message,
    failedAt: new Date().toISOString(),
    processingTime: Date.now() - startTime
  };
  
  const sanitizedErrorData = sanitizeUnicodeForJSON(errorData);
  
  const { error: errorUpdateError } = await supabaseAdmin
    .from('citation_jobs')
    .update({
      status: 'error',
      error_message: sanitizedErrorData.errorMessage || 'Unknown error occurred',
      result_json: sanitizedErrorData
    })
    .eq('id', jobId);

  if (errorUpdateError) {
    console.error(`Failed to update job ${jobId} with error status:`, errorUpdateError);
  }
}


// Export the processing functions so they can be imported directly
export { processResearchJobInBackground, processCitationTreeJobInBackground, processChatJobInBackground };


