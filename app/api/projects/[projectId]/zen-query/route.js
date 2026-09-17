import { NextResponse } from "next/server";
import { requireAuth } from '@/lib/authGuard';
import { retrieveRelevantPapers, buildRAGContext, generateZenModeResponse } from '@/lib/zenModeRAGService';
import { handleApiError } from '@/lib/apiErrorHandler';

// POST - Handle Zen mode query
export async function POST(request, { params }) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const { projectId } = await params;
    const { query, conversationHistory, selectedPaperIds } = await request.json();

    if (!query || query.trim().length === 0) {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 });
    }

    // Verify project exists and belongs to user
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single();

    if (projectError || !project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    if (!project.zen_mode_enabled) {
      return NextResponse.json({ error: 'Zen mode is not enabled for this project' }, { status: 400 });
    }

    console.log(`🧘 Zen mode query for project ${projectId}: "${query}"`);

    // Step 1: Retrieve relevant papers
    const selectedIds = Array.isArray(selectedPaperIds)
      ? selectedPaperIds.filter((id) => typeof id === 'string' && id.length > 0)
      : [];

    if (selectedIds.length === 0) {
      return NextResponse.json({
        answer: "Select one or more papers in the Logos canvas first. I can only answer from the papers you explicitly selected.",
        citations: [],
        mode: 'zen',
        papersUsed: []
      });
    }

    const relevantPapers = await retrieveRelevantPapers(projectId, query, 10, selectedIds);

    if (relevantPapers.length === 0) {
      return NextResponse.json({
        answer: "I don't have information about this in the selected papers. Select different papers or add sources that cover this question.",
        citations: [],
        mode: 'zen',
        papersUsed: []
      });
    }

    // Step 2: Build RAG context (with PDF download and extraction if needed)
    const context = await buildRAGContext(relevantPapers, query, user.id);

    // Step 3: Generate response with literature review structure
    const response = await generateZenModeResponse(
      query,
      context,
      projectId,
      conversationHistory || [],
      relevantPapers
    );

    // Map citations to actual papers
    const papersUsed = response.citations
      .map(citationIdx => relevantPapers[citationIdx - 1])
      .filter(p => p !== undefined)
      .map(p => ({
        id: p.savedPaperId,
        title: p.title,
        relevanceScore: p.relevanceScore
      }));

    // Log papers used in final content
    console.log(`📚 Papers used in final response (${papersUsed.length} papers):`);
    papersUsed.forEach((paper, idx) => {
      console.log(`  ${idx + 1}. [Paper ${response.citations[idx]}] ${paper.title} (relevance: ${paper.relevanceScore})`);
    });

    return NextResponse.json({
      ...response,
      papersUsed,
      projectId,
      projectName: project.name
    });

  } catch (error) {
    return handleApiError(error, 'zen-query')
  }
}


