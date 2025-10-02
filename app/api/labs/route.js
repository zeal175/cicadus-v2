import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    
    if (!userId) {
      return NextResponse.json({ error: 'User ID required' }, { status: 400 });
    }

    // Get labs for the user
    const { data: labs, error: labsError } = await supabase
      .from('labs')
      .select(`
        *,
        lab_topics(topic_id, confidence, taxonomy_topics(slug, name)),
        lab_publications(id, title, year, doi, topics)
      `)
      .eq('owner_user_id', userId)
      .order('created_at', { ascending: false });

    if (labsError) {
      return NextResponse.json({ error: labsError.message }, { status: 500 });
    }

    return NextResponse.json({ labs });
  } catch (error) {
    console.error('Error fetching labs:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { userId, name, department, website, orcidPrimary, description } = body;

    if (!userId || !name) {
      return NextResponse.json({ error: 'User ID and lab name required' }, { status: 400 });
    }

    // Verify user is a PI
    const { data: profile, error: profileError } = await supabase
      .from('profiles_ext')
      .select('role, is_domain_verified')
      .eq('user_id', userId)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    if (profile.role !== 'pi') {
      return NextResponse.json({ error: 'Only PIs can create labs' }, { status: 403 });
    }

    if (!profile.is_domain_verified) {
      return NextResponse.json({ error: 'Domain verification required' }, { status: 403 });
    }

    // Create lab
    const { data: lab, error: labError } = await supabase
      .from('labs')
      .insert({
        owner_user_id: userId,
        name,
        department,
        website,
        orcid_primary: orcidPrimary,
        description
      })
      .select()
      .single();

    if (labError) {
      return NextResponse.json({ error: labError.message }, { status: 500 });
    }

    return NextResponse.json({ lab });
  } catch (error) {
    console.error('Error creating lab:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

