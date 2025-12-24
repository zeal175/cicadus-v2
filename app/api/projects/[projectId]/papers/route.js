import { NextResponse } from "next/server";
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import { generatePaperSummary } from '@/lib/paperSummarizationService';
import { extractContentFromCitationTree } from '@/lib/paperContentService';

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

// POST - Add paper to project
export async function POST(request, { params }) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { projectId } = await params;
    const { savedPaperId, relevanceScore } = await request.json();

    if (!savedPaperId) {
      return NextResponse.json({ error: 'savedPaperId is required' }, { status: 400 });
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

    // Verify saved paper exists and belongs to user
    const { data: savedPaper, error: paperError } = await supabase
      .from('saved_papers')
      .select('*')
      .eq('id', savedPaperId)
      .eq('user_id', user.id)
      .single();

    if (paperError || !savedPaper) {
      return NextResponse.json({ error: 'Saved paper not found' }, { status: 404 });
    }

    // Check if paper is already in project
    const { data: existing, error: checkError } = await supabase
      .from('project_papers')
      .select('id')
      .eq('project_id', projectId)
      .eq('saved_paper_id', savedPaperId)
      .single();

    if (existing) {
      return NextResponse.json({ error: 'Paper is already in this project' }, { status: 400 });
    }

    // Add paper to project
    const { data, error } = await supabase
      .from('project_papers')
      .insert({
        project_id: projectId,
        saved_paper_id: savedPaperId,
        user_id: user.id,
        relevance_score: relevanceScore || 3,
        added_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) {
      console.error('Error adding paper to project:', error);
      return NextResponse.json({ error: 'Failed to add paper to project' }, { status: 500 });
    }

    // Generate summary and extract content if auto_summarize is enabled
    if (project.auto_summarize && savedPaper.citation_tree) {
      try {
        // Generate summary (async, don't wait)
        generatePaperSummary(savedPaperId, savedPaper.citation_tree, user.id)
          .catch(err => console.error('Error generating summary:', err));

        // Extract content from citation tree (async, don't wait)
        extractContentFromCitationTree(savedPaperId, savedPaper.citation_tree, user.id)
          .catch(err => console.error('Error extracting content:', err));
      } catch (err) {
        console.error('Error in background processing:', err);
        // Don't fail the request if background processing fails
      }
    }

    return NextResponse.json({ 
      projectPaper: data, 
      message: 'Paper added to project successfully' 
    });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// DELETE - Remove paper from project
export async function DELETE(request, { params }) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { projectId } = await params;
    const { searchParams } = new URL(request.url);
    const savedPaperId = searchParams.get('savedPaperId');

    if (!savedPaperId) {
      return NextResponse.json({ error: 'savedPaperId is required' }, { status: 400 });
    }

    // Verify project exists and belongs to user
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single();

    if (projectError || !project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // Remove paper from project
    const { error } = await supabase
      .from('project_papers')
      .delete()
      .eq('project_id', projectId)
      .eq('saved_paper_id', savedPaperId)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error removing paper from project:', error);
      return NextResponse.json({ error: 'Failed to remove paper from project' }, { status: 500 });
    }

    return NextResponse.json({ message: 'Paper removed from project successfully' });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}


