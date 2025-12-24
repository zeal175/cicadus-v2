import { NextResponse } from "next/server";
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { retrieveRelevantPapers, buildRAGContext, generateZenModeResponse } from '@/lib/zenModeRAGService';

// Helper function to get authenticated user
async function getAuthenticatedUser() {
  const cookieStore = await cookies();
  const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
  const { data: { user }, error } = await supabase.auth.getUser();
  
  if (error || !user) {
    throw new Error('Authentication required');
  }
  
  return { user, supabase };
}

// POST - Handle Zen mode query
export async function POST(request, { params }) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { projectId } = await params;
    const { query, conversationHistory } = await request.json();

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
    const relevantPapers = await retrieveRelevantPapers(projectId, query, 10);

    if (relevantPapers.length === 0) {
      return NextResponse.json({
        answer: "I don't have any papers in this knowledge base that are relevant to your query. Please add papers to the project first.",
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
    console.error('Error in Zen mode query:', error);
    return NextResponse.json({ 
      error: error.message || 'Failed to process Zen mode query',
      answer: "I'm having trouble processing your query right now. Please try again."
    }, { status: 500 });
  }
}


