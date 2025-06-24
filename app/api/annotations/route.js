import { NextResponse } from "next/server";
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';

// Helper function to get authenticated user
async function getAuthenticatedUser() {
  const cookieStore = cookies();
  const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
  const { data: { user }, error } = await supabase.auth.getUser();
  
  if (error || !user) {
    throw new Error('Authentication required');
  }
  
  return { user, supabase };
}

// GET - Retrieve annotations for a paper or user
export async function GET(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    
    const paperId = searchParams.get('paperId');
    const annotationType = searchParams.get('type');
    const limit = parseInt(searchParams.get('limit')) || 100;
    const offset = parseInt(searchParams.get('offset')) || 0;

    let query = supabase
      .from('paper_annotations')
      .select(`
        *,
        notes:note_id (id, title, content)
      `)
      .eq('user_id', user.id);

    // Filter by paper if specified
    if (paperId) {
      query = query.eq('paper_id', paperId);
    }

    // Filter by annotation type
    if (annotationType && annotationType !== 'all') {
      query = query.eq('annotation_type', annotationType);
    }

    // Apply pagination and sorting
    query = query
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    const { data: annotations, error } = await query;

    if (error) {
      console.error('Error fetching annotations:', error);
      return NextResponse.json({ error: 'Failed to fetch annotations' }, { status: 500 });
    }

    return NextResponse.json({ 
      annotations: annotations || [],
      total: annotations?.length || 0
    });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// POST - Create a new annotation
export async function POST(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { 
      paper_id,
      annotation_type = 'highlight',
      content,
      page_number,
      position_start,
      position_end,
      selected_text,
      color = '#fbbf24',
      note_id
    } = await request.json();

    if (!paper_id) {
      return NextResponse.json({ error: 'Paper ID is required' }, { status: 400 });
    }

    // Validate annotation type
    const validTypes = ['highlight', 'note', 'bookmark', 'question'];
    if (!validTypes.includes(annotation_type)) {
      return NextResponse.json({ error: 'Invalid annotation type' }, { status: 400 });
    }

    // For note and question types, content is required
    if (['note', 'question'].includes(annotation_type) && !content) {
      return NextResponse.json({ error: 'Content is required for note and question annotations' }, { status: 400 });
    }

    const { data: annotation, error } = await supabase
      .from('paper_annotations')
      .insert({
        user_id: user.id,
        paper_id,
        annotation_type,
        content: content?.trim(),
        page_number,
        position_start,
        position_end,
        selected_text: selected_text?.trim(),
        color,
        note_id
      })
      .select(`
        *,
        notes:note_id (id, title, content)
      `)
      .single();

    if (error) {
      console.error('Error creating annotation:', error);
      return NextResponse.json({ error: 'Failed to create annotation' }, { status: 500 });
    }

    return NextResponse.json({ 
      annotation,
      message: 'Annotation created successfully' 
    }, { status: 201 });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// PUT - Update an existing annotation
export async function PUT(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { 
      id,
      annotation_type,
      content,
      page_number,
      position_start,
      position_end,
      selected_text,
      color,
      note_id
    } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Annotation ID is required' }, { status: 400 });
    }

    const updateData = {};
    if (annotation_type !== undefined) updateData.annotation_type = annotation_type;
    if (content !== undefined) updateData.content = content?.trim();
    if (page_number !== undefined) updateData.page_number = page_number;
    if (position_start !== undefined) updateData.position_start = position_start;
    if (position_end !== undefined) updateData.position_end = position_end;
    if (selected_text !== undefined) updateData.selected_text = selected_text?.trim();
    if (color !== undefined) updateData.color = color;
    if (note_id !== undefined) updateData.note_id = note_id;

    const { data: annotation, error } = await supabase
      .from('paper_annotations')
      .update(updateData)
      .eq('id', id)
      .eq('user_id', user.id)
      .select(`
        *,
        notes:note_id (id, title, content)
      `)
      .single();

    if (error) {
      console.error('Error updating annotation:', error);
      return NextResponse.json({ error: 'Failed to update annotation' }, { status: 500 });
    }

    if (!annotation) {
      return NextResponse.json({ error: 'Annotation not found or unauthorized' }, { status: 404 });
    }

    return NextResponse.json({ 
      annotation,
      message: 'Annotation updated successfully' 
    });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// DELETE - Delete an annotation
export async function DELETE(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Annotation ID is required' }, { status: 400 });
    }

    const { error } = await supabase
      .from('paper_annotations')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error deleting annotation:', error);
      return NextResponse.json({ error: 'Failed to delete annotation' }, { status: 500 });
    }

    return NextResponse.json({ message: 'Annotation deleted successfully' });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
} 