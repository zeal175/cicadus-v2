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

// GET - Retrieve user's notes with filtering and search
export async function GET(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    
    // Query parameters for filtering
    const noteType = searchParams.get('type');
    const paperId = searchParams.get('paperId');
    const savedPaperId = searchParams.get('savedPaperId');
    const projectId = searchParams.get('projectId');
    const tags = searchParams.get('tags')?.split(',');
    const search = searchParams.get('search');
    const isResearchNote = searchParams.get('isResearchNote');
    const limit = parseInt(searchParams.get('limit')) || 50;
    const offset = parseInt(searchParams.get('offset')) || 0;
    const sortBy = searchParams.get('sortBy') || 'created_at';
    const sortOrder = searchParams.get('sortOrder') || 'desc';

    console.log('📝 Notes API called with params:', {
      noteType, paperId, savedPaperId, projectId, tags, search, isResearchNote, limit, offset
    });

    // Start with a simple query first to test
    let query = supabase
      .from('notes')
      .select('*')
      .eq('user_id', user.id);

    // Apply basic filters
    if (noteType && noteType !== 'all') {
      query = query.eq('note_type', noteType);
    }

    if (paperId) {
      query = query.eq('paper_id', paperId);
    }

    if (savedPaperId) {
      query = query.eq('saved_paper_id', savedPaperId);
    }

    // Skip the is_research_note filter for now if it's causing issues
    // if (isResearchNote) {
    //   try {
    //     query = query.eq('is_research_note', isResearchNote === 'true');
    //   } catch (error) {
    //     console.warn('is_research_note column may not exist yet:', error);
    //   }
    // }

    if (projectId) {
      // Join with project_papers to filter by project
      query = query.in('paper_id', 
        supabase
          .from('project_papers')
          .select('paper_id')
          .eq('project_id', projectId)
          .eq('user_id', user.id)
      );
    }

    if (tags && tags.length > 0) {
      query = query.overlaps('tags', tags);
    }

    if (search) {
      query = query.or(`title.ilike.%${search}%,content.ilike.%${search}%`);
    }

    // Apply sorting and pagination
    query = query
      .order(sortBy, { ascending: sortOrder === 'asc' })
      .range(offset, offset + limit - 1);

    console.log('🔍 Executing simplified notes query...');
    const { data: notes, error } = await query;

    if (error) {
      console.error('❌ Error fetching notes:', error);
      return NextResponse.json({ error: 'Failed to fetch notes', details: error.message }, { status: 500 });
    }

    console.log('✅ Notes fetched successfully:', notes?.length || 0, 'notes found');
    console.log('📄 Sample note data:', notes?.[0] || 'No notes to sample');

    // Get total count for pagination
    let countQuery = supabase
      .from('notes')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id);

    if (noteType && noteType !== 'all') {
      countQuery = countQuery.eq('note_type', noteType);
    }

    const { count, error: countError } = await countQuery;

    return NextResponse.json({ 
      notes: notes || [],
      pagination: {
        total: count || 0,
        limit,
        offset,
        hasMore: (offset + limit) < (count || 0)
      }
    });
  } catch (error) {
    console.error('❌ Auth error in notes API:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// POST - Create a new note
export async function POST(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { 
      title, 
      content, 
      note_type = 'general',
      paper_id,
      saved_paper_id,
      conversation_id,
      tags = [],
      color = '#6366f1',
      is_favorite = false,
      is_research_note = false
    } = await request.json();

    if (!title || !content) {
      return NextResponse.json({ error: 'Title and content are required' }, { status: 400 });
    }

    // Validate note_type
    const validTypes = ['general', 'paper', 'citation', 'idea', 'todo'];
    if (!validTypes.includes(note_type)) {
      return NextResponse.json({ error: 'Invalid note type' }, { status: 400 });
    }

    // Create note data without is_research_note initially
    const noteData = {
      user_id: user.id,
      title: title.trim(),
      content: content.trim(),
      note_type,
      paper_id,
      saved_paper_id,
      conversation_id,
      tags,
      color,
      is_favorite
    };

    let createdNote = null;

    // Try to include is_research_note, but handle if column doesn't exist
    try {
      const { data: note, error } = await supabase
        .from('notes')
        .insert({
          ...noteData,
          is_research_note
        })
        .select(`
          *,
          saved_papers:saved_paper_id (id, name),
          conversations:conversation_id (id, title)
        `)
        .single();

      if (error) {
        // If error mentions is_research_note column, try without it
        if (error.message.includes('is_research_note')) {
          console.log('is_research_note column not found, creating note without it');
          const { data: noteWithoutFlag, error: retryError } = await supabase
            .from('notes')
            .insert(noteData)
            .select(`
              *,
              saved_papers:saved_paper_id (id, name),
              conversations:conversation_id (id, title)
            `)
            .single();

          if (retryError) {
            console.error('Error creating note (retry):', retryError);
            return NextResponse.json({ error: 'Failed to create note' }, { status: 500 });
          }

          createdNote = noteWithoutFlag;
        } else {
          console.error('Error creating note:', error);
          return NextResponse.json({ error: 'Failed to create note' }, { status: 500 });
        }
      } else {
        createdNote = note;
      }
    } catch (dbError) {
      console.error('Database error creating note:', dbError);
      return NextResponse.json({ error: 'Failed to create note' }, { status: 500 });
    }

    // Create any new tags
    if (tags.length > 0) {
      const { error: tagError } = await supabase
        .from('note_tags')
        .upsert(
          tags.map(tag => ({
            user_id: user.id,
            name: tag.trim(),
            color: color
          })),
          { 
            onConflict: 'user_id,name',
            ignoreDuplicates: true 
          }
        );

      if (tagError) {
        console.error('Error creating tags:', tagError);
        // Don't fail the note creation if tags fail
      }
    }

    return NextResponse.json(createdNote);

  } catch (error) {
    console.error('❌ Auth error in notes API:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// PUT - Update an existing note
export async function PUT(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { 
      id,
      title, 
      content, 
      note_type,
      paper_id,
      saved_paper_id,
      conversation_id,
      tags,
      color,
      is_favorite,
      is_research_note
    } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Note ID is required' }, { status: 400 });
    }

    // Create update data without is_research_note initially
    const updateData = {};
    if (title !== undefined) updateData.title = title.trim();
    if (content !== undefined) updateData.content = content.trim();
    if (note_type !== undefined) updateData.note_type = note_type;
    if (paper_id !== undefined) updateData.paper_id = paper_id;
    if (saved_paper_id !== undefined) updateData.saved_paper_id = saved_paper_id;
    if (conversation_id !== undefined) updateData.conversation_id = conversation_id;
    if (tags !== undefined) updateData.tags = tags;
    if (color !== undefined) updateData.color = color;
    if (is_favorite !== undefined) updateData.is_favorite = is_favorite;

    let updatedNote = null;

    // Try to include is_research_note, but handle if column doesn't exist
    try {
      const updateDataWithFlag = { ...updateData };
      if (is_research_note !== undefined) updateDataWithFlag.is_research_note = is_research_note;

      const { data: note, error } = await supabase
        .from('notes')
        .update(updateDataWithFlag)
        .eq('id', id)
        .eq('user_id', user.id)
        .select(`
          *,
          saved_papers:saved_paper_id (id, name),
          conversations:conversation_id (id, title)
        `)
        .single();

      if (error) {
        // If error mentions is_research_note column, try without it
        if (error.message.includes('is_research_note')) {
          console.log('is_research_note column not found, updating note without it');
          const { data: noteWithoutFlag, error: retryError } = await supabase
            .from('notes')
            .update(updateData)
            .eq('id', id)
            .eq('user_id', user.id)
            .select(`
              *,
              saved_papers:saved_paper_id (id, name),
              conversations:conversation_id (id, title)
            `)
            .single();

          if (retryError) {
            console.error('Error updating note (retry):', retryError);
            return NextResponse.json({ error: 'Failed to update note' }, { status: 500 });
          }

          updatedNote = noteWithoutFlag;
        } else {
          console.error('Error updating note:', error);
          return NextResponse.json({ error: 'Failed to update note' }, { status: 500 });
        }
      } else {
        updatedNote = note;
      }
    } catch (dbError) {
      console.error('Database error updating note:', dbError);
      return NextResponse.json({ error: 'Failed to update note' }, { status: 500 });
    }

    if (!updatedNote) {
      return NextResponse.json({ error: 'Note not found or unauthorized' }, { status: 404 });
    }

    // Update tags if provided
    if (tags !== undefined && tags.length > 0) {
      const { error: tagError } = await supabase
        .from('note_tags')
        .upsert(
          tags.map(tag => ({
            user_id: user.id,
            name: tag.trim(),
            color: color || '#6366f1'
          })),
          { 
            onConflict: 'user_id,name',
            ignoreDuplicates: true 
          }
        );

      if (tagError) {
        console.warn('Error updating tags:', tagError);
      }
    }

    return NextResponse.json(updatedNote);
  } catch (error) {
    console.error('❌ Auth error in notes API:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// DELETE - Delete a note
export async function DELETE(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Note ID is required' }, { status: 400 });
    }

    const { error } = await supabase
      .from('notes')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error deleting note:', error);
      return NextResponse.json({ error: 'Failed to delete note' }, { status: 500 });
    }

    return NextResponse.json({ message: 'Note deleted successfully' });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
} 