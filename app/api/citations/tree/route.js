import { NextResponse } from 'next/server'
import { buildCitationTree } from '@/lib/paper_search/citationGraph'
import { getSessionPaperByIndexOrTitle } from '@/lib/utils/paperLookup' // new util you’ll write

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get('id');
    const title = searchParams.get('title');
    const index = searchParams.get('index');
    const depth = parseInt(searchParams.get('depth') || "2");

    let cleanId = idParam;

    // 🧠 If no ID but title or index is provided, try to resolve from cache or memory
    if (!cleanId && (title || index)) {
      const match = await getSessionPaperByIndexOrTitle({ title, index });
      cleanId = match?.id || match?.doi;
    }

    if (!cleanId) {
      return NextResponse.json(
        { error: 'Paper ID could not be resolved from title or index.' },
        { status: 400 }
      );
    }

    // Clean arXiv style IDs
    if (cleanId.includes('arXiv:')) cleanId = cleanId.replace(/v\d+$/, '');

    console.log(`Building citation tree for paper ID: ${cleanId}`);

    const citationTree = await buildCitationTree(cleanId, depth);
    if (!citationTree) {
      return NextResponse.json(
        { error: 'Could not build citation tree for the given paper ID' },
        { status: 404 }
      );
    }

    citationTree.children ||= [];
    citationTree.id ||= cleanId;
    citationTree.title ||= 'Unknown Paper';
    citationTree.authors ||= [];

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
    console.error('Error in citation tree API:', error);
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
