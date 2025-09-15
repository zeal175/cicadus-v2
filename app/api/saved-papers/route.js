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

// GET - Retrieve user's saved papers with associated notes
export async function GET(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    
    // Fetch saved papers
    const { data: papers, error: papersError } = await supabase
      .from('saved_papers')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (papersError) {
      console.error('Error fetching saved papers:', papersError);
      return NextResponse.json({ error: 'Failed to fetch saved papers' }, { status: 500 });
    }

    // For each paper, fetch associated notes
    const papersWithNotes = await Promise.all(
      (papers || []).map(async (paper) => {
        const { data: notes, error: notesError } = await supabase
          .from('notes')
          .select('*')
          .eq('user_id', user.id)
          .eq('saved_paper_id', paper.id)
          .order('created_at', { ascending: false });

        if (notesError) {
          console.warn('Error fetching notes for paper:', paper.id, notesError);
        }

        return {
          ...paper,
          notes: notes || []
        };
      })
    );

    return NextResponse.json({ papers: papersWithNotes });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// POST - Save a new paper
export async function POST(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { name, description, citation_tree, root_paper_id } = await request.json();

    if (!name || !citation_tree) {
      return NextResponse.json({ error: 'Name and citation_tree are required' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('saved_papers')
      .insert({
        user_id: user.id,
        name,
        description: description || null,
        citation_tree,
        root_paper_id: root_paper_id || null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) {
      console.error('Error saving paper:', error);
      return NextResponse.json({ error: 'Failed to save paper' }, { status: 500 });
    }

    return NextResponse.json({ paper: data, message: 'Paper saved successfully' });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// PUT - Update an existing saved paper
export async function PUT(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { id, name, description, citation_tree, root_paper_id } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Paper ID is required' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('saved_papers')
      .update({
        name,
        description,
        citation_tree,
        root_paper_id,
        updated_at: new Date().toISOString()
      })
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
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// DELETE - Delete a saved paper
export async function DELETE(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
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
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
} 