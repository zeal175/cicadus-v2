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

    // Get user profile with related data
    const { data: profile, error: profileError } = await supabase
      .from('profiles_ext')
      .select(`
        *,
        student_skills(skill_id, level, taxonomy_skills(slug, name)),
        student_topics(topic_id, interest_level, taxonomy_topics(slug, name)),
        student_availability(weekly_hours, timeslots)
      `)
      .eq('user_id', userId)
      .single();

    if (profileError) {
      return NextResponse.json({ error: profileError.message }, { status: 500 });
    }

    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    return NextResponse.json({ profile });
  } catch (error) {
    console.error('Error fetching profile:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const { userId, role, displayName, department, orcid, timezone, gpaRedacted } = body;

    if (!userId) {
      return NextResponse.json({ error: 'User ID required' }, { status: 400 });
    }

    // Get user email to check domain verification
    const { data: user, error: userError } = await supabase.auth.admin.getUserById(userId);
    if (userError) {
      return NextResponse.json({ error: userError.message }, { status: 500 });
    }

    const email = user.user?.email || '';
    const isDomainVerified = email.endsWith('@ubc.ca');

    // Upsert profile
    const { data: profile, error: profileError } = await supabase
      .from('profiles_ext')
      .upsert({
        user_id: userId,
        role,
        is_domain_verified: isDomainVerified,
        display_name: displayName,
        department,
        orcid: role === 'pi' ? orcid : null,
        timezone: timezone || 'America/Vancouver',
        gpa_redacted: gpaRedacted !== undefined ? gpaRedacted : true,
        updated_at: new Date().toISOString()
      })
      .select()
      .single();

    if (profileError) {
      return NextResponse.json({ error: profileError.message }, { status: 500 });
    }

    return NextResponse.json({ profile });
  } catch (error) {
    console.error('Error updating profile:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

