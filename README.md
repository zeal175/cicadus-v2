# Cicadus v2

![Version](https://img.shields.io/badge/version-2.0.0-blue)
![License](https://img.shields.io/badge/license-MIT-green)

## Table of Contents

- [Overview](#overview)
  - [Purpose and Problem Statement](#purpose-and-problem-statement)
  - [Key Features](#key-features)
  - [User Roles](#user-roles)
- [Application Flow](#application-flow)
  - [User Authentication Flow](#user-authentication-flow)
  - [Chat and Research Flow](#chat-and-research-flow)
  - [Citation Tree Generation Flow](#citation-tree-generation-flow)
  - [Data Processing Pipeline](#data-processing-pipeline)
  - [State Management Flow](#state-management-flow)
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
- [Prerequisites](#prerequisites)
- [Getting Started](#getting-started)
  - [Quick Start](#quick-start)
  - [Detailed Setup](#detailed-setup)
  - [Environment Variables](#environment-variables)
- [Development](#development)
  - [Development Workflow](#development-workflow)
  - [Testing](#testing)
  - [Debugging](#debugging)
- [Project Structure](#project-structure)
- [API Documentation](#api-documentation)
- [Database Schema](#database-schema)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [Future Enhancements](#future-enhancements)
- [Glossary](#glossary)
- [Contact](#contact)
- [License](#license)

## Overview

Cicadus v2 is a modern web application built with Next.js that combines advanced research capabilities with an intuitive chat interface. The platform features a sophisticated citation tree visualization system, enabling users to explore and understand relationships between academic papers.

### Purpose and Problem Statement

Cicadus v2 addresses the challenge researchers face when navigating complex academic literature. By combining AI-powered research assistance with interactive citation visualization, the platform helps users:

- Quickly understand the relationships between academic papers
- Discover relevant research based on natural language queries
- Visualize citation networks to identify influential papers
- Generate comprehensive research summaries with proper citations

### Key Features

- AI-powered research assistant with natural language understanding
- Interactive citation tree visualization
- Multi-source academic paper search and aggregation
- Real-time chat interface with streaming responses
- Persistent conversation history and organization

### User Roles

The application supports the following user roles:

1. **Guest Users**: Limited access to basic search functionality
2. **Registered Users**: Full access to all research and visualization features
3. **Premium Users**: Additional features including higher API limits and advanced visualization options
4. **Administrators**: System management and user administration capabilities

## Application Flow

This section provides a comprehensive overview of how Cicadus v2 works, from user authentication to data processing and visualization.

### User Authentication Flow

1. **Initial Access**
   - User navigates to the application landing page (`app/page.jsx`)
   - Authentication state is checked via Supabase Auth (`contexts/AuthContext.js`)
   - Unauthenticated users are redirected to login page (`app/login/page.jsx`)

2. **Authentication Process**
   - **Sign Up Flow**:
     1. User enters email/password on signup form (`app/signup/page.jsx`)
     2. Form validation occurs client-side with error handling
     3. Credentials are submitted to Supabase Auth
     4. On successful signup:
        - Database trigger `handle_new_profile()` creates user profile in `public.profiles` table
        - User receives confirmation email
        - Redirect to main application
   
   - **Login Flow**:
     1. User enters credentials on login form (`app/login/page.jsx`)
     2. Credentials verified against Supabase Auth
     3. On success:
        - JWT token stored in browser
        - User session established
        - Redirect to main application
   
   - **Auth Callback Handling**:
     1. OAuth or email confirmation redirects to `/auth/callback`
     2. `app/auth/callback/route.js` processes the callback
     3. Session is established and user redirected

3. **Session Management**
   - Session persistence handled by `contexts/AuthContext.js`
   - Automatic token refresh via Supabase client
   - Session state accessible throughout app via React Context
   - Protected routes enforced by `middleware.ts`

### Chat and Research Flow

1. **User Input Processing**
   - User enters query in chat interface (`components/chat-form.jsx`)
   - Input is sanitized and validated client-side
   - Query is sent to backend via API route (`app/api/chat/route.js`)

2. **Query Classification**
   - Query received by backend and processed by `lib/queryClassifier.js`
   - Classification pipeline:
     1. Text preprocessing (tokenization, normalization)
     2. Intent detection (research, citation, explanation)
     3. Entity extraction (paper references, authors, topics)
     4. Context relevance scoring

3. **Research Query Handling**
   - If classified as research query:
     1. `app/api/research/route.js` processes the request
     2. `lib/paper_search/aggregator.js` coordinates multi-source search:
        - Semantic Scholar API (`lib/paper_search/semanticScholar.js`)
        - arXiv API (`lib/paper_search/arxiv.js`)
        - CrossRef API (`lib/paper_search/crossref.js`)
     3. Results aggregated, deduplicated, and ranked
     4. Metadata cached in Supabase for future queries

4. **Response Generation**
   - `lib/responseGenerator.js` handles response creation:
     1. Context assembly from relevant papers and conversation history
     2. Prompt construction with appropriate instructions
     3. AI model invocation with error handling
     4. Response formatting with citations and references

5. **Streaming Response Delivery**
   - Response streamed to client via Server-Sent Events
   - `components/typing-animation.jsx` renders tokens progressively
   - Citations and references processed in real-time
   - Markdown and LaTeX rendered as tokens arrive

6. **Conversation Management**
   - `lib/chatStore.js` manages conversation state:
     1. Messages stored in memory and persisted to Supabase
     2. Conversation context maintained across sessions
     3. Smart title generation via `app/api/generateTitle/route.js`
     4. Thread organization and search indexing

### Citation Tree Generation Flow

1. **Citation Request Initiation**
   - Triggered by:
     - Direct user request for paper visualization
     - Citation command in chat
     - Click on paper reference in chat
   - Request sent to `app/api/citations/route.js`

2. **Paper Identification and Validation**
   - Paper ID extracted and normalized
   - ID validated against multiple sources:
     1. Local database check
     2. Semantic Scholar API lookup
     3. DOI resolution via CrossRef
   - Paper metadata retrieved and cached

3. **Citation Data Collection**
   - `lib/paper_search/citationGraph.js` orchestrates data collection:
     1. Check local cache for existing citation data
     2. Query Semantic Scholar API for missing data
     3. Process references and citations with rate limiting
     4. Store results in database for future use

4. **Tree Construction**
   - `lib/paper_search/semanticCitations.js` builds the citation tree:
     1. Start with root paper (focus of visualization)
     2. Recursively fetch citations up to specified depth
     3. Apply filters based on relevance, recency, citation count
     4. Handle circular references and duplicates
     5. Optimize tree structure for visualization

5. **Visualization Preparation**
   - Tree data transformed for visualization:
     1. Node properties calculated (size, color, position)
     2. Edge properties determined (strength, direction)
     3. Layout algorithm applied (force-directed or hierarchical)
     4. Initial positions calculated

6. **Rendering and Interaction**
   - Tree rendered by appropriate component:
     - Force graph: `components/citationGraph/citationForceGraph.jsx`
     - Tree view: `components/citationTree/citationTree.jsx`
   - Interactive features enabled:
     - Zoom and pan controls
     - Node selection and highlighting
     - Expansion of additional nodes
     - Paper details sidebar

### Data Processing Pipeline

1. **Paper Metadata Processing**
   - Paper discovered through search or citation
   - Metadata extraction pipeline:
     1. Basic metadata (title, authors, year, venue)
     2. Abstract and keywords
     3. Citation count and metrics
     4. Full text availability check
   - Data normalized and stored in database

2. **Citation Relationship Processing**
   - For each paper, citation relationships processed:
     1. References (papers cited by this paper)
     2. Citations (papers citing this paper)
     3. Related papers (semantic similarity)
   - Relationship metadata extracted:
     1. Citation context (how paper is cited)
     2. Semantic relationship strength
     3. Temporal relationship (publication timeline)

3. **Content Analysis**
   - When full text available:
     1. PDF processing and text extraction
     2. Section segmentation and classification
     3. Figure and table extraction
     4. Citation marker identification
     5. Key findings extraction

4. **Semantic Analysis**
   - `lib/paper_search/geminiRelationshipAnalyzer.js` performs:
     1. Content similarity calculation between papers
     2. Research field classification
     3. Methodology comparison
     4. Finding and contribution analysis
   - Results used for visualization and recommendation

5. **Caching and Persistence**
   - Multi-level caching strategy:
     1. In-memory cache for active session
     2. Browser local storage for returning users
     3. Database persistence for long-term storage
   - Cache invalidation based on:
     1. Time-based expiration
     2. New data availability
     3. User-triggered refresh

### State Management Flow

1. **Client-Side State**
   - React state and context for UI components
   - Key state containers:
     1. `contexts/AuthContext.js`: User authentication state
     2. `lib/chatStore.js`: Conversation and message state
     3. Component-specific state for UI elements

2. **Server-Side State**
   - Supabase database for persistent storage
   - Key data models:
     1. User profiles and preferences
     2. Conversation history and threads
     3. Paper metadata and citation relationships
     4. Cache tables for external API data

3. **Real-Time Synchronization**
   - Supabase real-time subscriptions for:
     1. Chat message updates
     2. Citation tree changes
     3. Collaborative features
   - Optimistic UI updates with conflict resolution

4. **Error Handling and Recovery**
   - `lib/failsafeHandler.js` manages error recovery:
     1. API failure detection and retry logic
     2. Graceful degradation when services unavailable
     3. User notification for persistent issues
     4. Automatic recovery when services restored

5. **Performance Optimization**
   - Resource-intensive operations managed by:
     1. Request batching and deduplication
     2. Progressive loading of large datasets
     3. Background processing for non-critical tasks
     4. Efficient data structures for visualization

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

- **Next.js**: v14.0.4 - App Router, Server Components, API Routes
- **React**: v18.2.0 - Hooks, Context, Custom Components
- **Tailwind CSS**: v3.3.0 - Utility-first styling, Custom themes
- **D3.js**: v7.8.5 - Force-directed graph visualization
- **Framer Motion**: v10.16.4 - Animations and transitions
- **KaTeX**: v0.16.8 - LaTeX math rendering
- **Prism.js**: v1.29.0 - Syntax highlighting for code blocks

### Backend

- **Supabase**: v2.39.0
  - Authentication with custom flows
  - PostgreSQL database (v15) with Row Level Security (RLS)
  - Real-time subscriptions
  - Edge Functions for serverless compute
- **Node.js**: v18.17.0 (minimum required)

### API Integration

- **Semantic Scholar** (`lib/paper_search/semanticScholar.js`): Paper metadata and citations
  - Rate limit: 100 requests per 5-minute window
  - Documentation: [Semantic Scholar API](https://api.semanticscholar.org/api-docs/)
- **arXiv** (`lib/paper_search/arxiv.js`): Research paper access
  - Rate limit: 1 request per 3 seconds
  - Documentation: [arXiv API](https://arxiv.org/help/api/index)
- **CrossRef** (`lib/paper_search/crossref.js`): DOI resolution and metadata
  - Rate limit: 50 requests per second (with API key)
  - Documentation: [CrossRef API](https://github.com/CrossRef/rest-api-doc)

### AI/ML

- **Query Classification System**:
  - Fine-tuned BERT model for intent recognition
  - Hosted on Hugging Face Inference API
- **Embedding Generation**:
  - OpenAI Ada 2 embeddings for context matching
  - Dimensions: 1536
- **Response Generation**:
  - Primary: OpenAI GPT-4 Turbo
  - Fallback: Anthropic Claude 2
  - Local: Ollama for development environments

## Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js**: v18.17.0 or higher
- **npm**: v9.6.0 or higher (or **yarn**: v1.22.0 or higher)
- **Git**: v2.30.0 or higher
- A modern web browser (Chrome, Firefox, Safari, or Edge)
- A code editor (VS Code recommended)

## Getting Started

### Quick Start

For experienced developers who want to get up and running quickly:

```bash
# Clone the repository
git clone https://github.com/your-organization/cicadus-v2.git
cd cicadus-v2

# Install dependencies
npm install

# Set up environment variables (copy the example file)
cp .env.example .env.local
# Edit .env.local with your API keys

# Start the development server
npm run dev

# Open in browser
# http://localhost:3000
```

### Detailed Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/your-organization/cicadus-v2.git
   cd cicadus-v2
   ```

2. **Install dependencies**
   ```bash
   npm install
   # or if you prefer yarn
   yarn install
   ```

3. **Set up environment variables**
   Create a `.env.local` file in the root directory:
   ```env
   # Supabase Configuration
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   
   # API Keys for Academic Paper Services
   SEMANTIC_SCHOLAR_API_KEY=your_semantic_scholar_key
   ARXIV_API_KEY=your_arxiv_key
   CROSSREF_API_KEY=your_crossref_key
   
   # AI Model Configuration
   OPENAI_API_KEY=your_openai_key
   ANTHROPIC_API_KEY=your_anthropic_key
   HF_API_KEY=your_huggingface_key
   
   # Feature Flags
   ENABLE_REAL_TIME_UPDATES=true
   ENABLE_ADVANCED_VISUALIZATION=true
   ```

4. **Set up Supabase**
   
   a. Create a new Supabase project at [https://app.supabase.io](https://app.supabase.io)
   
   b. Get your project URL and anon key from the project settings
   
   c. Run migrations to set up the database schema:
   ```bash
   npx supabase link --project-ref your-project-ref
   npx supabase db push
   ```
   
   d. Configure authentication providers in the Supabase dashboard:
      - Enable Email/Password authentication
      - (Optional) Set up OAuth providers (Google, GitHub)
      - Configure email templates for verification

5. **Set up API Keys**
   
   a. **Semantic Scholar API**: Register at [Semantic Scholar API](https://www.semanticscholar.org/product/api)
   
   b. **arXiv API**: No key required, but respect their [rate limits](https://arxiv.org/help/api/user-manual#Quickstart)
   
   c. **CrossRef API**: Register at [CrossRef API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/)
   
   d. **OpenAI API**: Get a key from [OpenAI Platform](https://platform.openai.com/)
   
   e. **Anthropic API**: Get a key from [Anthropic Console](https://console.anthropic.com/)
   
   f. **Hugging Face API**: Get a key from [Hugging Face](https://huggingface.co/settings/tokens)

6. **Run the development server**
   ```bash
   npm run dev
   # or with yarn
   yarn dev
   ```

7. **Open [http://localhost:3000](http://localhost:3000)** in your browser

### Environment Variables

| Variable | Description | Required | Default |
|----------|-------------|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | URL of your Supabase project | Yes | None |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anonymous key for Supabase client | Yes | None |
| `SEMANTIC_SCHOLAR_API_KEY` | API key for Semantic Scholar | Yes | None |
| `ARXIV_API_KEY` | API key for arXiv (if available) | No | None |
| `CROSSREF_API_KEY` | API key for CrossRef | No | None |
| `OPENAI_API_KEY` | API key for OpenAI services | Yes | None |
| `ANTHROPIC_API_KEY` | API key for Anthropic Claude | No | None |
| `HF_API_KEY` | API key for Hugging Face | No | None |
| `ENABLE_REAL_TIME_UPDATES` | Enable real-time updates via WebSockets | No | `true` |
| `ENABLE_ADVANCED_VISUALIZATION` | Enable advanced visualization features | No | `true` |
| `LOG_LEVEL` | Logging level (debug, info, warn, error) | No | `info` |
| `CACHE_TTL` | Cache time-to-live in seconds | No | `3600` |

## Development

### Development Workflow

We follow a feature branch workflow:

1. **Branch Naming Convention**:
   - Feature branches: `feature/feature-name`
   - Bug fixes: `fix/bug-description`
   - Hotfixes: `hotfix/issue-description`
   - Release branches: `release/vX.Y.Z`

2. **Commit Message Format**:
   We follow the [Conventional Commits](https://www.conventionalcommits.org/) specification:
   ```
   <type>[optional scope]: <description>
   
   [optional body]
   
   [optional footer(s)]
   ```
   
   Types include: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`

3. **Pull Request Process**:
   - Create a PR against the `develop` branch
   - Fill out the PR template
   - Request reviews from at least one team member
   - Ensure CI checks pass
   - Squash and merge when approved

4. **Code Style**:
   - We use ESLint and Prettier for code formatting
   - Run `npm run lint` to check for linting issues
   - Run `npm run format` to automatically fix formatting issues

### Testing

We use Jest and React Testing Library for testing:

1. **Running Tests**:
   ```bash
   # Run all tests
   npm test
   
   # Run tests in watch mode
   npm test -- --watch
   
   # Run tests with coverage
   npm test -- --coverage
   ```

2. **Test Structure**:
   - Unit tests: `__tests__/unit/`
   - Integration tests: `__tests__/integration/`
   - E2E tests: `cypress/e2e/`

3. **Testing Guidelines**:
   - Write tests for all new features
   - Aim for at least 80% code coverage
   - Mock external dependencies
   - Focus on behavior, not implementation details

### Debugging

1. **Client-Side Debugging**:
   - Use React DevTools for component inspection
   - Use browser DevTools for network and performance analysis
   - Enable debug mode by adding `?debug=true` to the URL

2. **Server-Side Debugging**:
   - Set `LOG_LEVEL=debug` in your `.env.local` file
   - Check server logs in the terminal running `npm run dev`
   - Use `console.log()` statements (remove before committing)

3. **API Debugging**:
   - Use the Network tab in browser DevTools
   - Check the API response in the Network tab
   - Use tools like Postman or Insomnia for API testing

4. **Common Issues**:
   - CORS errors: Check API configuration
   - Authentication issues: Verify Supabase setup
   - Rate limiting: Check API usage and limits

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
├── public/            # Static assets
├── styles/            # Global styles and Tailwind configuration
├── supabase/          # Supabase configuration and migrations
│   ├── migrations/    # Database migrations
│   └── functions/     # Edge functions
├── __tests__/         # Test files
│   ├── unit/          # Unit tests
│   └── integration/   # Integration tests
├── cypress/           # End-to-end tests
├── .env.example       # Example environment variables
├── .eslintrc.js       # ESLint configuration
├── .prettierrc        # Prettier configuration
├── jest.config.js     # Jest configuration
├── next.config.js     # Next.js configuration
├── tailwind.config.js # Tailwind CSS configuration
├── tsconfig.json      # TypeScript configuration
└── package.json       # Project dependencies and scripts
```

### Key Directories and Files

- **app/**: Next.js App Router pages and API routes
- **components/**: Reusable React components
- **contexts/**: React context providers for state management
- **lib/**: Core business logic and utilities
- **supabase/**: Database schema and migrations
- **styles/**: Global styles and Tailwind configuration

## API Documentation

### Authentication API

| Endpoint | Method | Description | Authentication |
|----------|--------|-------------|----------------|
| `/api/auth/signup` | POST | Register a new user | None |
| `/api/auth/login` | POST | Log in a user | None |
| `/api/auth/logout` | POST | Log out a user | Required |
| `/api/auth/user` | GET | Get current user info | Required |

### Chat API

| Endpoint | Method | Description | Authentication |
|----------|--------|-------------|----------------|
| `/api/chat` | POST | Send a message and get a response | Required |
| `/api/chat/history` | GET | Get chat history | Required |
| `/api/chat/threads` | GET | Get all chat threads | Required |
| `/api/chat/threads/:id` | GET | Get a specific chat thread | Required |

### Research API

| Endpoint | Method | Description | Authentication |
|----------|--------|-------------|----------------|
| `/api/research` | POST | Search for papers | Required |
| `/api/research/paper/:id` | GET | Get paper details | Required |
| `/api/citations/:id` | GET | Get citation tree for a paper | Required |

For detailed API documentation, see the [API Documentation](https://github.com/your-organization/cicadus-v2/wiki/API-Documentation) in the wiki.

## Database Schema

Cicadus v2 uses Supabase PostgreSQL for data storage. The main tables are:

### Users and Authentication

- **auth.users**: Managed by Supabase Auth
- **public.profiles**: User profile information
  - `id`: UUID (references auth.users)
  - `email`: TEXT
  - `full_name`: TEXT
  - `avatar_url`: TEXT
  - `created_at`: TIMESTAMP
  - `updated_at`: TIMESTAMP

### Chat and Conversations

- **public.conversations**: Chat threads
  - `id`: UUID
  - `user_id`: UUID (references auth.users)
  - `title`: TEXT
  - `created_at`: TIMESTAMP
  - `updated_at`: TIMESTAMP
  - `is_archived`: BOOLEAN

- **public.messages**: Individual messages
  - `id`: UUID
  - `conversation_id`: UUID (references conversations)
  - `role`: TEXT ('user' or 'assistant')
  - `content`: TEXT
  - `created_at`: TIMESTAMP

### Research and Papers

- **public.papers**: Academic paper metadata
  - `id`: TEXT (paper identifier)
  - `title`: TEXT
  - `abstract`: TEXT
  - `authors`: JSONB
  - `year`: INTEGER
  - `venue`: TEXT
  - `url`: TEXT
  - `pdf_url`: TEXT
  - `citation_count`: INTEGER
  - `created_at`: TIMESTAMP
  - `updated_at`: TIMESTAMP

- **public.citations**: Citation relationships
  - `id`: UUID
  - `paper_id`: TEXT (references papers)
  - `cited_paper_id`: TEXT (references papers)
  - `context`: TEXT
  - `created_at`: TIMESTAMP

For a complete database schema, see the [Database Schema](https://github.com/your-organization/cicadus-v2/wiki/Database-Schema) in the wiki.

## Deployment

### Production Deployment

Cicadus v2 can be deployed to various platforms. Here are instructions for the most common options:

#### Vercel Deployment (Recommended)

1. **Connect your repository to Vercel**:
   - Sign up for a Vercel account at [vercel.com](https://vercel.com)
   - Import your GitHub repository
   - Configure the project settings

2. **Set up environment variables**:
   - Add all required environment variables from the `.env.local` file
   - Ensure production-specific variables are set correctly

3. **Configure build settings**:
   - Build command: `npm run build`
   - Output directory: `.next`
   - Install command: `npm install`

4. **Deploy**:
   - Click "Deploy" and wait for the build to complete
   - Your application will be available at a Vercel-provided URL

#### Docker Deployment

1. **Build the Docker image**:
   ```bash
   docker build -t cicadus-v2 .
   ```

2. **Run the container**:
   ```bash
   docker run -p 3000:3000 --env-file .env.production cicadus-v2
   ```

3. **For production with Docker Compose**:
   ```bash
   docker-compose -f docker-compose.prod.yml up -d
   ```

### Staging Environment

We maintain a staging environment for testing before production deployment:

1. **Staging URL**: [https://staging.cicadus.com](https://staging.cicadus.com)
2. **Deployment**: Automatic deployment from the `develop` branch
3. **Database**: Separate Supabase project for staging

### CI/CD Pipeline

Our CI/CD pipeline is configured with GitHub Actions:

1. **Pull Request Checks**:
   - Linting and type checking
   - Unit and integration tests
   - Build verification

2. **Deployment Workflow**:
   - `develop` branch → Staging environment
   - `main` branch → Production environment

## Troubleshooting

### Common Issues

#### Authentication Issues

**Problem**: Unable to log in or sign up.

**Solutions**:
- Check Supabase configuration in `.env.local`
- Verify that authentication providers are enabled in Supabase dashboard
- Clear browser cookies and local storage
- Check browser console for errors

#### API Rate Limiting

**Problem**: Receiving 429 Too Many Requests errors.

**Solutions**:
- Implement exponential backoff in API requests
- Cache frequently accessed data
- Use batch requests where possible
- Consider upgrading API plans for higher limits

#### Visualization Performance

**Problem**: Citation graph visualization is slow or unresponsive.

**Solutions**:
- Limit the number of nodes displayed (default max: 100)
- Enable performance mode in user settings
- Use the hierarchical view for large citation networks
- Ensure hardware acceleration is enabled in the browser

#### Development Server Issues

**Problem**: Next.js development server crashes or doesn't start.

**Solutions**:
- Check for Node.js version compatibility (v18.17.0+ required)
- Delete `node_modules` and reinstall dependencies
- Clear Next.js cache with `npm run clean`
- Check for port conflicts (default: 3000)

### Debugging Tools

1. **Browser DevTools**:
   - Check Console tab for JavaScript errors
   - Network tab for API request issues
   - Application tab for storage and cache issues

2. **Server Logs**:
   - Development: Terminal running `npm run dev`
   - Production: Vercel logs or Docker container logs

3. **Supabase Dashboard**:
   - Database logs for SQL errors
   - Authentication logs for auth issues
   - Edge function logs for serverless function issues

### Getting Help

If you encounter issues not covered here:

1. Check the [GitHub Issues](https://github.com/your-organization/cicadus-v2/issues) for similar problems
2. Join our [Discord community](https://discord.gg/cicadus) for real-time help
3. Contact the development team at [support@cicadus.com](mailto:support@cicadus.com)

## Contributing

Contributions are welcome! Please follow these steps:

1. **Fork the repository**
2. **Create a feature branch**:
   ```bash
   git checkout -b feature/your-feature-name
   ```
3. **Make your changes**:
   - Follow the code style guidelines
   - Add tests for new functionality
   - Update documentation as needed
4. **Run tests and linting**:
   ```bash
   npm run lint
   npm test
   ```
5. **Commit your changes** using Conventional Commits format:
   ```bash
   git commit -m "feat: add new feature"
   ```
6. **Push to your branch**:
   ```bash
   git push origin feature/your-feature-name
   ```
7. **Open a Pull Request** against the `develop` branch

### Code Style Guidelines

- Follow the [Airbnb JavaScript Style Guide](https://github.com/airbnb/javascript)
- Use TypeScript for type safety
- Write meaningful comments and documentation
- Keep functions small and focused
- Use meaningful variable and function names

### Code Review Process

All PRs require at least one review from a core team member. Reviewers will check for:

- Code quality and adherence to style guidelines
- Test coverage
- Performance implications
- Security considerations
- Documentation updates

## Future Enhancements

We are actively working on the following enhancements for future releases:

### Enhanced Semantic Relationship Analysis

The semantic relationship analysis will be enhanced in the force-directed graph visualization with the following features:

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

### Additional Planned Enhancements

1. **Collaborative Research**
   - Real-time collaboration on research projects
   - Shared citation trees and annotations
   - Team chat and commenting features
   - Permission management for collaborative workspaces

2. **Advanced PDF Processing**
   - Full-text extraction and indexing
   - Figure and table extraction with OCR
   - Mathematical formula recognition
   - Citation context analysis

3. **Mobile Application**
   - Native mobile apps for iOS and Android
   - Offline mode for reading and note-taking
   - Push notifications for research updates
   - Mobile-optimized citation visualization

4. **Integration with Reference Managers**
   - Zotero integration
   - Mendeley integration
   - EndNote integration
   - BibTeX import/export

5. **Enhanced AI Capabilities**
   - Multi-modal research assistant (text, images, charts)
   - Research methodology suggestions
   - Experiment design assistance
   - Statistical analysis guidance

## Glossary

| Term | Definition |
|------|------------|
| **Citation Tree** | A hierarchical visualization of papers that cite or are cited by a focus paper |
| **Force Graph** | A physics-based visualization where nodes repel each other and links act as springs |
| **Paper ID** | A unique identifier for an academic paper (DOI, arXiv ID, etc.) |
| **Query Classification** | The process of categorizing user queries into intent types (research, citation, explanation) |
| **Semantic Force** | A force in the visualization based on the semantic relationship between papers |
| **Thread** | A conversation session with a specific topic or research focus |
| **Token** | A unit of text processed by the AI model (roughly 4 characters in English) |
| **RLS** | Row Level Security, a Supabase feature for controlling data access at the row level |
| **SSE** | Server-Sent Events, a technology for streaming data from server to client |
| **Embedding** | A vector representation of text that captures semantic meaning |

## Contact

### Development Team

- **Project Lead**: [project-lead@cicadus.com](mailto:project-lead@cicadus.com)
- **Frontend Team**: [frontend@cicadus.com](mailto:frontend@cicadus.com)
- **Backend Team**: [backend@cicadus.com](mailto:backend@cicadus.com)
- **DevOps**: [devops@cicadus.com](mailto:devops@cicadus.com)

### Community

- **Discord**: [Join our Discord server](https://discord.gg/cicadus)
- **Twitter**: [@CicadusApp](https://twitter.com/CicadusApp)
- **GitHub Issues**: [Report bugs or request features](https://github.com/your-organization/cicadus-v2/issues)

### Support

For general support inquiries, please contact [support@cicadus.com](mailto:support@cicadus.com)

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

```
MIT License

Copyright (c) 2023-2024 Cicadus

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```