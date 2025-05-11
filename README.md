# Cicadus v2 - Academic Citation Tree Visualizer

## Core Functionality

The application processes academic papers and generates interactive citation trees. Here's how it works:

### 1. Paper Search & Citation Flow

```mermaid
graph TD
    A[User Query] --> B[Query Classification]
    B --> C[arXiv Search]
    C --> D[PDF Processing]
    D --> E[Citation Tree Generation]
    E --> F[Interactive Visualization]
```

#### Key Components:

1. **Query Processing** (`app/api/router/route.js`)
   - Receives user input from chat interface
   - Classifies query intent (research/citation)
   - Extracts arXiv IDs or paper titles
   - Routes to appropriate handler

2. **arXiv Integration** (`lib/paper_search/arxiv.js`)
   - Searches arXiv API for papers
   - Handles exact and fuzzy title matching
   - Returns paper metadata including:
     - arXiv ID
     - Title
     - Authors
     - Abstract
     - Publication year
     - PDF URL

3. **PDF Processing** (`lib/paper_search/pdfCitationExtractor.js`)
   - Downloads PDF from arXiv
   - Extracts text content
   - Identifies reference section
   - Parses individual citations
   - Extracts metadata from each citation:
     - Title
     - Authors
     - Year
     - arXiv ID/DOI if available

4. **Citation Tree Building** (`lib/paper_search/citationGraph.js`)
   - Validates arXiv ID format
   - Fetches paper metadata
   - Processes citations from PDF
   - Builds tree structure:
     ```javascript
     {
       id: "arxiv_id",
       title: "paper_title",
       authors: ["author1", "author2"],
       abstract: "paper_abstract",
       year: "publication_year",
       children: [/* citation objects */]
     }
     ```

5. **Visualization** (`components/citationGraph/citationGraphView.jsx`)
   - Force-directed graph layout
   - Interactive node selection
   - Paper details sidebar
     - Zoom and pan controls

### 2. Data Flow

```mermaid
sequenceDiagram
    User->>Chat: Enters query
    Chat->>Router: Classifies intent
    Router->>arXiv: Searches paper
    arXiv->>PDFExtractor: Downloads PDF
    PDFExtractor->>CitationBuilder: Extracts citations
    CitationBuilder->>Visualization: Generates tree
    Visualization->>User: Displays graph
```

### 3. Key Files

```
lib/
├── paper_search/
│   ├── arxiv.js            # arXiv API integration
│   ├── pdfCitationExtractor.js  # PDF processing
│   ├── citationGraph.js    # Tree generation
│   └── aggregator.js       # Result aggregation
│
components/
├── citationGraph/
│   ├── citationGraphView.jsx    # Main visualization
│   └── citationForceGraph.jsx   # D3 force graph
│
app/
└── api/
    ├── router/
    │   └── route.js       # Request routing
    └── citations/
        └── tree/
            └── route.js   # Citation tree endpoint
```

## Development Guide

### Setting Up

1. **Prerequisites**
   - Node.js 18+
   - npm/yarn
   - Git

2. **Installation**
   ```bash
   git clone <repository>
   cd cicadus-v2
   npm install
   ```

3. **Environment Variables**
   ```env
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ```

### Key Workflows

1. **Adding New Paper Source**
   - Create new service in `lib/paper_search/`
   - Implement search and metadata extraction
   - Add to aggregator.js
   - Update router logic

2. **Modifying Citation Extraction**
   - Update patterns in pdfCitationExtractor.js
   - Add new metadata fields to tree structure
   - Update visualization components

3. **Enhancing Visualization**
   - Modify force graph parameters in citationForceGraph.jsx
   - Update node/link styling
   - Add new interactive features

### Common Issues & Solutions

1. **PDF Download Failures**
   - Check arXiv ID format
   - Verify PDF URL construction
   - Implement retry logic

2. **Citation Extraction Issues**
   - Review reference section patterns
   - Check citation splitting logic
   - Add more robust error handling

3. **Visualization Performance**
   - Limit number of nodes
   - Optimize force simulation
   - Implement lazy loading

## API Documentation

### Citation Tree Endpoint

```typescript
POST /api/citations/tree
{
  id: string;    // arXiv ID
  title?: string; // Paper title
}

Response:
{
  tree: {
    id: string;
    title: string;
    authors: string[];
    abstract: string;
    year: number;
    children: Array<{
      id: string;
      title: string;
      authors: string[];
      year: number;
      abstract?: string;
    }>;
     }
   }
   ```

## Future Enhancements

1. **Citation Analysis**
   - Semantic relationship detection
   - Citation context extraction
   - Impact factor analysis

2. **Visualization**
   - Multiple layout options
   - Citation network analysis
   - Export capabilities

3. **Data Sources**
   - Additional academic databases
   - Full-text processing
   - Metadata enrichment

## Contributing

1. Fork the repository
2. Create feature branch
3. Implement changes
4. Add tests
5. Submit pull request

## License

MIT License