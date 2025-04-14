import { NextResponse } from 'next/server';
import { buildCitationTree } from '@/lib/paper_search/citationGraph';
import { getSessionPaperByIndexOrTitle } from '@/lib/utils/paperLookup';
import { fetchWithBackoff } from '@/lib/paper_search/semanticCitations';
import { SemanticCitationsByTitle } from '@/lib/paper_search/semanticCitations';
import axios from 'axios';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get('id');
    const title = searchParams.get('title');
    const index = searchParams.get('index');
    const depth = parseInt(searchParams.get('depth') || "2");

    let cleanId = idParam;
    let rootMetadata = null;

    // 1️⃣ Try session cache
    if (!cleanId && (title || index)) {
      const match = await getSessionPaperByIndexOrTitle({ title, index });
      cleanId = match?.id || match?.doi;
      rootMetadata = match || null;
    }

    // 2️⃣ Try Semantic Scholar search fallback
    if (!cleanId && title) {
      console.log("⚠️ Not found in session cache, falling back to Semantic Scholar title search...");
      const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(title)}&fields=paperId,title,abstract,authors,year,url`;
      const searchRes = await fetchWithBackoff(searchUrl);

      const match = searchRes.data?.data?.[0];
      if (match?.paperId) {
        cleanId = match.paperId;
        rootMetadata = match;
        console.log("✅ Fallback paperId resolved from Semantic Scholar:", cleanId);
      }
    }

    // 3️⃣ Validation
    if (!cleanId) {
      return NextResponse.json(
        { error: 'Paper ID could not be resolved from title or index.' },
        { status: 400 }
      );
    }

    // 4️⃣ Cleanup arXiv style ID if needed
    if (cleanId.includes('arXiv:')) cleanId = cleanId.replace(/v\d+$/, '');

    console.log(`📌 Building citation tree for paper ID: ${cleanId}`);

    const citationTree = await buildCitationTree(cleanId, depth, rootMetadata);

    if (!citationTree) {
      return NextResponse.json(
        { error: 'Could not build citation tree for the given paper ID' },
        { status: 404 }
      );
    }

    citationTree.children ||= [];
    citationTree.id ||= cleanId;
    citationTree.title ||= rootMetadata?.title || 'Unknown Paper';
    citationTree.authors ||= rootMetadata?.authors?.map(a => a.name) || [];

    console.log("🌳 Final citation tree structure:", citationTree);

    const response = NextResponse.json({
      tree: citationTree,
      message: "Citation tree is ready. Click 'Show Tree' to view it.",
    });

    response.headers.set('Cache-Control', 'no-store, no-cache');
    response.headers.set('Pragma', 'no-cache');
    response.headers.set('Expires', '0');
    response.headers.set('Surrogate-Control', 'no-store');

    return response;
  } catch (error) {
    console.error('💥 Error in citation tree API:', error);
    return NextResponse.json(
      {
        error: 'Failed to fetch citation data',
        message: error.message,
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
      },
      { status: 500 }
    );
  }
}
