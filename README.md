# Cicadus v2

## Table of Contents

- [Overview](#overview)
- [Features](#features)
  - [Citation Tree Visualization](#citation-tree-visualization)
    - [Force Graph Implementation](#force-graph-implementation)
    - [Query Classification and Citation Integration](#query-classification-and-citation-integration)
    - [Citation Tree Building Process](#citation-tree-building-process)
  - [Research and Chat Interface](#research-and-chat-interface)
  - [User Experience](#user-experience)
- [Tech Stack](#tech-stack)
  - [Frontend](#frontend)
  - [Backend](#backend)
  - [API Integration](#api-integration)
  - [AI/ML](#aiml)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [Contributing](#contributing)
- [Future Enhancements](#future-enhancements)
- [License](#license)

## Overview

Cicadus v2 is a modern web application built with Next.js that combines advanced research capabilities with an intuitive chat interface. The platform features a sophisticated citation tree visualization system, enabling users to explore and understand relationships between academic papers.

## Features

### Citation Tree Visualization

#### Force Graph Implementation

The citation visualization uses a sophisticated physics-based force graph system implemented in `components/citationGraph/citationForceGraph.jsx`. The visualization is rendered through `components/citationGraph/citationGraphView.jsx`. Here's how it works:

1. **Graph Initialization**
   - Parent node is fixed at the center of the visualization
   - Child nodes are positioned in a radial pattern with controlled randomness
   - Initial velocities are set to zero for stable start

2. **Force Calculations**
   - **Repulsive Forces**: Electric-like repulsion between all node pairs
     - Inverse square law for natural spacing
     - Strength increases with proximity
     - Prevents node clustering
   - **Attractive Forces**: Spring-like attraction along citation links
     - Linear force based on ideal distance
     - Maintains meaningful citation relationships
     - Adjustable link strength and distance
   - **Semantic Forces**: Dynamic forces based on paper relationships
     - Content similarity-based attraction
     - Author collaboration strength
     - Research field alignment force
     - Temporal proximity influence

3. **Position Updates**
   - Velocity-based position changes
   - Configurable decay for damping
   - Boundary constraints to keep nodes in view
   - Multiple iterations per tick for stability

4. **Interactive Features**
   - Draggable nodes with position memory
   - Zoom controls with smooth scaling
   - Pan navigation for large graphs
   - Node selection and highlighting
   - Hover effects with tooltips

5. **Visual Styling**
   - Modern black and green aesthetic
   - Glowing effects for selected nodes
   - Animated transitions
   - Grid background for spatial reference
   - Responsive SVG container

#### Query Classification and Citation Integration

The Query Classification system seamlessly integrates with the Citation Tree visualization through a sophisticated pipeline:

1. **Query Analysis**
   - Natural language processing to identify research intents
   - Pattern matching for citation commands and paper references
   - Context extraction for relevant search parameters

2. **Classification Pipeline**
   - Multi-stage BERT model for query intent classification
   - Task categorization into research, citation, or explanation types
   - Relevance scoring for context-aware processing

3. **Citation Tree Integration**
   - Dynamic tree generation based on query classification
   - Automatic depth adjustment for different query types
   - Real-time updates as new citations are discovered
   - Intelligent pruning based on relevance scores

4. **Visualization Adaptation**
   - Layout optimization based on query context
   - Focus node selection from query analysis
   - Automatic zoom and centering on relevant subgraphs
   - Visual highlighting of query-relevant citation paths

5. **Performance Features**
   - Cached classification results for similar queries
   - Parallel processing of classification and tree generation
   - Progressive loading for large citation networks
   - Memory-efficient graph updates

#### Citation Tree Building Process

- **Backend Implementation**:
  1. Paper ID Validation and Normalization:
     - Strips URL prefixes and normalizes arXiv IDs
     - Validates paper existence in local database
     - Falls back to Semantic Scholar API if not found
  2. Citation Data Retrieval:
     - Primary source: Local Supabase database
     - Secondary source: Semantic Scholar API with rate limiting
     - Implements exponential backoff for API rate limits
  3. Tree Construction Algorithm:
     - Recursive depth-first traversal up to specified depth
     - Caches citation data to prevent duplicate API calls
     - Handles circular references and missing data
  4. Data Integration:
     - Merges local and API data for complete citation info
     - Maintains paper metadata (title, authors, year)
     - Tracks citation counts and relationships
  5. Performance Optimizations:
     - In-memory citation caching
     - Batch reference fetching
     - Configurable depth control
     - Efficient data structure for tree representation

- **Real-time graph updates**:
  - WebSocket integration for live data synchronization
  - Efficient delta updates to minimize data transfer
  - Optimistic UI updates with conflict resolution

- **Interactive features**:
  - SVG-based zoom controls with configurable zoom levels
  - Hardware-accelerated transitions using CSS transforms
  - Viewport management for large graph navigation
  - Drag-and-drop positioning with position persistence
  - Context-aware node expansion/collapse

- **Paper details sidebar**:
  - Lazy-loaded metadata fetching
  - Citation metrics and impact analysis
  - Related papers recommendation engine

### Research and Chat Interface

- **AI-powered research assistant** (`lib/chatService.js`, `lib/queryClassifier.js`):
  - Multi-stage query classification system (`app/api/query-classifier/`):
    - Intent recognition using fine-tuned BERT model
    - Task categorization (research, citation, explanation)
    - Context relevance scoring
  - Context-aware response generation:
    - Dynamic context window management
    - Semantic chunking for long documents
    - Token-optimized prompt construction
  - Multi-turn conversation handling:
    - Conversation state management
    - Context carryover with relevance decay
    - Thread-based memory management

- **Real-time chat interface architecture** (`components/chat-form.jsx`, `lib/chatStore.js`):
  - Stream-based response generation (`app/api/generate/`):
    - Server-Sent Events (SSE) implementation
    - Chunked transfer encoding
    - Progressive token rendering (`components/typing-animation.jsx`)
  - Advanced text processing (`components/autoresize-textarea.jsx`):
    - Real-time Markdown parsing and sanitization
    - LaTeX rendering with KaTeX integration
    - Syntax highlighting using Prism.js
    - Code block formatting with language detection

- **Document processing pipeline** (`lib/paper_search/`):
  - PDF processing (`lib/paper_search/aggregator.js`):
    - Multi-threaded text extraction
    - Layout analysis and structure detection
    - Table and figure extraction
  - Academic paper analysis (`lib/paper_search/semanticCitations.js`):
    - Section segmentation and classification
    - Citation marker detection
    - Reference list parsing
  - Metadata extraction (`lib/paper_search/citationGraph.js`):
    - Author and affiliation parsing
    - DOI and identifier resolution
    - Publication date normalization

- **Conversation management system** (`lib/chatService.js`):
  - Smart title generation (`app/api/generateTitle/`):
    - Topic extraction using TextRank (`lib/topicExtractor.js`)
    - Contextual summarization
    - Dynamic title updates
  - Thread organization (`lib/chatStore.js`):
    - Hierarchical conversation structure
    - Related thread linking
    - Search-optimized indexing
  - Data persistence (`lib/supabase.js`):
    - Real-time Supabase synchronization
    - Optimistic updates with conflict resolution
    - Efficient state management with Redux

- **Feedback and improvement system**:
  - User interaction tracking
  - Response quality metrics
  - Automated error detection and reporting

- **Citation integration system**:
  - API integration layer:
    - Rate-limited request handling
    - Response caching and invalidation
    - Error recovery and fallback strategies
  - Multi-source aggregation:
    - Semantic Scholar primary data source
    - arXiv metadata enrichment
    - CrossRef verification and matching

### User Experience

- Modern, responsive UI design using Tailwind CSS
- Dark mode interface with system preference detection
- Split-layout viewing options:
  - Adjustable panel sizes
  - Collapsible sidebars
  - Persistent layout preferences
- Smooth animations and transitions using Framer Motion
- Real-time typing indicators
- Rich text formatting with Markdown support

## Tech Stack

### Frontend

- **Next.js 14**: App Router, Server Components, API Routes
- **React**: Hooks, Context, Custom Components
- **Tailwind CSS**: Utility-first styling, Custom themes
- **D3.js**: Force-directed graph visualization
- **Framer Motion**: Animations and transitions

### Backend

- **Supabase**:
  - Authentication with custom flows
  - PostgreSQL database with RLS
  - Real-time subscriptions
  - Edge Functions for serverless compute

### API Integration

- **Semantic Scholar** (`lib/paper_search/semanticScholar.js`): Paper metadata and citations
- **arXiv** (`lib/paper_search/arxiv.js`): Research paper access
- **CrossRef** (`lib/paper_search/crossref.js`): DOI resolution and metadata

### AI/ML

- Query classification system
- Embedding generation for context matching
- Response generation with multiple models

## Getting Started

1. Clone the repository
   ```bash
   git clone [repository-url]
   cd cicadus-v2
   ```

2. Install dependencies
   ```bash
   npm install
   ```

3. Set up environment variables
   Create a `.env.local` file in the root directory:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   SEMANTIC_SCHOLAR_API_KEY=your_semantic_scholar_key
   ARXIV_API_KEY=your_arxiv_key
   CROSSREF_API_KEY=your_crossref_key
   ```

4. Set up Supabase
   - Create a new Supabase project
   - Run migrations from `supabase/migrations`
   - Configure authentication providers

5. Run the development server
   ```bash
   npm run dev
   ```

6. Open [http://localhost:3000](http://localhost:3000)

## Project Structure

```
├── app/                 # Next.js app directory
│   ├── api/            # API routes for various services
│   │   ├── chat/       # Chat-related endpoints
│   │   ├── citations/  # Citation processing
│   │   ├── embeddings/ # Text embedding generation
│   │   ├── feedback/   # User feedback handling
│   │   ├── generate/   # Response generation
│   │   ├── projects/   # Project management
│   │   ├── query-classifier/ # Query intent classification
│   │   └── research/   # Research query handling
│   └── (routes)/       # Page routes
├── components/         # React components
│   ├── citationGraph/  # Force graph visualization
│   ├── citationTree/   # Tree visualization
│   ├── ui/            # Reusable UI components
│   └── layouts/       # Layout components
├── contexts/          # React contexts
├── lib/               # Core utilities
│   ├── paper_search/  # Paper search implementations
│   ├── chatService.js # Chat processing logic
│   ├── queryClassifier.js # Query classification
│   ├── responseGenerator.js # AI response generation
│   └── utils.ts       # Helper functions
└── public/            # Static assets
```

## Contributing

Contributions are welcome! Please follow these steps:

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to your branch
5. Open a Pull Request

Please ensure your PR:
- Follows the existing code style
- Includes appropriate tests
- Updates documentation as needed

## Future Enhancements

### Enhanced Semantic Relationship Analysis

The semantic relationship analysis has been implemented in the force-directed graph visualization with the following features:

1. **Semantic Force Integration in CitationForceGraph**
   ```javascript
   // In CitationForceGraph.jsx
   class ForceGraph {
     constructor(nodes, links, options = {}) {
       this.nodes = nodes.map(node => ({
         ...,
         // Semantic relationship properties
         contentSimilarity: node.contentSimilarity || 0,
         authorCollaboration: node.authorCollaboration || 0,
         researchField: node.researchField || ''
       }));
       
       this.options = {
         ...,
         // Semantic force parameters
         semanticForceStrength: 0.3,
         contentSimilarityWeight: 0.4,
         authorCollaborationWeight: 0.3,
         researchFieldWeight: 0.3
       };
     }

     // Calculate semantic forces between nodes
     calculateSemanticForce(nodeA, nodeB) {
       const contentForce = nodeA.contentSimilarity * nodeB.contentSimilarity;
       const authorForce = nodeA.authorCollaboration * nodeB.authorCollaboration;
       const fieldForce = (nodeA.researchField === nodeB.researchField) ? 1 : 0;
       
       return (contentForce * this.options.contentSimilarityWeight +
               authorForce * this.options.authorCollaborationWeight +
               fieldForce * this.options.researchFieldWeight) *
              this.options.semanticForceStrength;
     }
   }
   ```

2. **Visual Representation of Relationships**
   ```javascript
   // Edge styling based on semantic strength
   const calculateEdgeStyle = (source, target) => {
     const semanticStrength = this.calculateSemanticForce(source, target);
     const colorScale = d3.scaleLinear()
       .domain([0, this.options.semanticForceStrength])
       .range(['#1a4d1a', '#00ff00']);
     const widthScale = d3.scaleLinear()
       .domain([0, this.options.semanticForceStrength])
       .range([1, 4]);
     
     return {
       color: colorScale(semanticStrength),
       width: widthScale(semanticStrength)
     };
   };
   ```

3. **Force Application in Graph Layout**
   ```javascript
   // Apply semantic forces between connected nodes
   applyForces() {
     this.links.forEach(link => {
       const sourceNode = this.nodes.find(n => n.id === link.source);
       const targetNode = this.nodes.find(n => n.id === link.target);
       
       // Calculate and apply semantic forces
       const semanticForce = this.calculateSemanticForce(sourceNode, targetNode);
       const dx = targetNode.x - sourceNode.x;
       const dy = targetNode.y - sourceNode.y;
       
       // Apply forces to non-fixed nodes
       if (!sourceNode.fx) {
         sourceNode.vx += dx * semanticForce;
         sourceNode.vy += dy * semanticForce;
       }
       if (!targetNode.fx) {
         targetNode.vx -= dx * semanticForce;
         targetNode.vy -= dy * semanticForce;
       }
     });
   }
   ```

4. **Integration with Existing Features**
   - The semantic forces work alongside existing physical forces
   - Edge colors and widths reflect relationship strengths
   - Nodes cluster based on content similarity and research fields
   - Author collaboration influences node positioning

5. **Performance Considerations**
   - Force calculations are optimized for large graphs
   - Semantic data is cached to prevent recalculation
   - Visual updates use efficient D3.js transitions
   - Force parameters are configurable for different use cases

## License

This project is licensed under the MIT License - see the LICENSE file for details.