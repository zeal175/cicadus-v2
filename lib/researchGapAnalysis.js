import { GoogleGenerativeAI } from "@google/generative-ai";
import { getCanonicalPaperId } from './paperIdResolver';

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

/**
 * Extract explicit future research statements from papers
 * SAFE: Only extracts what authors explicitly say, no AI judgment
 */
async function extractExplicitFutureResearch(papers) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });

  // Focus on papers with full text or detailed abstracts
  // Use top 30 papers by relevance (already sorted by caller)
  const papersWithContent = papers
    .filter(p => (p.fullText && p.fullText.length > 500) || (p.abstract && p.abstract.length > 200))
    .slice(0, 30); // Use top 30 by relevance for better coverage

  if (papersWithContent.length === 0) {
    return [];
  }

  const paperContexts = papersWithContent.map((paper, index) => {
    const content = paper.fullText 
      ? paper.fullText.substring(0, 3000) + (paper.fullText.length > 3000 ? '...' : '')
      : (paper.abstract || '').substring(0, 1000);
    
    return `Paper ${index + 1}: "${paper.title || 'Untitled'}" (${paper.year || 'Unknown'})
Content excerpt:
${content}`;
  }).join('\n\n---\n\n');

  const prompt = `You are extracting EXPLICIT statements about future research directions from research papers. Your job is to find what the authors themselves say, NOT to infer or judge.

CRITICAL: Stay focused on the user's query. The top 30 papers provided are already sorted by relevance. Only extract future research statements that are directly relevant to the research topic. Do not include tangential or loosely related statements.

Extract ALL statements that explicitly mention:
- "Future research should..."
- "Further studies are needed to..."
- "Additional research is required..."
- "We recommend investigating..."
- "Future work should explore..."
- "Limitations suggest that..."
- "This study did not examine..."
- "Future investigations should..."
- "More research is needed..."
- "Further investigation is warranted..."

For each explicit statement found, extract:
1. The exact quote or close paraphrase
2. Which paper it came from (title)
3. The context (what limitation or gap the authors identified)

Return as JSON array with ALL statements found (aim for at least 3-5 statements if available):
[
  {
    "statement": "Exact quote or close paraphrase",
    "paperTitle": "Title of paper",
    "paperYear": 2023,
    "context": "Brief context about what limitation/gap this addresses"
  },
  {
    "statement": "Another explicit statement",
    "paperTitle": "Another paper title",
    "paperYear": 2023,
    "context": "Context for this statement"
  }
]

CRITICAL REQUIREMENTS:
- Extract MULTIPLE statements if they exist (do not stop at just one)
- Only extract statements that EXPLICITLY mention future research needs
- Do NOT infer gaps that aren't explicitly stated
- Do NOT rank or prioritize these statements
- Present them neutrally as facts
- If multiple papers have future research statements, include statements from different papers
- Aim to extract at least 3-5 statements if available across the papers

Papers to analyze:
${paperContexts}`;

  try {
    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3, // Lower temperature for more factual extraction
        maxOutputTokens: 4000, // Increased to allow more statements
        responseMimeType: "application/json",
      },
    });

    const responseText = result.response.text();
    const cleanedText = responseText
      .replace(/```json\s*/g, '')
      .replace(/```\s*/g, '')
      .trim();
    
    const statements = JSON.parse(cleanedText);
    return Array.isArray(statements) ? statements : [];
  } catch (error) {
    console.error('Error extracting explicit future research statements:', error);
    return [];
  }
}

/**
 * Build comparison tables showing what has been studied
 * SAFE: Organizing facts, not making judgments
 */
async function buildComparisonTables(papers) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });

  // Use top 30 papers by relevance (already sorted by caller)
  const paperSummaries = papers.slice(0, 30).map((paper, index) => {
    const title = paper.title || 'Untitled';
    const year = paper.year || 'Unknown';
    const abstract = (paper.abstract || paper.excerpt || '').substring(0, 300);
    
    return `Paper: "${title}" (${year})
${abstract}${abstract.length >= 300 ? '...' : ''}`;
  }).join('\n\n');

  const prompt = `Analyze these papers and organize what has been studied into comparison tables. Your job is to ORGANIZE FACTS, not make judgments.

CRITICAL: Stay focused on the user's query. The top 30 papers provided are already sorted by relevance to the query. Only include information directly relevant to the research topic. Do not deviate into tangential areas.

Create tables showing:

1. **Methodologies Used**: What methods/approaches have been used?
   Format: Method | Papers using it | Specific description

2. **Demographics/Populations Studied**: What human populations or demographic groups have been studied?
   Format: Population | Papers studying it | Sample size (REQUIRED)
   IMPORTANT: Only include HUMAN populations, demographic groups, or study participants/subjects.
   CRITICAL: ONLY include entries where sample size is explicitly mentioned. If sample size is not specified, DO NOT include that population in the table. 
   DO NOT include:
   - Biological samples (cells, tissues, organs, plants, animals as materials)
   - Inanimate objects or materials
   - Study materials or specimens
   - Technical components or systems
   
   Examples of VALID populations:
   - "Adolescents (13-18 years) with ADHD"
   - "Adults (18-65 years) in urban settings"
   - "Elderly patients (65+) with diabetes"
   - "Healthcare workers in hospital settings"
   - "Students in primary education"
   
   Examples of INVALID (do NOT include):
   - "Cancer cells" ❌ (this is a biological sample, not a population)
   - "Plant leaves" ❌ (this is a material, not a population)
   - "Neural networks" ❌ (this is a technical system, not a population)
   - "Mice" ❌ (unless the study is specifically about mouse populations as subjects, not as materials)

3. **Key Findings**: What are the main findings across papers?
   Format: Finding | Papers reporting it | Agreement level (if multiple papers)

4. **Geographic/Context Coverage**: Where/under what conditions?
   Format: Context | Papers | Notes

Return as JSON:
{
  "methodologies": [
    {"method": "...", "papers": ["Full Paper Title 1", "Full Paper Title 2"], "description": "..."}
  ],
  "demographics": [
    {"population": "...", "papers": ["Full Paper Title 1"], "sampleSize": "n=150"} // sampleSize is REQUIRED - only include if explicitly mentioned
  ],
  "findings": [
    {"finding": "...", "papers": ["Full Paper Title 1", "Full Paper Title 2"], "agreement": "consistent" | "mixed" | "contradictory"}
  ],
  "contexts": [
    {"context": "...", "papers": ["Full Paper Title 1"], "notes": "..."}
  ]
}

CRITICAL: For the "papers" field in each entry, use the EXACT FULL TITLE of each paper as shown in the list above. Do NOT use "Paper 1", "Paper 2", or any numbered references. Use the complete paper title in quotes exactly as it appears.

CRITICAL REQUIREMENTS FOR DESCRIPTIONS:

**For Methodologies:**
- Be SPECIFIC and PRECISE about what each paper actually does
- Reference the actual research focus, techniques, or approaches used
- Include specific details from the papers (e.g., "Evaluates ChatGPT on reasoning tasks using chain-of-thought prompting" NOT "Tests AI models")
- Avoid vague generic descriptions like "Summarizes research" or "Analyzes data"
- Instead, say exactly what they summarize or analyze (e.g., "Reviews 50 studies on transformer architectures in NLP")
- Include specific methods, tools, or techniques mentioned in the papers
- Reference the actual domain, application, or focus area

**Examples of GOOD descriptions:**
- "Evaluates GPT-4's performance on medical diagnosis tasks using 500 clinical cases"
- "Develops a fine-tuning method for BERT to improve sentiment analysis on Twitter data"
- "Reviews 30 studies on attention mechanisms in vision transformers published 2020-2023"
- "Conducts randomized controlled trial testing intervention X on 200 participants with condition Y"

**Examples of BAD descriptions (too vague):**
- "Summarizes and analyzes existing research" ❌
- "Focuses on creating and improving AI models" ❌
- "Involves data collection and analysis" ❌
- "Presents opinions and arguments" ❌

**For Demographics/Populations:**
- ONLY include HUMAN populations, demographic groups, or study participants
- CRITICAL: Each population entry MUST include at least 2 qualifiers (e.g., age + condition, location + cohort type, age + occupation, condition + setting)
- CRITICAL: sampleSize is REQUIRED - ONLY include entries where sample size is explicitly mentioned in the paper. If sample size is not specified, DO NOT include that population in the demographics table at all.
- Be specific about the exact population studied (age ranges, conditions, characteristics)
- Include demographic details: age, gender, ethnicity, socioeconomic status, geographic location, occupation, health status, etc.
- Example: "Adolescents (13-18 years) with diagnosed ADHD in urban schools" ✅ (has age + condition + location)
- Example: "Adults (35-55 years) with Type 2 diabetes in clinical trials" ✅ (has age + condition + setting)
- Example: "Patients" ❌ (too vague, no qualifiers)
- Example: "Participants" ❌ (too vague, no qualifiers)
- Example: "Subjects" ❌ (too vague, no qualifiers)
- If a population description has fewer than 2 qualifiers, mark it as "Unspecified human participants" with low confidence
- DO NOT include biological samples, materials, or inanimate objects
- If a paper only studies cells, tissues, plants, or materials without human subjects, DO NOT include it in the populations table
- If unsure whether something is a population or a material, ask: "Is this a group of people being studied?" If no, exclude it.

**For Findings:**
- State the exact finding, not a category
- Include specific metrics, results, or conclusions when mentioned
- Example: "Intervention X shows 25% improvement in Y metric" NOT "Shows improvement"

**For Contexts:**
- Be specific about geographic location, setting, or conditions
- Example: "Urban public schools in California, USA" NOT "Educational settings"

IMPORTANT:
- Only include information explicitly stated in papers
- Do NOT infer or assume
- Do NOT rank or prioritize
- Present contradictions neutrally (e.g., "Paper A finds X, Paper B finds Y")
- Descriptions must be PRECISE and SPECIFIC, referencing actual paper content

Papers:
${paperSummaries}`;

  try {
    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 3000,
        responseMimeType: "application/json",
      },
    });

    const responseText = result.response.text();
    const cleanedText = responseText
      .replace(/```json\s*/g, '')
      .replace(/```\s*/g, '')
      .trim();
    
    const tables = JSON.parse(cleanedText);
    
    // Post-process to filter out invalid population entries
    // Remove entries that are clearly not human populations (biological samples, materials, etc.)
    // Also remove entries without sample size
    if (tables.demographics && Array.isArray(tables.demographics)) {
      const invalidKeywords = [
        'cell', 'cells', 'tissue', 'tissues', 'organ', 'organs',
        'plant', 'plants', 'leaf', 'leaves', 'specimen', 'specimens',
        'sample', 'samples', 'material', 'materials', 'component', 'components',
        'system', 'systems', 'model', 'models', 'algorithm', 'network', 'neural'
      ];
      
      tables.demographics = tables.demographics.filter(item => {
        if (!item.population) return false;
        
        // Filter out entries without sample size (REQUIRED)
        // Exclude if sampleSize is missing, empty, or common placeholder values
        const sampleSize = item.sampleSize ? item.sampleSize.trim() : '';
        if (!sampleSize || 
            sampleSize === '' || 
            sampleSize === '—' || 
            sampleSize === 'N/A' || 
            sampleSize === 'n/a' ||
            sampleSize === 'not specified' ||
            sampleSize === 'Not specified' ||
            sampleSize === 'Not mentioned' ||
            sampleSize === 'not mentioned') {
          return false;
        }
        
        const populationLower = item.population.toLowerCase();
        
        // Check if it's clearly a biological sample or material
        const isInvalid = invalidKeywords.some(keyword => 
          populationLower.includes(keyword) && 
          !populationLower.includes('population') && 
          !populationLower.includes('participant') &&
          !populationLower.includes('subject') &&
          !populationLower.includes('patient') &&
          !populationLower.includes('individual') &&
          !populationLower.includes('person') &&
          !populationLower.includes('people') &&
          !populationLower.includes('group')
        );
        
        // Check for human demographic indicators
        const humanIndicators = [
          'human', 'patient', 'participant', 'subject', 'individual', 'person', 'people',
          'adult', 'child', 'adolescent', 'elderly', 'student', 'worker', 'cohort'
        ];
        const hasHumanIndicator = humanIndicators.some(indicator => populationLower.includes(indicator));
        
        // Count qualifiers (age, condition, location, setting, etc.)
        const qualifiers = [
          /\d+\s*(year|yr|month|mo|age)/, // Age ranges
          /(with|diagnosed|suffering|having)\s+[a-z]+/, // Conditions
          /(in|from|at)\s+[a-z\s]+(setting|location|area|region|country|city|urban|rural)/, // Location/setting
          /(male|female|gender|ethnic|socioeconomic)/, // Demographics
          /(clinical|trial|study|cohort|group)/, // Study type
          /(hospital|clinic|school|university|workplace)/ // Setting
        ];
        
        const qualifierCount = qualifiers.filter(regex => regex.test(populationLower)).length;
        
        // Require at least 2 qualifiers OR mark as "Unspecified human participants"
        if (hasHumanIndicator && !isInvalid) {
          if (qualifierCount < 2) {
            // Mark as low-confidence, unspecified
            item.population = "Unspecified human participants";
            item.confidence = "low";
            item.originalDescription = item.population; // Keep original for reference
          } else {
            item.confidence = "high";
          }
          return true; // Keep it but mark confidence
        }
        
        return false; // Exclude if no human indicator
      });
    }
    
    return tables || {
      methodologies: [],
      demographics: [],
      findings: [],
      contexts: []
    };
  } catch (error) {
    console.error('Error building comparison tables:', error);
    return {
      methodologies: [],
      demographics: [],
      findings: [],
      contexts: []
    };
  }
}

/**
 * Get unique paper identifier (uses canonical resolver)
 */
function getPaperIdentifier(paper, index) {
  return getCanonicalPaperId(paper);
}

/**
 * Identify contradictions between papers AND internal tensions within papers
 * SAFE: Showing what papers disagree on, not judging which is right
 */
async function identifyContradictions(papers) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });

  // Create paper identifier map and prepare summaries with full text for evidence extraction
  const paperIdMap = new Map();
  // Use top 30 papers by relevance (already sorted by caller)
  const paperSummaries = papers.slice(0, 30).map((paper, index) => {
    const title = paper.title || 'Untitled';
    const year = paper.year || 'Unknown';
    const identifier = getPaperIdentifier(paper, index);
    
    // Store mapping for validation
    paperIdMap.set(title, identifier);
    
    // Prioritize full text for evidence extraction - use more content for better quote-grounded detection
    let content = '';
    let contentSource = 'abstract';
    
    if (paper.fullText && paper.hasFullText) {
      // Use full text (up to 5000 chars for better evidence extraction)
      content = paper.fullText.substring(0, 5000);
      contentSource = 'full_text';
    } else if (paper.fullText && !paper.hasFullText) {
      // Partial full text available
      content = paper.fullText.substring(0, 3000);
      contentSource = 'partial_full_text';
    } else if (paper.excerpt && paper.excerpt.length > 200) {
      // Use excerpt if available (longer than abstract)
      content = paper.excerpt.substring(0, 1000);
      contentSource = 'excerpt';
    } else {
      // Fallback to abstract only if no full text available
      content = (paper.abstract || '').substring(0, 400);
      contentSource = 'abstract';
    }
    
    return `Paper [ID: ${identifier}]: "${title}" (${year}) [Source: ${contentSource}]
${content}${content.length >= (contentSource === 'full_text' ? 5000 : contentSource === 'partial_full_text' ? 3000 : contentSource === 'excerpt' ? 1000 : 400) ? '...' : ''}`;
  }).join('\n\n---\n\n');

  const prompt = `Analyze these papers and identify TWO distinct types of insights:

CRITICAL: Stay focused on the user's query. The top 30 papers provided are already sorted by relevance. Only identify disagreements and tensions that are directly relevant to the research topic. Do not include tangential or loosely related contradictions.

IMPORTANT: Papers marked with [Source: full_text] or [Source: partial_full_text] contain full text content (up to 5000 or 3000 characters respectively). Use this full text content to find explicit quotes and evidence. Papers marked with [Source: abstract] or [Source: excerpt] have limited content - prioritize papers with full text for more accurate evidence extraction.

1. **DISAGREEMENTS BETWEEN DIFFERENT PAPERS** (Areas of Disagreement)
   - Different findings on the same topic from DIFFERENT papers (check [ID: ...])
   - Conflicting methodologies or approaches from DIFFERENT papers
   - Disagreement on mechanisms or explanations from DIFFERENT papers
   - Contradictory conclusions from DIFFERENT papers
   - Different interpretations of the same data from DIFFERENT papers
   - Opposing views on the same research question from DIFFERENT papers
   - When full text is available ([Source: full_text]), search through the full content to find explicit quotes supporting each position

2. **INTERNAL TENSION / CONDITIONAL REASONING** (within the same paper)
   - A paper acknowledging uncertainty/limitations while still making claims
   - Conditional reasoning where authors use assumptions despite acknowledging gaps
   - Tension between what is known vs. what is assumed within the same paper
   - Methodological assumptions made despite acknowledged limitations
   - Example: "The authors acknowledge uncertainty in X while still constructing models using Y"
   
   CRITICAL: For internal tensions, you MUST extract BOTH statements:
   - Statement 1: The claim/position the paper makes (what they assert)
   - Statement 2: The limitation/uncertainty they acknowledge (what they admit is unknown/limited)
   Both statements come from the SAME paper and create the tension.
   - When full text is available, search through the full content to find explicit quotes for both the claim and the acknowledged limitation

CRITICAL RULES:
- For "Areas of Disagreement": Paper A and Paper B MUST be DIFFERENT papers (check the [ID: ...] in each paper entry)
- If both positions come from the SAME paper ID, classify it as "Internal Tension" instead
- Disagreement requires ≥2 distinct paper sources (different [ID: ...] values)
- Use the EXACT FULL TITLE and [ID: ...] from the list above

For each item found, extract:
1. Type: "disagreement" or "internalTension"
2. What the disagreement/tension is about (specific topic/question)
3. Paper A's position/finding (use EXACT FULL TITLE and include the [ID: ...])
4. Paper B's position/finding (for disagreements only, use EXACT FULL TITLE and include the [ID: ...])
5. Context (what they were studying)
6. Why this is a disagreement/tension (detailed explanation)
7. Stance type: "epistemic" (what is known/unknown), "methodological" (what assumptions are acceptable), or "conclusion" (what is claimed)

Return as JSON array:
[
  {
    "type": "disagreement" | "internalTension",
    "topic": "What they disagree about or what tension exists",
    "paperA": {
      "title": "Exact Full Paper Title from the list above", 
      "paperId": "ID from [ID: ...]", 
      "position": "...", // For disagreements: Paper A's position. For internal tensions: The CLAIM the paper makes.
      "stanceType": "epistemic" | "methodological" | "conclusion",
      "evidence": {
        "sourceText": "Exact quote from the paper supporting this position (if available in the content above)",
        "sectionHint": "Section where this appears (e.g., 'Introduction', 'Results', 'Discussion') or 'unknown'",
        "charStart": 0, // Approximate character position in source text (0 if not available)
        "charEnd": 0 // Approximate end position (0 if not available)
      }
    },
    "paperB": {
      "title": "Exact Full Paper Title from the list above", 
      "paperId": "ID from [ID: ...]", 
      "position": "...", // For disagreements: Paper B's position. For internal tensions: The LIMITATION/UNCERTAINTY the paper acknowledges (from the SAME paper as paperA).
      "stanceType": "epistemic" | "methodological" | "conclusion",
      "evidence": {
        "sourceText": "Exact quote from the paper supporting this position (if available in the content above)",
        "sectionHint": "Section where this appears (e.g., 'Introduction', 'Results', 'Discussion') or 'unknown'",
        "charStart": 0, // Approximate character position in source text (0 if not available)
        "charEnd": 0 // Approximate end position (0 if not available)
      }
    }, // For internal tensions, paperB.title should be the SAME as paperA.title, and paperB.position should be the acknowledged limitation
    "context": "Brief context about what they were studying",
    "disagreementReason": "Detailed explanation (2-4 sentences) of why these positions are contradictory or represent a disagreement/tension. For disagreements: explain what makes Paper A's position different from Paper B's. For internal tensions: explain the conditional reasoning or assumption vs limitation dynamic - how the acknowledged limitation creates tension with the claim being made.",
    "stanceType": "epistemic" | "methodological" | "conclusion" // Overall stance type
  }
]

CRITICAL: For evidence extraction:
- ALWAYS include the exact quote (sourceText) from the paper content if the position is explicitly stated
- Prioritize papers with [Source: full_text] or [Source: partial_full_text] - they contain more content (up to 5000 or 3000 characters) for finding evidence
- When full text is available, search through the entire provided content to find explicit quotes
- Full text provides access to methods, results, discussion sections that may not be in abstracts
- If no explicit quote is found, set sourceText to empty string and note this in the position description
- sectionHint should indicate where in the paper this appears (Introduction, Methods, Results, Discussion, Conclusion, etc.)
- charStart and charEnd are approximate positions in the source text (use 0 if not calculable)
- Evidence MUST be quote-grounded - do not infer or paraphrase without explicit text

CRITICAL VALIDATION:
- For "disagreement" type: paperA.paperId MUST be different from paperB.paperId
- If paperA.paperId === paperB.paperId, it MUST be classified as "internalTension" instead
- Use the EXACT FULL TITLE and paper ID as shown in the list above
- Do NOT use "Paper A", "Paper B", or generic references

IMPORTANT:
- Only identify EXPLICIT contradictions/tensions, not inferred ones
- Present both sides neutrally
- Do NOT judge which paper is "right"
- Do NOT rank contradictions by importance
- For internal tensions: Extract BOTH the claim AND the acknowledged limitation from the same paper
- Aim to find internal tensions from MULTIPLE different papers (not just one paper)
- Each internal tension should come from a different paper when possible

Papers:
${paperSummaries}`;

  try {
    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 4000, // Increased to allow detailed disagreementReason
        responseMimeType: "application/json",
      },
    });

    const responseText = result.response.text();
    const cleanedText = responseText
      .replace(/```json\s*/g, '')
      .replace(/```\s*/g, '')
      .trim();
    
    const rawResults = JSON.parse(cleanedText);
    const results = Array.isArray(rawResults) ? rawResults : [];
    
    // Post-process to validate and separate disagreements from internal tensions
    const validatedDisagreements = [];
    const internalTensions = [];
    
    results.forEach((item) => {
      // Get paper identifiers
      const paperAId = item.paperA?.paperId || 
                      paperIdMap.get(item.paperA?.title) ||
                      papers.find(p => p.title === item.paperA?.title && getPaperIdentifier(p))?.paperId ||
                      papers.find(p => p.title === item.paperA?.title)?.doi ||
                      papers.find(p => p.title === item.paperA?.title)?.arxivId;
      
      const paperBId = item.paperB?.paperId || 
                      paperIdMap.get(item.paperB?.title) ||
                      papers.find(p => p.title === item.paperB?.title && getPaperIdentifier(p))?.paperId ||
                      papers.find(p => p.title === item.paperB?.title)?.doi ||
                      papers.find(p => p.title === item.paperB?.title)?.arxivId;
      
      // Paper identity gate: disagreements require different paper IDs
      if (item.type === 'disagreement' || (!item.type && paperAId && paperBId && paperAId !== paperBId)) {
        // Validate that papers are different
        if (paperAId && paperBId && paperAId !== paperBId) {
          validatedDisagreements.push({
            ...item,
            type: 'disagreement',
            paperA: {
              ...item.paperA,
              paperId: paperAId
            },
            paperB: {
              ...item.paperB,
              paperId: paperBId
            }
          });
        }
      } else if (item.type === 'internalTension' || (!item.type && (!paperBId || paperAId === paperBId))) {
        // Internal tension within a single paper
        // For internal tensions, paperB should contain the limitation/uncertainty statement
        // Even though it's the same paper, we keep both statements for clarity
        internalTensions.push({
          ...item,
          type: 'internalTension',
          paperA: {
            ...item.paperA,
            paperId: paperAId
          },
          // Keep paperB for internal tensions - it contains the limitation statement
          paperB: item.paperB ? {
            ...item.paperB,
            paperId: paperAId, // Same paper ID
            title: item.paperA?.title || item.paperB?.title // Use same title
          } : null
        });
      }
    });
    
    return {
      disagreements: validatedDisagreements,
      internalTensions: internalTensions
    };
  } catch (error) {
    console.error('Error identifying contradictions:', error);
    return {
      disagreements: [],
      internalTensions: []
    };
  }
}

/**
 * Main gap analysis function - FACT-BASED, NO AI JUDGMENT
 * Extracts what papers say, organizes information, shows contradictions
 * Researcher decides what matters
 */
export async function analyzeResearchGaps(papers, userQuery) {
  if (!papers || papers.length === 0) {
    return {
      explicitFutureResearch: [],
      comparisonTables: {
        methodologies: [],
        demographics: [],
        findings: [],
        contexts: []
      },
      contradictions: [],
      summary: "No papers available for gap analysis."
    };
  }

  console.log(`🔍 Extracting factual gap information from ${papers.length} papers...`);

  // Run all extractions in parallel for efficiency
  const [explicitStatements, comparisonTables, contradictionResults] = await Promise.all([
    extractExplicitFutureResearch(papers),
    buildComparisonTables(papers),
    identifyContradictions(papers)
  ]);

  // Handle both old format (array) and new format (object with disagreements/internalTensions)
  const disagreements = Array.isArray(contradictionResults) 
    ? contradictionResults // Backward compatibility
    : (contradictionResults?.disagreements || []);
  const internalTensions = Array.isArray(contradictionResults)
    ? [] // Backward compatibility
    : (contradictionResults?.internalTensions || []);

  // Generate a neutral summary of what was found
  const summary = `Analysis of ${papers.length} papers extracted ${explicitStatements.length} explicit future research statements, organized ${comparisonTables.methodologies.length + comparisonTables.demographics.length + comparisonTables.findings.length} comparison categories, identified ${disagreements.length} areas of disagreement between papers${internalTensions.length > 0 ? `, and ${internalTensions.length} instances of internal tension or conditional reasoning within papers` : ''}.`;

  return {
    explicitFutureResearch: explicitStatements,
    comparisonTables,
    contradictions: disagreements, // Keep for backward compatibility
    internalTensions: internalTensions,
    summary
  };
}

/**
 * Generate follow-up questions based on extracted facts
 * These are exploratory questions, not recommendations
 */
export async function generateFollowUpQuestions(userQuery, papers, gapAnalysis, summary) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });

  // Normalize summary to a short string to avoid calling substring on non-string values
  const summaryText = typeof summary === 'string'
    ? summary
    : (summary?.prelude || summary?.keyFindings || summary?.fullSummary || 'Research findings available');
  const truncatedSummary = summaryText ? summaryText.substring(0, 500) : 'Research findings available';

  const prompt = `Based on the FACTUAL information extracted from papers, generate exploratory questions that help researchers think about the research landscape. These should be NEUTRAL questions, not recommendations.

User query: "${userQuery}"
Research summary: "${truncatedSummary}"

Extracted facts:
- ${gapAnalysis.explicitFutureResearch?.length || 0} explicit future research statements found
- ${gapAnalysis.comparisonTables?.methodologies?.length || 0} methodologies identified
- ${gapAnalysis.contradictions?.length || 0} contradictions found

Generate 3-5 exploratory questions that:
- Help researchers explore the extracted information
- Encourage thinking about contradictions
- Consider what methodologies haven't been used
- Think about what populations/contexts haven't been studied

These should be QUESTIONS, not recommendations. For example:
- "What might explain the contradiction between X and Y?"
- "How might different methodologies affect findings?"
- "What populations or contexts remain unexplored?"

NOT recommendations like:
- "You should investigate X" ❌
- "The most important gap is Y" ❌

Return as JSON array:
["question 1", "question 2", ...]`;

  try {
    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1000,
        responseMimeType: "application/json",
      },
    });

    const responseText = result.response.text();
    const cleanedText = responseText
      .replace(/```json\s*/g, '')
      .replace(/```\s*/g, '')
      .trim();
    
    const questions = JSON.parse(cleanedText);
    return Array.isArray(questions) ? questions : [];
  } catch (error) {
    console.error('Error generating follow-up questions:', error);
    return [
      `What patterns emerge from the ${gapAnalysis.explicitFutureResearch?.length || 0} future research statements?`,
      `How do the identified contradictions inform your research direction?`,
      `What methodologies or populations haven't been explored yet?`
    ];
  }
}
