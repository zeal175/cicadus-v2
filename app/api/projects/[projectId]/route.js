import { NextResponse } from "next/server";
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';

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

// GET - Get project details with papers
export async function GET(request, { params }) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { projectId } = await params;

    // Get project
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single();

    if (projectError || !project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // Get papers in project
    const { data: projectPapers, error: papersError } = await supabase
      .from('project_papers')
      .select(`
        id,
        saved_paper_id,
        relevance_score,
        added_at,
        saved_papers (
          id,
          name,
          description,
          root_paper_id,
          created_at
        )
      `)
      .eq('project_id', projectId)
      .eq('user_id', user.id)
      .order('added_at', { ascending: false });

    if (papersError) {
      console.error('Error fetching project papers:', papersError);
    }

    return NextResponse.json({
      project: {
        ...project,
        papers: (projectPapers || []).map(pp => ({
          id: pp.id,
          savedPaperId: pp.saved_paper_id,
          relevanceScore: pp.relevance_score,
          addedAt: pp.added_at,
          paper: pp.saved_papers
        }))
      }
    });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// PUT - Update project
export async function PUT(request, { params }) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { projectId } = await params;
    const { name, description, zen_mode_enabled, auto_summarize } = await request.json();

    // Verify project exists and belongs to user
    const { data: existingProject, error: checkError } = await supabase
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single();

    if (checkError || !existingProject) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const updateData = {
      updated_at: new Date().toISOString()
    };

    if (name !== undefined) {
      if (name.trim().length === 0) {
        return NextResponse.json({ error: 'Project name cannot be empty' }, { status: 400 });
      }
      updateData.name = name.trim();
    }

    if (description !== undefined) {
      updateData.description = description;
    }

    if (zen_mode_enabled !== undefined) {
      updateData.zen_mode_enabled = zen_mode_enabled;
    }

    if (auto_summarize !== undefined) {
      updateData.auto_summarize = auto_summarize;
    }

    const { data, error } = await supabase
      .from('projects')
      .update(updateData)
      .eq('id', projectId)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error) {
      console.error('Error updating project:', error);
      return NextResponse.json({ error: 'Failed to update project' }, { status: 500 });
    }

    return NextResponse.json({ project: data, message: 'Project updated successfully' });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// DELETE - Delete project
export async function DELETE(request, { params }) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { projectId } = await params;

    // Verify project exists and belongs to user
    const { data: existingProject, error: checkError } = await supabase
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single();

    if (checkError || !existingProject) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // Delete project (cascade will handle project_papers)
    const { error } = await supabase
      .from('projects')
      .delete()
      .eq('id', projectId)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error deleting project:', error);
      return NextResponse.json({ error: 'Failed to delete project' }, { status: 500 });
    }

    return NextResponse.json({ message: 'Project deleted successfully' });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}


