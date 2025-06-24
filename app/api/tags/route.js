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

// GET - Retrieve user's tags
export async function GET(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    
    const search = searchParams.get('search');
    const limit = parseInt(searchParams.get('limit')) || 100;

    let query = supabase
      .from('note_tags')
      .select('*')
      .eq('user_id', user.id)
      .order('usage_count', { ascending: false });

    // Apply search filter
    if (search) {
      query = query.ilike('name', `%${search}%`);
    }

    // Apply limit
    query = query.limit(limit);

    const { data: tags, error } = await query;

    if (error) {
      console.error('Error fetching tags:', error);
      return NextResponse.json({ error: 'Failed to fetch tags' }, { status: 500 });
    }

    return NextResponse.json({ tags: tags || [] });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// POST - Create a new tag
export async function POST(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { name, color = '#6366f1', description } = await request.json();

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Tag name is required' }, { status: 400 });
    }

    // Check if tag already exists for this user
    const { data: existingTag } = await supabase
      .from('note_tags')
      .select('id')
      .eq('user_id', user.id)
      .eq('name', name.trim())
      .single();

    if (existingTag) {
      return NextResponse.json({ error: 'Tag already exists' }, { status: 409 });
    }

    const { data: tag, error } = await supabase
      .from('note_tags')
      .insert({
        user_id: user.id,
        name: name.trim(),
        color,
        description: description?.trim() || null
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating tag:', error);
      return NextResponse.json({ error: 'Failed to create tag' }, { status: 500 });
    }

    return NextResponse.json({ 
      tag,
      message: 'Tag created successfully' 
    }, { status: 201 });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// PUT - Update an existing tag
export async function PUT(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { id, name, color, description } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Tag ID is required' }, { status: 400 });
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name.trim();
    if (color !== undefined) updateData.color = color;
    if (description !== undefined) updateData.description = description?.trim() || null;

    const { data: tag, error } = await supabase
      .from('note_tags')
      .update(updateData)
      .eq('id', id)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error) {
      console.error('Error updating tag:', error);
      return NextResponse.json({ error: 'Failed to update tag' }, { status: 500 });
    }

    if (!tag) {
      return NextResponse.json({ error: 'Tag not found or unauthorized' }, { status: 404 });
    }

    return NextResponse.json({ 
      tag,
      message: 'Tag updated successfully' 
    });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
}

// DELETE - Delete a tag
export async function DELETE(request) {
  try {
    const { user, supabase } = await getAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Tag ID is required' }, { status: 400 });
    }

    // Check if tag is being used in any notes
    const { data: notesUsingTag, error: checkError } = await supabase
      .from('notes')
      .select('id')
      .eq('user_id', user.id)
      .contains('tags', [id]);

    if (checkError) {
      console.error('Error checking tag usage:', checkError);
    }

    const { error } = await supabase
      .from('note_tags')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error deleting tag:', error);
      return NextResponse.json({ error: 'Failed to delete tag' }, { status: 500 });
    }

    return NextResponse.json({ 
      message: 'Tag deleted successfully',
      affectedNotes: notesUsingTag?.length || 0
    });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
} 