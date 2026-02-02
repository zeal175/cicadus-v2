# Cicadus System Thinking Process Visualization

This diagram shows how Cicadus processes a research query and makes decisive curation decisions.

## Example Query: "CRISPR off-target effects in neuronal cells"

```mermaid
flowchart TD
    Start([User Query:<br/>"CRISPR off-target effects<br/>in neuronal cells"]) --> Intent[Intent Analysis]
    
    Intent --> ExtractKeyTerms["Extract Key Terms:<br/>• CRISPR<br/>• off-target effects<br/>• neuronal cells<br/>Intent Type: specific_topic"]
    
    ExtractKeyTerms --> SuccessiveSearch[Successive Search Strategy<br/>4 Iterations]
    
    SuccessiveSearch --> Iter1["Iteration 1:<br/>Search: 'CRISPR off-target effects'<br/>Found: 15 papers"]
    Iter1 --> Iter2["Iteration 2:<br/>Refine: 'CRISPR specificity neuronal'<br/>Found: 12 more papers"]
    Iter2 --> Iter3["Iteration 3:<br/>Expand: 'gene editing safety neurons'<br/>Found: 18 more papers"]
    Iter3 --> Iter4["Iteration 4:<br/>Final: 'Cas9 off-target prediction'<br/>Found: 13 more papers"]
    
    Iter4 --> TotalPapers["Total Papers Collected:<br/>58 papers from multiple sources<br/>• Semantic Scholar<br/>• ArXiv<br/>• PubMed<br/>• CrossRef"]
    
    TotalPapers --> FilterAccess["Filter for Accessibility:<br/>• Full text available<br/>• PDF links<br/>• ArXiv papers<br/>Result: 45 accessible papers"]
    
    FilterAccess --> NetworkScoring[Network-Based Relevance Scoring<br/>For each paper:]
    
    NetworkScoring --> SemanticAnalysis["Semantic Analysis:<br/>Compare abstract with query<br/>using gemini-2.5-flash<br/>Score: 0-100 similarity"]
    
    SemanticAnalysis --> ConnectionType{Connection Type?}
    
    ConnectionType -->|Direct Match| Direct["Direct Connection<br/>• Abstract mentions 'CRISPR'<br/>AND 'off-target'<br/>AND 'neuronal'<br/>Score: 85-100"]
    
    ConnectionType -->|Indirect Match| Indirect["Indirect Connection<br/>• Foundational paper<br/>• Provides core concepts<br/>Score: 60-84"]
    
    ConnectionType -->|Distant| Distant["Distant Connection<br/>• Related but not specific<br/>Score: 40-59"]
    
    Direct --> CitationNet["Citation Network Analysis<br/>For top 10 papers:<br/>• Fetch backward citations<br/>• Fetch forward citations<br/>• Discover new relevant papers<br/>Found: 8 additional papers"]
    
    Indirect --> CitationNet
    Distant --> CitationNet
    
    CitationNet --> ScoreAll["Score All Papers:<br/>• Network relevance<br/>• Semantic similarity<br/>• Citation boost<br/>• Accessibility bonus"]
    
    ScoreAll --> SortPapers["Sort by:<br/>1. Connection distance<br/>2. Value score<br/>Result: Ranked list"]
    
    SortPapers --> SelectEssential["Select Essential Papers<br/>Target: 5-6 papers<br/>Criteria:<br/>• Direct connections first<br/>• High semantic similarity<br/>• Full text available<br/>• Foundational papers prioritized"]
    
    SelectEssential --> EssentialList["Essential Papers Selected:<br/>1. 'Off-target effects in CRISPR/Cas9<br/>   gene editing' 2023 - Score: 95<br/>2. 'CRISPR specificity in neuronal<br/>   applications' 2023 - Score: 92<br/>3. 'Minimizing off-targets in<br/>   CRISPR-Cas editing' 2020 - Score: 88<br/>4. 'Machine learning for off-target<br/>   prediction' 2023 - Score: 85<br/>5. 'Parkinson's and CRISPR editing'<br/>   2023 - Score: 82<br/>6. 'Neuronal gene editing safety'<br/>   2022 - Score: 80"]
    
    EssentialList --> GenerateContent[Generate Content for Essential Papers]
    
    GenerateContent --> ReadingReasons["Reading Reasons<br/>gemini-2.5-pro<br/>For each paper:<br/>'Selected because...'<br/>2-3 sentences<br/>Content-based justification"]
    
    ReadingReasons --> ActionItems["Action Items<br/>gemini-2.5-pro<br/>For each paper:<br/>'What to do:'<br/>1-2 sentences<br/>Specific instructions"]
    
    ActionItems --> FilterAdditional["Filter Additional Papers<br/>Criteria:<br/>• Relevance > 50%<br/>• Not in essential list<br/>Result: 12 additional papers"]
    
    FilterAdditional --> GenerateExclusion["Generate Exclusion Reasons<br/>gemini-2.5-flash<br/>For each additional paper:<br/>'What worked: ...<br/>Why not chosen: ...'"]
    
    GenerateExclusion --> GenerateSummary[Generate Summary Content]
    
    GenerateSummary --> Title["Concise Title<br/>gemini-2.5-flash<br/>'Your 6 Essential Papers for<br/>CRISPR Off-Target Effects'"]
    
    Title --> Declaration["Declaration<br/>'I've analyzed 58 papers and<br/>selected these 6 as your<br/>starting point...'"]
    
    Declaration --> SelectionCriteria["Selection Criteria<br/>gemini-2.5-flash<br/>'What didn't make the cut<br/>and why these beat others'"]
    
    SelectionCriteria --> HowToProceed["How to Proceed<br/>gemini-2.5-flash<br/>4-6 bullet points:<br/>• Reading order<br/>• Key content to look for<br/>• How papers connect"]
    
    HowToProceed --> ExclusionNote["Exclusion Note<br/>gemini-2.5-flash<br/>'Not Included: ...'<br/>Single sentence"]
    
    ExclusionNote --> FinalOutput["Final Output Structure:<br/><br/>📋 Summary Section:<br/>  • Title<br/>  • Declaration<br/>  • Selection Criteria<br/>  • Essential Papers (6)<br/>    - Reading Reasons<br/>    - Action Items<br/>  • How to Proceed<br/>  • Authority Statement<br/>  • Exclusion Note<br/>  • Export Buttons<br/><br/>📚 Additional Papers Accordion:<br/>  • 12 papers (>50% relevance)<br/>  • Exclusion reasons<br/>  • Expandable UI"]
    
    FinalOutput --> End([Research Complete<br/>User sees decisive,<br/>authoritative curation])
    
    style Start fill:#B7FF77,stroke:#84CC16,stroke-width:3px,color:#000
    style Intent fill:#67FFAA,stroke:#4ade80,stroke-width:2px
    style EssentialList fill:#B7FF77,stroke:#84CC16,stroke-width:2px,color:#000
    style FinalOutput fill:#B7FF77,stroke:#84CC16,stroke-width:3px,color:#000
    style End fill:#B7FF77,stroke:#84CC16,stroke-width:3px,color:#000
    style Direct fill:#4ade80,stroke:#22c55e,stroke-width:2px
    style Indirect fill:#fbbf24,stroke:#f59e0b,stroke-width:2px
    style Distant fill:#f87171,stroke:#ef4444,stroke-width:2px
```

## Key Decision Points

### 1. **Intent Analysis**
- Extracts core terms: "CRISPR", "off-target effects", "neuronal cells"
- Identifies intent type: `specific_topic` (not a review or comparison)

### 2. **Successive Search**
- 4 iterations with progressively refined queries
- Each iteration builds on previous results
- Total: 58 papers from multiple academic sources

### 3. **Network-Based Scoring**
- **Direct Connection**: Paper directly addresses all key terms (Score: 85-100)
- **Indirect Connection**: Foundational paper providing core concepts (Score: 60-84)
- **Distant Connection**: Related but not specific (Score: 40-59)

### 4. **Citation Network Discovery**
- Analyzes backward citations (references) and forward citations (cited by)
- Discovers 8 additional relevant papers
- Boosts scores for papers found via citation networks

### 5. **Essential Paper Selection**
- Selects 5-6 papers based on:
  - Connection distance (direct > indirect > distant)
  - Semantic similarity score
  - Full text availability
  - Foundational importance

### 6. **Content Generation**
- **Reading Reasons**: Explains WHY each paper matters (content-based, not generic)
- **Action Items**: Tells user WHAT to do with each paper
- **Exclusion Reasons**: Explains why additional papers weren't chosen

### 7. **Final Output**
- Decisive declaration: "I've analyzed 58 papers and selected these 6..."
- Transparent selection criteria
- Actionable "How to Proceed" guidance
- Clear exclusion explanation

## System Philosophy

Cicadus doesn't just find papers—it **decides** which papers matter and **explains** why. The system:

1. **Thinks like a researcher**: Understands intent, not just keywords
2. **Builds a network**: Maps relationships between papers and query
3. **Makes decisions**: Selects essential papers with clear reasoning
4. **Provides guidance**: Tells users how to approach each paper
5. **Stays transparent**: Explains what was excluded and why

The result: Users get a curated, authoritative research starting point with clear reasoning for every decision.
