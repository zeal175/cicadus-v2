# Updated Research Flow - Fact-Based Gap Analysis

## Complete Research Flow

```
User Query
    ↓
Intent Detection (Router)
    ↓
Background Job Creation (citation-jobs)
    ↓
Successive Search (3 iterations)
    ├── Iteration 1: Broad exploration
    │   └── Generate Iterative Summary 1 (progress insights)
    ├── Iteration 2: Focused search (refined by Summary 1)
    │   └── Generate Iterative Summary 2
    └── Iteration 3: Complementary search (refined by Summary 2)
        └── Generate Iterative Summary 3
    ↓
Deduplication
    ├── Remove duplicate papers across sources
    └── Merge metadata from multiple sources
    ↓
Relevance Scoring (AI-Powered)
    ├── Calculate relevance to user query (0-1 scale)
    ├── Generate reasoning for each score
    └── Sort by relevance (primary) + recent year (secondary)
    ↓
Quality Filtering & Ranking ⭐
    ├── Calculate quality scores (multi-factor, heuristic)
    │   ├── Citation count (0-30 points, log-scaled for field normalization)
    │   ├── Recency (0-20 points, non-linear curve with exponential decay)
    │   ├── Venue quality (0-20 points)
    │   ├── Abstract quality (0-15 points)
    │   ├── Peer review status (0-10 points)
    │   └── Source reliability (0-5 points)
    ├── Down-rank low-quality papers (mark with confidence labels, don't filter)
    ├── Track full-text extraction status (full-text / partial / abstract-only)
    └── Sort by relevance (primary) + recent year (secondary) + quality (tertiary)
    ↓
PDF Excerpt Extraction
    ├── Extract full text from top 15 papers (increased from 8)
    ├── Generate relevant excerpts from PDF text
    └── Fallback to abstracts for remaining papers
    ↓
Gap Analysis (FACT-BASED) ⭐ NEW
    ├── Uses top 30 papers by relevance (high relevance + recent year prioritized)
    ├── Extract Explicit Future Research Statements (from top 30 by relevance)
    ├── Build Comparison Tables (from top 30 by relevance)
    │   ├── Populations filter: Require at least 2 qualifiers (age + condition, location + cohort type)
    │   └── Mark low-confidence entries as "Unspecified human participants"
    ├── Identify Contradictions & Internal Tensions (from top 30 by relevance)
    │   ├── Canonical Paper ID Resolver (DOI → arXiv → PubMed → Semantic Scholar → normalized fallback)
    │   ├── Paper Identity Gate (ensures disagreements are between different papers)
    │   ├── Evidence Spans (sourceText, sectionHint, charStart/charEnd) for quote-grounded detection
    │   ├── Uses full text for evidence extraction (prioritized over abstracts)
    │   ├── Disagreements (between different papers, with evidence)
    │   ├── Internal Tensions (within same paper, with evidence)
    │   └── Stance Classification (epistemic, methodological, conclusion)
    ├── Stay focused on user query (all analysis aligned with query intent)
    └── Generate neutral summary
    ↓
Literature Review Summary Generation
    ├── Uses top 30 papers by relevance (high relevance + recent year prioritized)
    ├── Generate comprehensive summary (focused on user query intent)
    ├── Include gap analysis data
    └── Generate exploratory questions (based on top 30 by relevance)
    ↓
Enhanced Results Display
    ├── Summary (literature review format, focused on user query)
    ├── Papers sorted by relevance (primary) + recent year (secondary) for display
    ├── Quality-ranked Papers (with indicators and confidence labels)
    │   ├── Quality badges: ⭐ ✓ ○ • (labeled as "Quality Signal" - heuristic)
    │   ├── Full-text extraction status (full-text / partial / abstract-only)
    │   └── Confidence labels for low-quality papers (down-ranked, not filtered)
    ├── Research Landscape Analysis (fact-based, from top 30 by relevance)
    │   ├── Explicit Future Research Statements
    │   ├── Comparison Tables
    │   │   ├── Methodologies Used
    │   │   ├── Populations Studied (with qualifier requirements, confidence labels)
    │   │   ├── Key Findings
    │   │   └── Geographic/Context Coverage
    │   ├── Areas of Disagreement (between different papers, with evidence spans)
    │   └── Internal Tension / Conditional Reasoning (within papers, with evidence spans)
    └── Exploratory Questions (based on top 30 by relevance)
```

## Gap Analysis Process - Detailed Breakdown

### Philosophy: Fact-Based, Not Judgment-Based

**Core Principle**: AI extracts and organizes information. Researcher decides what matters.

**What AI Does (Safe):**
- ✅ Extracts explicit statements from papers
- ✅ Organizes information into tables
- ✅ Shows contradictions neutrally
- ✅ Presents data clearly
- ✅ Stays focused on user query intent (uses top 30 papers by relevance)
- ✅ Prioritizes high relevance + recent year papers for analysis

**What AI Does NOT Do (Unsafe):**
- ❌ Rank gaps by importance
- ❌ Recommend which gap to pursue
- ❌ Make feasibility judgments
- ❌ Present "top priority" gaps
- ❌ Deviate into tangential or loosely related areas

---

### Step 1: Extract Explicit Future Research Statements

**Purpose**: Find what authors explicitly say about future research needs.

**Process**:
1. **Select Papers**: Top 30 papers by relevance (already sorted by relevance + recent year)
2. **Filter Papers**: Select papers with full text (>500 chars) or detailed abstracts (>200 chars) from top 30
3. **Extract Content**: Get first 3000 chars of full text or 1000 chars of abstract
4. **AI Extraction**: Use Gemini with low temperature (0.3) to extract ONLY explicit statements
5. **Focus on Query**: Stay focused on user query intent, exclude tangential statements

**What Gets Extracted**:
- "Future research should investigate X"
- "Further studies are needed to..."
- "Additional research is required..."
- "We recommend investigating..."
- "Future work should explore..."
- "Limitations suggest that..."
- "This study did not examine..."

**Output Format**:
```json
[
  {
    "statement": "Future research should investigate the long-term effects...",
    "paperTitle": "Title of Paper",
    "paperYear": 2023,
    "context": "Brief context about what limitation/gap this addresses"
  }
]
```

**Key Rules**:
- Only extract EXPLICIT statements
- Do NOT infer gaps
- Do NOT rank or prioritize
- Present neutrally as facts
- Stay focused on user query (exclude tangential statements)
- Use top 30 papers by relevance (high relevance + recent year)

---

### Step 2: Build Comparison Tables

**Purpose**: Organize what has been studied into structured tables.

**Process**:
1. **Select Papers**: Top 30 papers by relevance (already sorted by relevance + recent year)
2. **Extract Summaries**: Title, year, abstract (first 300 chars)
3. **AI Organization**: Use Gemini (temperature 0.4) to organize facts into tables
4. **Focus on Query**: Only include information directly relevant to the research topic, exclude tangential areas

**Tables Generated**:

#### A. Methodologies Used
**Format**: Method | Papers using it | Brief description

**Example**:
```json
{
  "method": "Randomized Controlled Trial",
  "papers": ["Paper 1", "Paper 2"],
  "description": "Standard RCT methodology with control groups"
}
```

#### B. Demographics/Populations Studied
**Format**: Population | Papers studying it | Sample size

**Example**:
```json
{
  "population": "Adolescents (13-18 years) with diagnosed ADHD in urban schools",
  "papers": ["Full Paper Title 1", "Full Paper Title 2"],
  "sampleSize": "n=150",
  "confidence": "high" // or "low" if <2 qualifiers
}
```

**Critical Constraints:**
- **ONLY includes HUMAN populations, demographic groups, or study participants**
- **EXCLUDES**: Biological samples (cells, tissues, organs), materials (plants, animals as materials), inanimate objects, technical systems
- **REQUIRES at least 2 qualifiers**: age + condition, location + cohort type, age + occupation, condition + setting, etc.
- Entries with <2 qualifiers are marked as "Unspecified human participants" with `confidence: "low"`
- Must include demographic indicators: age ranges, participant types, health status, geographic location, occupation, etc.

**Valid Examples:**
- ✅ "Adolescents (13-18 years) with diagnosed ADHD"
- ✅ "Adults (35-55 years) with Type 2 diabetes in clinical trials"
- ✅ "Healthcare workers in hospital settings"
- ✅ "Students in primary education"

**Invalid Examples (Filtered Out):**
- ❌ "Cancer cells" (biological sample, not a population)
- ❌ "Plant leaves" (material, not a population)
- ❌ "Neural networks" (technical system, not a population)
- ❌ "Mice" (unless specifically about mouse populations as subjects, not materials)

#### C. Key Findings
**Format**: Finding | Papers reporting it | Agreement level

**Example**:
```json
{
  "finding": "Intervention X shows significant improvement",
  "papers": ["Paper 1", "Paper 2"],
  "agreement": "consistent" // or "mixed" or "contradictory"
}
```

#### D. Geographic/Context Coverage
**Format**: Context | Papers | Notes

**Example**:
```json
{
  "context": "Urban settings in North America",
  "papers": ["Paper 1"],
  "notes": "Limited to English-speaking populations"
}
```

**Key Rules**:
- Only include information EXPLICITLY stated in papers
- Do NOT infer or assume
- Do NOT rank or prioritize
- Present contradictions neutrally
- Stay focused on user query (only include directly relevant information)
- Use top 30 papers by relevance (high relevance + recent year)

---

### Step 3: Identify Contradictions and Internal Tensions

**Purpose**: Find where papers explicitly disagree AND identify conditional reasoning within papers.

**Process**:
1. **Select Papers**: Top 30 papers by relevance (already sorted by relevance + recent year)
2. **Extract Summaries**: Title, year, full text (up to 5000 chars) or partial full text (3000 chars) or excerpt (1000 chars) or abstract (400 chars), paper identifier
3. **AI Identification**: Use Gemini (temperature 0.4) to find explicit disagreements and internal tensions
4. **Paper Identity Gate**: Validate that disagreements require different paper IDs
5. **Focus on Query**: Only identify disagreements and tensions directly relevant to the research topic
6. **Evidence Extraction**: Prioritize full text for evidence extraction (more accurate than abstracts)

**What Gets Identified**:

#### A. Disagreements Between Different Papers
- Different findings on the same topic from **DIFFERENT papers**
- Conflicting methodologies or approaches from **DIFFERENT papers**
- Disagreement on mechanisms or explanations from **DIFFERENT papers**
- Contradictory conclusions from **DIFFERENT papers**
- Different interpretations of the same data from **DIFFERENT papers**
- Opposing views on the same research question from **DIFFERENT papers**

#### B. Internal Tension / Conditional Reasoning (within the same paper)
- A paper acknowledging uncertainty/limitations while still making claims
- Conditional reasoning where authors use assumptions despite acknowledging gaps
- Tension between what is known vs. what is assumed
- Methodological assumptions made despite acknowledged limitations
- Example: "The authors acknowledge uncertainty in X while still constructing models using Y"

**Paper Identity Gate**:
- **CRITICAL**: Uses canonical paper ID resolver (DOI → arXiv → PubMed → Semantic Scholar → normalized fallback)
- **CRITICAL**: Before labeling something as disagreement, ensure the compared claims come from **different paper IDs**
- If same paper → automatically classified as "Internal Tension"
- **Rule**: Disagreement requires ≥2 distinct sources (different paper identifiers)
- Deterministic resolver prevents false disagreements from duplicate paper entries

**Stance Classification**:
Each disagreement/tension is classified by stance type:
- **Epistemic Stance**: What is known/unknown (knowledge claims)
- **Methodological Stance**: What assumptions are acceptable (method choices)
- **Conclusion Stance**: What is claimed (final conclusions)

**Output Format**:
```json
[
  {
    "type": "disagreement" | "internalTension",
    "topic": "What they disagree about or what tension exists",
    "paperA": {
      "title": "Exact Full Paper Title",
      "paperId": "Canonical identifier (DOI → arXiv → PubMed → Semantic Scholar → normalized fallback)",
      "position": "Paper A's finding/position",
      "stanceType": "epistemic" | "methodological" | "conclusion",
      "evidence": {
        "sourceText": "Exact quote from the paper supporting this position",
        "sectionHint": "Section where this appears (e.g., 'Introduction', 'Results', 'Discussion') or 'unknown'",
        "charStart": 0, // Approximate character position (0 if not available)
        "charEnd": 0 // Approximate end position (0 if not available)
      }
    },
    "paperB": {
      "title": "Exact Full Paper Title (only for disagreements)",
      "paperId": "Canonical identifier",
      "position": "Paper B's finding/position",
      "stanceType": "epistemic" | "methodological" | "conclusion",
      "evidence": {
        "sourceText": "Exact quote from the paper supporting this position",
        "sectionHint": "Section where this appears or 'unknown'",
        "charStart": 0,
        "charEnd": 0
      }
    }, // Only for disagreements
    "context": "Brief context about what they were studying",
    "disagreementReason": "Detailed explanation (2-4 sentences) of why these positions are contradictory or represent a disagreement/tension. For disagreements: explain what makes Paper A's position different from Paper B's. For internal tensions: explain the conditional reasoning or assumption vs limitation dynamic.",
    "stanceType": "epistemic" | "methodological" | "conclusion" // Overall stance type
  }
]
```

**Evidence Requirements**:
- **Quote-grounded**: Evidence MUST include exact quotes (sourceText) from paper content
- If no explicit quote found, sourceText is empty string and noted in position description
- sectionHint indicates where in paper (Introduction, Methods, Results, Discussion, etc.)
- charStart/charEnd are approximate positions (0 if not calculable)
- Evidence extraction prevents hallucination by requiring explicit text

**Key Rules**:
- Only identify EXPLICIT contradictions/tensions
- Present both sides neutrally
- Do NOT judge which paper is "right"
- Do NOT rank contradictions by importance
- **Paper Identity Gate**: Disagreements MUST have different paper IDs
- If same paper ID → classify as "Internal Tension"
- Stay focused on user query (only identify directly relevant disagreements/tensions)
- Use top 30 papers by relevance (high relevance + recent year)
- Prioritize full text for evidence extraction (more accurate than abstracts)

---

### Step 4: Generate Neutral Summary

**Purpose**: Provide a factual summary of what was extracted.

**Process**:
- Count extracted items
- Generate neutral description
- No judgments or recommendations

**Example Output**:
```
"Analysis of 45 papers extracted 12 explicit future research statements, 
organized 8 methodologies, 5 population categories, 15 key findings, 
and identified 3 areas of disagreement between papers."
```

---

### Step 5: Generate Exploratory Questions

**Purpose**: Help researchers think about the research landscape.

**Process**:
1. Use extracted facts (statements, tables, contradictions)
2. Generate NEUTRAL questions (not recommendations)
3. Encourage exploration, not direction

**Good Questions (Exploratory)**:
- "What might explain the contradiction between X and Y?"
- "How might different methodologies affect findings?"
- "What populations or contexts remain unexplored?"

**Bad Questions (Recommendations)**:
- ❌ "You should investigate X"
- ❌ "The most important gap is Y"
- ❌ "We recommend focusing on Z"

**Output Format**:
```json
[
  "What patterns emerge from the 12 future research statements?",
  "How do the identified contradictions inform your research direction?",
  "What methodologies or populations haven't been explored yet?"
]
```

---

## Integration Points

### 1. In Research Processing (`app/api/citation-jobs/process/route.js`)

```javascript
// After quality filtering and PDF extraction
const gapAnalysis = await analyzeResearchGaps(allPapersWithExcerpts, title);

// Gap analysis runs in parallel with summary generation
const [enhancedSummary, followUpQuestions] = await Promise.all([
  generateEnhancedSummaryWithGaps(title, allPapersWithExcerpts, searchMetadata),
  generateFollowUpQuestions(title, allPapersWithExcerpts, gapAnalysis, enhancedSummary)
]);

// Include in final result
const finalResult = {
  enhancedSummary: {
    ...enhancedSummary,
    gapAnalysis: gapAnalysis, // Full fact-based analysis
    gapAnalysisSummary: gapAnalysis.summary,
    followUpQuestions: followUpQuestions
  }
};
```

### 2. In UI Display (`components/MessageItem.jsx`)

**Display Order**:
1. **Title** (descriptive title summarizing the research topic)
2. **Prelude** (introductory paragraph setting context)
3. **Summary Sections**:
   - What We Found (key findings)
   - Challenges & Limitations
   - Future Directions
   - Why This Matters
4. **Research Landscape Analysis** (Gap Analysis):
   - Future Research Statements from Papers (with full citations)
   - What Has Been Studied:
     - Methodologies Used (table)
     - Populations Studied (table - HUMAN populations only)
     - Key Findings (table)
     - Geographic/Context Coverage (table)
   - Areas of Disagreement (with full paper titles, stance badges, and detailed explanations)
   - Internal Tension / Conditional Reasoning (within-paper conditional reasoning)
   - Analysis Summary (neutral count statement)
5. **Exploratory Questions** (labeled as exploratory, not recommendations)
6. **Export Options** (Zotero RIS, CSV, Excel, DOCX)
7. **Papers List** (with quality indicators: ⭐ ✓ ○ •)

**UI Principles**:
- Clear labeling: "You decide what matters"
- Tables for organized data
- Neutral presentation (no ranking)
- Questions labeled as "Exploratory"

---

## Performance Characteristics

### Timing
- **Gap Analysis**: ~5-10 seconds (runs in parallel with summary)
- **Explicit Statements Extraction**: ~3-5 seconds
- **Comparison Tables**: ~2-4 seconds
- **Contradictions & Internal Tensions**: ~3-5 seconds (includes validation)

### Paper Limits & Sorting
- **Sorting Criteria**: 
  - Primary: Relevance score (highest first)
  - Secondary: Publication year (most recent first)
  - Tertiary: Quality score (if relevance and year are similar)
- **Top 30 Papers by Relevance**: Used for all gap analysis and literature review
  - **Explicit Statements**: Top 30 papers with content (full text or detailed abstracts)
  - **Comparison Tables**: Top 30 papers by relevance
  - **Contradictions & Internal Tensions**: Top 30 papers by relevance (with full text for evidence extraction)
  - **Literature Review Summary**: Top 30 papers by relevance
- **Paper Identity Validation**: Canonical resolver ensures deterministic paper IDs, automatic post-processing validates disagreements are between different papers
- **Full Text Extraction**: Top 15 papers (increased from 8 for better gap analysis)
- **Extraction Status Tracking**: All papers marked as 'full-text', 'partial', or 'abstract-only'
- **Display Order**: Papers in UI (PaperAccordion) sorted by relevance (primary) + recent year (secondary)

### Data Quality Constraints
- **Populations Table**: 
  - Post-processing filter removes invalid entries (biological samples, materials, technical systems)
  - Requires at least 2 qualifiers (age + condition, location + cohort type, etc.)
  - Entries with <2 qualifiers marked as "Unspecified human participants" with low confidence
- **Paper Titles**: Uses EXACT FULL TITLES from papers, never generic references like "Paper 1" or "Paper A"
- **Paper IDs**: Canonical resolver (DOI → arXiv → PubMed → Semantic Scholar → normalized fallback) ensures deterministic identification
- **Descriptions**: Must be precise and specific, referencing actual research focus and techniques
- **Evidence**: Quote-grounded detection requires explicit sourceText quotes to prevent hallucination
- **Quality Scores**: Labeled as "heuristic" (not absolute truth), log-scaled citations, non-linear recency curve

### Error Handling
- Falls back to empty arrays if extraction fails
- Continues processing even if one component fails
- Provides neutral fallback summaries

---

## Complete Output Structure

The research output is structured as a comprehensive literature review with the following sections:

### 1. Title
A descriptive title summarizing the research topic, generated from the user query.

**Example:**
```
Vision Transformers vs. CNNs for Medical Image Analysis: A Review of Trade-offs and Hybrid Approaches
```

### 2. Prelude
An introductory paragraph that sets the context for the literature review, explaining the importance of the topic and the scope of the review.

**Example:**
```
Medical image analysis is crucial for accurate diagnosis and treatment planning, 
driving the exploration of advanced deep learning techniques. While convolutional 
neural networks (CNNs) have been the mainstay, vision transformers (ViTs) are 
emerging as a potential alternative. This review summarizes the current state of 
research comparing ViTs and CNNs in this domain, highlighting their trade-offs 
and the potential of hybrid architectures.
```

### 3. What We Found
A comprehensive summary of key findings from the research papers, organized thematically.

**Example:**
```
The field has extensively explored both CNNs and ViTs for medical image analysis, 
with research focusing on their performance in classification, segmentation, and 
detection tasks. Studies suggest that ViTs can achieve comparable or even superior 
accuracy to CNNs, particularly on large datasets, owing to their ability to capture 
long-range dependencies. However, CNNs often exhibit better computational efficiency 
and require less training data. Hybrid approaches, combining convolutional layers 
with transformer blocks, are gaining traction as they aim to leverage the strengths 
of both architectures, enhancing performance and efficiency.
```

### 4. Challenges & Limitations
A section detailing the current challenges, limitations, and methodological constraints identified in the research.

**Example:**
```
Current research struggles with the high computational cost and data requirements 
of ViTs, particularly in medical imaging where datasets can be limited. 
Interpretability remains a significant challenge for both CNNs and ViTs, hindering 
clinical adoption. Methodological limitations include a lack of standardized 
evaluation metrics and benchmark datasets, making it difficult to compare different 
approaches fairly.
```

### 5. Future Directions
A section outlining potential future research directions based on the current state of the field.

**Example:**
```
Future research should focus on developing more efficient ViT architectures and 
training strategies to reduce computational demands and data requirements. 
Exploring novel hybrid approaches that effectively integrate the strengths of CNNs 
and ViTs is also promising. Enhancing the interpretability of these models through 
explainable AI techniques is crucial for building trust and facilitating clinical 
translation.
```

### 6. Why This Matters
A section explaining the significance and implications of the research findings.

### 7. Research Landscape Analysis
A fact-based analysis section with the following subsections:

#### 7.1 Future Research Statements from Papers
Displays explicit statements from authors about future research needs, with full paper citations.

**Format:**
```
"Future work should explore the use of transfer learning or domain adaptation 
techniques to improve the performance of ViTs on plant disease detection tasks, 
especially when dealing with limited data or variations in environmental conditions."

— Multispectral Plant Disease Detection with Vision Transformer–Convolutional 
Neural Network Hybrid Approaches (2023) • The study highlights the potential of 
ViTs for plant disease detection but acknowledges the need for further research 
to address limitations related to data scarcity and environmental variability.
```

**Data Structure:**
```json
{
  "statement": "Future work should explore...",
  "paperTitle": "Full Paper Title",
  "paperYear": 2023,
  "context": "Brief context about what limitation/gap this addresses"
}
```

#### 7.2 What Has Been Studied
Organized comparison tables showing what has been studied across papers.

##### A. Methodologies Used
**Table Format:**
| Method | Papers | Description |
|--------|--------|-------------|
| Literature Review | [List of full paper titles] | Synthesizes and summarizes existing research... |
| Evaluation of Language Model Capabilities | [Paper titles] | Evaluates ChatGPT's performance across... |
| Deep Learning Algorithm Development | [Paper titles] | Develops and applies deep learning algorithms... |

**Data Structure:**
```json
{
  "method": "Literature Review",
  "papers": [
    "The Role of AI in Hospitals and Clinics: Transforming Healthcare in the 21st Century",
    "A Review on Large Language Models: Architectures, Applications, Taxonomies...",
    "Comparing Vision Transformers and Convolutional Neural Networks for Image Classification: A Literature Review"
  ],
  "description": "Synthesizes and summarizes existing research on the specified topic. The reviews cover a broad range of topics, including AI in healthcare, large language models, graph neural networks, vision transformers..."
}
```

**Key Features:**
- Uses **EXACT FULL PAPER TITLES** (not "Paper 1", "Paper 2")
- Descriptions are **precise and specific**, referencing actual research focus and techniques
- Multiple papers can be grouped under the same methodology

##### B. Populations Studied
**Table Format:**
| Population | Papers | Sample Size |
|------------|--------|-------------|
| Adolescents (13-18 years) with ADHD | [Full paper titles] | n=150 |
| Adults (35-55 years) with Type 2 diabetes | [Full paper titles] | n=200 |
| Unspecified human participants (low confidence) | [Full paper titles] | — |

**Important Constraints:**
- **ONLY includes HUMAN populations, demographic groups, or study participants**
- **EXCLUDES**: Biological samples (cells, tissues), materials (plants, animals as materials), inanimate objects, technical systems
- **REQUIRES at least 2 qualifiers**: age + condition, location + cohort type, age + occupation, condition + setting, etc.
- Entries with <2 qualifiers are marked as "Unspecified human participants" with low confidence
- Must include demographic indicators: age ranges, participant types, health status, etc.

**Data Structure:**
```json
{
  "population": "Adolescents (13-18 years) with diagnosed ADHD in urban schools",
  "papers": ["Full Paper Title 1", "Full Paper Title 2"],
  "sampleSize": "n=150" // or "—" if not mentioned
}
```

**Invalid Examples (Filtered Out):**
- ❌ "Cancer cells" (biological sample)
- ❌ "Plant leaves" (material)
- ❌ "Neural networks" (technical system)

##### C. Key Findings
**Table Format:**
| Finding | Papers | Agreement |
|---------|--------|-----------|
| AI has the potential to transform healthcare... | [Full paper titles] | consistent |
| Large Language Models demonstrate extraordinary capability... | [Full paper titles] | consistent |

**Data Structure:**
```json
{
  "finding": "AI has the potential to transform healthcare by mitigating escalating costs, limited access, and growing demand for personalized care.",
  "papers": [
    "The Role of AI in Hospitals and Clinics: Transforming Healthcare in the 21st Century"
  ],
  "agreement": "consistent" // or "mixed" or "contradictory"
}
```

**Key Features:**
- States the **exact finding**, not a category
- Includes specific metrics, results, or conclusions when mentioned
- Shows agreement level when multiple papers report the same finding

##### D. Geographic/Context Coverage
**Table Format:**
| Context | Papers | Notes |
|---------|--------|-------|
| Hospitals and clinics | [Full paper titles] | Focuses on the application of AI in improving healthcare systems. |
| Smart City | [Full paper titles] | Focuses on the integration of IoT and AI to create convenient, secure, and sustainable urban lifestyles. |

**Data Structure:**
```json
{
  "context": "Urban settings in North America",
  "papers": ["Full Paper Title"],
  "notes": "Limited to English-speaking populations"
}
```

#### 7.3 Areas of Disagreement
Displays contradictions between **different papers**, showing both sides neutrally.

**Format:**
```
Suitability of Transformers vs. CNNs for image classification
[Epistemic Stance]

Comparing Vision Transformers and Convolutional Neural Networks for Image Classification: A Literature Review:
Transformers are still somewhat limited in image classification tasks since 
researchers have so far chosen Convolutional Neural Networks for image classification 
and transformers were more targeted to Natural Language Processing (NLP) tasks.

Multispectral Plant Disease Detection with Vision Transformer–Convolutional Neural Network Hybrid Approaches:
Leveraging cutting-edge deep learning algorithms, this study explores innovative 
approaches to plant disease identification, combining Convolutional Neural Networks...

Why this is a disagreement:
Both papers address image classification, but one suggests CNNs are preferred 
while the other uses transformers for plant disease identification. The first paper 
emphasizes limitations of transformers, while the second demonstrates their 
effectiveness, creating a methodological disagreement about transformer applicability.
```

**Data Structure:**
```json
{
  "type": "disagreement",
  "topic": "Suitability of Transformers vs. CNNs for image classification",
  "paperA": {
    "title": "Comparing Vision Transformers and Convolutional Neural Networks for Image Classification: A Literature Review",
    "paperId": "doi:10.1234/example",
    "position": "Transformers are still somewhat limited in image classification tasks...",
    "stanceType": "epistemic"
  },
  "paperB": {
    "title": "Multispectral Plant Disease Detection with Vision Transformer–Convolutional Neural Network Hybrid Approaches",
    "paperId": "doi:10.5678/example",
    "position": "Leveraging cutting-edge deep learning algorithms...",
    "stanceType": "methodological"
  },
  "context": "Both papers address image classification",
  "disagreementReason": "Both papers address image classification, but one suggests CNNs are preferred while the other uses transformers...",
  "stanceType": "epistemic"
}
```

**Key Features:**
- Uses **EXACT FULL PAPER TITLES** (not "Paper A", "Paper B")
- **Paper Identity Gate**: Only shows disagreements between different papers (validated by paper IDs)
- Presents both sides neutrally
- Includes detailed explanation of why it's a disagreement
- Shows stance type badge (Epistemic, Methodological, or Conclusion Stance)

#### 7.4 Internal Tension / Conditional Reasoning
Displays conditional reasoning or acknowledged limitations within the **same paper**. Shows BOTH the claim and the acknowledged limitation.

**Format:**
```
The role of immune protection in SARS-CoV-2 transmission dynamics
[Methodological Stance]

Projecting the transmission dynamics of SARS-CoV-2 through the postpandemic period:

Claim:
The authors acknowledge uncertainty in postrecovery immune protection while still 
constructing conditional models using proxy data from other coronaviruses.

Acknowledged Limitation:
We do not know enough about postrecovery immune protection to accurately predict 
transmission dynamics, yet we proceed to construct models using assumptions based 
on other coronaviruses.

Why this represents internal tension:
The authors explicitly state that we do not know enough about postrecovery immune 
protection to accurately predict transmission dynamics, yet they proceed to construct 
models using assumptions based on other coronaviruses. This represents a tension 
between acknowledged uncertainty and methodological necessity.
```

**Data Structure:**
```json
{
  "type": "internalTension",
  "topic": "The role of immune protection in SARS-CoV-2 transmission dynamics",
  "paperA": {
    "title": "Projecting the transmission dynamics of SARS-CoV-2 through the postpandemic period",
    "paperId": "doi:10.1234/example",
    "position": "The authors acknowledge uncertainty in postrecovery immune protection while still constructing conditional models...",
    "stanceType": "methodological"
  },
  "paperB": {
    "title": "Projecting the transmission dynamics of SARS-CoV-2 through the postpandemic period",
    "paperId": "doi:10.1234/example",
    "position": "We do not know enough about postrecovery immune protection to accurately predict transmission dynamics...",
    "stanceType": "methodological"
  },
  "context": "Predicting future transmission dynamics",
  "disagreementReason": "The authors explicitly state that we do not know enough... yet they proceed to construct models...",
  "stanceType": "methodological"
}
```

**Key Features:**
- Shows BOTH statements: the claim (paperA.position) and the acknowledged limitation (paperB.position)
- Both statements come from the SAME paper (same canonical paperId and title)
- **Evidence Spans**: "View evidence" toggle shows exact quotes for both claim and limitation
- Highlights when papers acknowledge limitations while making claims
- Uses gold/yellow styling to distinguish from disagreements
- Shows stance type badge
- Provides detailed explanation of the internal tension
- Displays multiple papers when available (not just one)
- Quote-grounded detection ensures both statements are explicitly stated in the paper

#### 7.5 Analysis Summary
A neutral summary statement counting what was extracted.

**Example:**
```
Analysis of 89 papers extracted 1 explicit future research statements, organized 
20 comparison categories, and identified 2 areas of disagreement between papers.
```

### 8. Exploratory Questions
Questions to help researchers explore the research landscape (not recommendations).

**Format:**
```
Questions to help you explore the research landscape. You decide which directions matter.

• Given the trade-offs between ViTs and CNNs, what specific medical imaging tasks 
  are best suited for each architecture?
• How do different pre-training strategies impact the performance of ViTs on medical 
  image analysis tasks, particularly when dealing with limited data?
• What are the primary challenges in developing and validating hybrid ViT-CNN 
  architectures for medical image analysis?
```

**Data Structure:**
```json
[
  "Given the trade-offs between ViTs and CNNs, what specific medical imaging tasks are best suited for each architecture?",
  "How do different pre-training strategies impact the performance of ViTs on medical image analysis tasks, particularly when dealing with limited data?",
  "What are the primary challenges in developing and validating hybrid ViT-CNN architectures for medical image analysis?"
]
```

### 9. Export Options
Four export buttons available after the exploratory questions:
- **Export to Zotero (RIS)**: All papers with metadata (title, authors, year, DOI, abstract, PDF URL, quality score)
- **Export Papers (CSV)**: Papers list with quality scores (Title, Authors, Year, Venue, Citations, Quality Score, Relevance, DOI, PDF URL)
- **Export Analysis (Excel)**: Multi-sheet workbook with gap analysis tables (Future Research Statements, Methodologies, Populations, Findings, Contradictions, Internal Tensions)
- **Export Report (DOCX)**: Comprehensive DOCX report (Summary, Research Landscape, Tables, Papers list with titles only)

### 10. Papers List
Quality-ranked list of papers with indicators:
- ⭐ High Quality (score ≥ 0.7)
- ✓ Good Quality (score ≥ 0.5)
- ○ Moderate Quality (score ≥ 0.35)
- • Lower Quality (score < 0.35)

**Quality Score Features:**
- Labeled as "Quality Signal" (heuristic, not absolute truth)
- Log-scaled citations for better field normalization
- Non-linear recency curve (exponential decay for older papers)
- Confidence labels for low-quality papers: "Low signal", "Moderate signal", or high confidence
- Low-quality papers are down-ranked (not filtered out)
- Full-text extraction status displayed: "Full text", "Partial", or "Abstract-only"

---

## Complete JSON Structure

```json
{
  "enhancedSummary": {
    "title": "Vision Transformers vs. CNNs for Medical Image Analysis: A Review of Trade-offs and Hybrid Approaches",
    "prelude": "Medical image analysis is crucial for accurate diagnosis...",
    "keyFindings": "The field has extensively explored both CNNs and ViTs...",
    "challengesAndLimitations": "Current research struggles with the high computational cost...",
    "futureDirections": "Future research should focus on developing more efficient ViT architectures...",
    "whyThisMatters": "...",
    "gapAnalysis": {
      "explicitFutureResearch": [
        {
          "statement": "Future work should explore...",
          "paperTitle": "Full Paper Title",
          "paperYear": 2023,
          "context": "Brief context"
        }
      ],
      "comparisonTables": {
        "methodologies": [
          {
            "method": "Literature Review",
            "papers": ["Full Paper Title 1", "Full Paper Title 2"],
            "description": "Synthesizes and summarizes existing research..."
          }
        ],
        "demographics": [
          {
            "population": "Adolescents (13-18 years) with ADHD",
            "papers": ["Full Paper Title"],
            "sampleSize": "n=150",
            "confidence": "high"
          }
        ],
        "findings": [
          {
            "finding": "AI has the potential to transform healthcare...",
            "papers": ["Full Paper Title"],
            "agreement": "consistent"
          }
        ],
        "contexts": [
          {
            "context": "Hospitals and clinics",
            "papers": ["Full Paper Title"],
            "notes": "Focuses on the application of AI..."
          }
        ]
      },
      "contradictions": [
        {
          "type": "disagreement",
          "topic": "Suitability of Transformers vs. CNNs",
          "paperA": {
            "title": "Full Paper Title A",
            "paperId": "doi:10.1234/example",
            "position": "Paper A's position...",
            "stanceType": "epistemic",
            "evidence": {
              "sourceText": "Exact quote from paper supporting this position",
              "sectionHint": "Results",
              "charStart": 0,
              "charEnd": 0
            }
          },
          "paperB": {
            "title": "Full Paper Title B",
            "paperId": "doi:10.5678/example",
            "position": "Paper B's position...",
            "stanceType": "methodological",
            "evidence": {
              "sourceText": "Exact quote from paper supporting this position",
              "sectionHint": "Discussion",
              "charStart": 0,
              "charEnd": 0
            }
          },
          "context": "Both papers address...",
          "disagreementReason": "Detailed explanation of why these positions are contradictory...",
          "stanceType": "epistemic"
        }
      ],
      "internalTensions": [
        {
          "type": "internalTension",
          "topic": "The role of immune protection in transmission dynamics",
          "paperA": {
            "title": "Full Paper Title",
            "paperId": "doi:10.1234/example",
            "position": "Authors acknowledge uncertainty while constructing models...",
            "stanceType": "methodological",
            "evidence": {
              "sourceText": "Exact quote showing the claim",
              "sectionHint": "Methods",
              "charStart": 0,
              "charEnd": 0
            }
          },
          "paperB": {
            "title": "Full Paper Title",
            "paperId": "doi:10.1234/example",
            "position": "We do not know enough about postrecovery immune protection...",
            "stanceType": "methodological",
            "evidence": {
              "sourceText": "Exact quote showing the acknowledged limitation",
              "sectionHint": "Limitations",
              "charStart": 0,
              "charEnd": 0
            }
          },
          "context": "Predicting transmission dynamics",
          "disagreementReason": "Authors explicitly state uncertainty yet proceed with assumptions...",
          "stanceType": "methodological"
        }
      ],
      "summary": "Analysis of 89 papers extracted 1 explicit future research statements, organized 20 comparison categories, identified 2 areas of disagreement between papers, and 1 instances of internal tension or conditional reasoning within papers."
    },
    "gapAnalysisSummary": "Analysis of 89 papers extracted 1 explicit future research statements...",
    "followUpQuestions": [
      "Given the trade-offs between ViTs and CNNs, what specific medical imaging tasks are best suited for each architecture?",
      "How do different pre-training strategies impact the performance of ViTs..."
    ]
  },
  "papers": [...],
  "searchMetadata": {...}
}
```

---

## Key Differences from Previous Approach

| Aspect | Old (Judgment-Based) | New (Fact-Based) |
|--------|---------------------|------------------|
| **Gap Identification** | AI identifies and ranks gaps | Extracts explicit statements only |
| **Recommendations** | AI recommends which gaps to pursue | No recommendations, just facts |
| **Prioritization** | AI ranks by importance | No ranking, researcher decides |
| **Contradictions** | AI judges which is "right" | Presents both sides neutrally |
| **Questions** | "You should investigate X" | "What might explain X?" |
| **Researcher Role** | Follows AI recommendations | Makes own decisions |

---

## Benefits

1. **Respects Researcher Autonomy**: AI organizes, researcher decides
2. **Transparent**: Shows sources and context for all information
3. **No Hidden Judgments**: Facts only, no ranking or prioritization
4. **Actionable**: Organized data helps researcher make informed decisions
5. **Trustworthy**: Researchers can verify all claims by checking sources

---

## Launch Blocker Fixes (Implemented)

### 1. Canonical Paper ID Resolver
- **Problem**: Paper identity was fragile, leading to false disagreements and duplicate rows
- **Solution**: Deterministic resolver with priority: DOI → arXiv ID → PubMed ID → Semantic Scholar Corpus ID → normalized fallback (title + first_author_lastname + year + venue)
- **Impact**: Prevents false disagreements and ensures accurate paper identification across all systems

### 2. Evidence Spans for Disagreements
- **Problem**: Disagreement detection could hallucinate without quote-grounded evidence
- **Solution**: Require evidence spans (sourceText, sectionHint, charStart/charEnd) for all disagreements and internal tensions
- **UI**: "View evidence" toggle shows exact quotes and section hints
- **Impact**: Users can verify all claims, builds trust after first mistake

### 3. Populations Filter with Qualifier Requirements
- **Problem**: Filter would break across domains, producing vague entries like "patients", "participants"
- **Solution**: Require at least 2 qualifiers (age + condition, location + cohort type, etc.)
- **Post-processing**: Entries with <2 qualifiers marked as "Unspecified human participants" with low confidence
- **Impact**: More precise population descriptions, better filtering across research domains

### 4. Quality Score Calibration
- **Problem**: Quality weights felt arbitrary, citation counts vary wildly by field and age
- **Solution**: 
  - Log-scaled citations: `log10(citations + 1) * 10` for field normalization
  - Non-linear recency curve with exponential decay for older papers
  - Labeled as "Quality Signal" (heuristic, not absolute truth) with tooltip explanation
- **Impact**: More fair scoring across fields, transparent about being a heuristic

### 5. Full-Text Extraction Status
- **Problem**: PDF extraction reliability is a bottleneck, users need visibility
- **Solution**: Track and display extraction status: "Full text", "Partial", or "Abstract-only"
- **UI**: Color-coded status indicators in paper accordion
- **Impact**: Users know what evidence is available, can make informed decisions about gap analysis reliability

### 6. Removed Hard Quality Filter
- **Problem**: Min score 0.25 filter could accidentally remove niche but crucial papers
- **Solution**: Down-rank low-quality papers instead of filtering, mark with confidence labels ("Low signal", "Moderate signal")
- **Impact**: All papers available, but low-quality clearly marked and positioned at bottom of rankings

## Future Enhancements

1. **Visual Gap Visualization**: Charts showing coverage gaps (e.g., "Adolescents underrepresented vs adults")
2. **Interactive Filtering**: Let researchers filter comparison tables
3. **Export Options**: Export gap analysis as structured data (already implemented: RIS, CSV, Excel, DOCX)
4. **Citation Links**: Direct links from statements to source papers
5. **Custom Categories**: Let researchers define their own comparison categories

