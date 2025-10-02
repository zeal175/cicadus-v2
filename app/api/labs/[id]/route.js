import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function GET(request, { params }) {
  try {
    const { id } = params;
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json({ error: 'User ID required' }, { status: 400 });
    }

    // Get lab with related data
    const { data: lab, error: labError } = await supabase
      .from('labs')
      .select(`
        *,
        lab_topics(topic_id, confidence, taxonomy_topics(slug, name)),
        lab_publications(id, title, year, doi, abstract, topics, created_at)
      `)
      .eq('id', id)
      .single();

    if (labError) {
      return NextResponse.json({ error: labError.message }, { status: 500 });
    }

    if (!lab) {
      return NextResponse.json({ error: 'Lab not found' }, { status: 404 });
    }

    // Check if user owns the lab
    if (lab.owner_user_id !== userId) {
      return NextResponse.json({ error: 'Not authorized to view this lab' }, { status: 403 });
    }

    return NextResponse.json({ lab });
  } catch (error) {
    console.error('Error fetching lab:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request, { params }) {
  try {
    const { id } = params;
    const body = await request.json();
    const { userId, name, department, website, orcidPrimary, description } = body;

    if (!userId) {
      return NextResponse.json({ error: 'User ID required' }, { status: 400 });
    }

    // Verify lab ownership
    const { data: existingLab, error: labError } = await supabase
      .from('labs')
      .select('owner_user_id')
      .eq('id', id)
      .single();

    if (labError || !existingLab) {
      return NextResponse.json({ error: 'Lab not found' }, { status: 404 });
    }

    if (existingLab.owner_user_id !== userId) {
      return NextResponse.json({ error: 'Not authorized to update this lab' }, { status: 403 });
    }

    // Update lab
    const { data: lab, error: updateError } = await supabase
      .from('labs')
      .update({
        name,
        department,
        website,
        orcid_primary: orcidPrimary,
        description,
        updated_at: new Date().toISOString()
      })
      .eq('id', id)
      .select()
      .single();

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({ lab });
  } catch (error) {
    console.error('Error updating lab:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = params;
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json({ error: 'User ID required' }, { status: 400 });
    }

    // Verify lab ownership
    const { data: existingLab, error: labError } = await supabase
      .from('labs')
      .select('owner_user_id')
      .eq('id', id)
      .single();

    if (labError || !existingLab) {
      return NextResponse.json({ error: 'Lab not found' }, { status: 404 });
    }

    if (existingLab.owner_user_id !== userId) {
      return NextResponse.json({ error: 'Not authorized to delete this lab' }, { status: 403 });
    }

    // Delete lab (cascade will handle related records)
    const { error: deleteError } = await supabase
      .from('labs')
      .delete()
      .eq('id', id);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting lab:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

