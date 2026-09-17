import { NextResponse } from "next/server";
import { requireAuth } from '@/lib/authGuard';
import { summarizeAndDetectPaperConflicts } from '@/lib/paperIngestionWorkflow';

// GET - Retrieve user's saved papers (notes feature removed)
export async function GET(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    
    // Fetch saved papers (notes feature removed, so no need to fetch notes)
    const { data: papers, error: papersError } = await supabase
      .from('saved_papers')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1000); // Add limit to prevent timeout on large datasets

    if (papersError) {
      console.error('Error fetching saved papers:', papersError);
      return NextResponse.json({ error: 'Failed to fetch saved papers' }, { status: 500 });
    }

    // Return papers without notes (notes feature was removed)
    return NextResponse.json({ papers: papers || [] });
  } catch (error) {
    const { handleApiError } = await import('@/lib/apiErrorHandler');
    return handleApiError(error, 'saved-papers-get');
  }
}

// POST - Save a new paper
export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const { name, description, citation_tree, root_paper_id, job_id } = await request.json();

    if (!name || !citation_tree) {
      return NextResponse.json({ error: 'Name and citation_tree are required' }, { status: 400 });
    }

    // Build insert object with only fields that exist in the schema
    const insertData = {
      user_id: user.id,
      name,
      description: description || null,
      citation_tree,
      root_paper_id: root_paper_id || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    // Only include job_id if it's explicitly provided (column may not exist in all schemas)
    if (job_id !== undefined && job_id !== null) {
      insertData.job_id = job_id;
    }

    const { data, error } = await supabase
      .from('saved_papers')
      .insert(insertData)
      .select()
      .single();

    if (error) {
      console.error('Error saving paper:', error);
      return NextResponse.json({ error: 'Failed to save paper' }, { status: 500 });
    }

    // Trigger background summarization and content extraction (async, don't wait)
    if (data.citation_tree) {
      try {
        import('@/lib/paperContentService')
          .then(({ extractContentFromCitationTree }) =>
            extractContentFromCitationTree(data.id, data.citation_tree, user.id)
          )
          .catch(err => console.error('Error extracting content:', err))
          .then(() => summarizeAndDetectPaperConflicts({
            savedPaperId: data.id,
            citationTree: data.citation_tree,
            userId: user.id,
          }))
          .catch(err => console.error('Error enriching paper:', err));
      } catch (err) {
        console.error('Error in background processing:', err);
        // Don't fail the request if background processing fails
      }
    }

    return NextResponse.json({ paper: data, message: 'Paper saved successfully' });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
}

// PUT - Update an existing saved paper
export async function PUT(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const { id, name, description, citation_tree, root_paper_id, job_id } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Paper ID is required' }, { status: 400 });
    }

    // Build update object with only provided fields
    const updateData = {
      updated_at: new Date().toISOString()
    };

    if (name !== undefined) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (citation_tree !== undefined) updateData.citation_tree = citation_tree;
    if (root_paper_id !== undefined) updateData.root_paper_id = root_paper_id;
    // Only include job_id if it's provided (column may not exist in all schemas)
    if (job_id !== undefined && job_id !== null) {
      updateData.job_id = job_id;
    }

    const { data, error } = await supabase
      .from('saved_papers')
      .update(updateData)
      .eq('id', id)
      .eq('user_id', user.id) // Ensure user owns this paper
      .select()
      .single();

    if (error) {
      console.error('Error updating paper:', error);
      return NextResponse.json({ error: 'Failed to update paper' }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Paper not found or unauthorized' }, { status: 404 });
    }

    return NextResponse.json({ paper: data, message: 'Paper updated successfully' });
  } catch (error) {
    const { handleApiError } = await import('@/lib/apiErrorHandler');
    return handleApiError(error, 'saved-papers-put');
  }
}

// DELETE - Delete a saved paper
export async function DELETE(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Paper ID is required' }, { status: 400 });
    }

    const { error } = await supabase
      .from('saved_papers')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id); // Ensure user owns this paper

    if (error) {
      console.error('Error deleting paper:', error);
      return NextResponse.json({ error: 'Failed to delete paper' }, { status: 500 });
    }

    return NextResponse.json({ message: 'Paper deleted successfully' });
  } catch (error) {
    const { handleApiError } = await import('@/lib/apiErrorHandler');
    return handleApiError(error, 'saved-papers-delete');
  }
} 