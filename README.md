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

## Getting Started

### Prerequisites

- Node.js 18+ 
- npm or yarn
- Supabase account

### Environment Variables

Create a `.env.local` file in the root directory with the following variables:

```bash
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key

# Site Configuration
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# Additional API Keys (if needed)
GOOGLE_API_KEY=your_google_api_key
OPENAI_API_KEY=your_openai_api_key

# Gemini (recommended for citation graph: PDF “reading notes” + root paper insight)
# Without this, citation processing still runs; the root snapshot falls back to citation-based text.
GEMINI_API_KEY=your_gemini_api_key
```

### Local Development

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd cicadus-v2
   ```

2. **Install dependencies:**
   ```bash
   npm install --legacy-peer-deps
   ```

3. **Set up environment variables:**
   - Copy `.env.example` to `.env.local`
   - Fill in your Supabase credentials and other required variables

4. **Run database migrations:**
   ```bash
   # Apply Supabase migrations if needed
   npx supabase db push
   ```

5. **Start the development server:**
   ```bash
   npm run dev
   ```

6. **Open your browser:**
   Navigate to [http://localhost:3000](http://localhost:3000)

## Deployment to Vercel

### 1. Prepare for Deployment

Ensure your application is ready for production:

```bash
# Test production build locally
npm run build
npm run start
```

### 2. Deploy to Vercel

#### Option A: Vercel CLI (Recommended)

1. **Install Vercel CLI:**
   ```bash
   npm i -g vercel
   ```

2. **Login to Vercel:**
   ```bash
   vercel login
   ```

3. **Deploy:**
   ```bash
   vercel --prod
   ```

#### Option B: GitHub Integration

1. **Push code to GitHub:**
   ```bash
   git add .
   git commit -m "Ready for deployment"
   git push origin main
   ```

2. **Connect to Vercel:**
   - Go to [vercel.com](https://vercel.com)
   - Click "New Project"
   - Import your GitHub repository
   - Configure environment variables
   - Deploy

### 3. Configure Environment Variables in Vercel

In your Vercel dashboard, add these environment variables:

```bash
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
NEXT_PUBLIC_SITE_URL=https://your-app.vercel.app
```

**Important:** 
- Replace `your-app.vercel.app` with your actual Vercel domain
- Ensure `NEXT_PUBLIC_SITE_URL` uses `https://` for production

### 4. Configure Supabase for Production

1. **Update Supabase Auth Settings:**
   - Go to your Supabase dashboard
   - Navigate to Authentication → Settings
   - Add your Vercel domain to "Site URL"
   - Add your Vercel domain to "Redirect URLs"

2. **Example URLs to add:**
   ```
   Site URL: https://your-app.vercel.app
   Redirect URLs: 
   - https://your-app.vercel.app/auth/callback
   - https://your-app.vercel.app
   ```

### 5. Verify Deployment

After deployment:

1. **Check the application loads properly**
2. **Test authentication (login/logout)**
3. **Verify API routes work correctly**
4. **Test the citation graph functionality**
5. **Check the console for any errors**

## Troubleshooting Deployment Issues

### Common Issues and Solutions

1. **Authentication not working:**
   - Verify `NEXT_PUBLIC_SITE_URL` is set correctly
   - Check Supabase redirect URLs
   - Ensure all environment variables are set in Vercel

2. **API routes returning localhost URLs:**
   - Ensure the router API is using the dynamic URL helper
   - Check that `NEXT_PUBLIC_SITE_URL` is set in production

3. **Build failures:**
   - Check that all dependencies are properly installed
   - Verify TypeScript/ESLint errors are resolved
   - Ensure environment variables are available during build

4. **Database connection issues:**
   - Verify Supabase credentials are correct
   - Check network connectivity to Supabase
   - Ensure database migrations are applied

### Debugging in Production

Enable detailed logging by checking Vercel Function logs:

1. Go to your Vercel dashboard
2. Click on your project
3. Navigate to "Functions" tab
4. Click on specific function to see logs

## Technology Stack

- **Frontend**: Next.js 14, React, Tailwind CSS
- **Backend**: Next.js API Routes
- **Database**: Supabase (PostgreSQL)
- **Authentication**: Supabase Auth
- **Deployment**: Vercel
- **UI Components**: Radix UI, Shadcn/ui

## Project Structure

```
cicadus-v2/
├── app/                    # Next.js app directory
│   ├── api/               # API routes
│   ├── auth/              # Authentication pages
│   └── ...                # Other pages
├── components/            # React components
├── contexts/              # React contexts
├── lib/                   # Utility libraries
├── styles/                # CSS styles
└── public/                # Static assets
```

## Local development (auth & debug ingest)

- **One origin only:** Supabase session cookies are scoped to the host you use. Prefer **`http://localhost:3000`** consistently (bookmark it). If you open **`http://127.0.0.1:3000`**, that is a different site — you will appear logged out. Dev CORS allows both; cookies still do not cross between them.
- **Optional NDJSON / agent ingest:** `lib/debugIngest.js` is env-gated. Hardcoded ingest `fetch` lines were removed from job processing. To enable, set `LOCAL_DEBUG_INGEST=true` and optionally `LOCAL_DEBUG_INGEST_URL`, then use `debugIngest({ ... })` where needed.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

[Add your license information here]

---

For additional help with deployment or development, please check the documentation or create an issue.