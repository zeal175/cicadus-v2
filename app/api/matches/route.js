import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { rulesMatcher } from '../../../lib/matching/rulesMatcher.js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const entityType = searchParams.get('entityType') || 'task'; // 'task' or 'lab'
    
    if (!userId) {
      return NextResponse.json({ error: 'User ID required' }, { status: 400 });
    }

    // Verify user is a student
    const { data: profile, error: profileError } = await supabase
      .from('profiles_ext')
      .select('role, is_domain_verified')
      .eq('user_id', userId)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    if (profile.role !== 'student') {
      return NextResponse.json({ error: 'Only students can view matches' }, { status: 403 });
    }

    if (!profile.is_domain_verified) {
      return NextResponse.json({ error: 'Domain verification required' }, { status: 403 });
    }

    // Get matches based on entity type
    let matches;
    if (entityType === 'task') {
      matches = await rulesMatcher.matchStudentToTasks(userId);
    } else if (entityType === 'lab') {
      matches = await rulesMatcher.matchStudentToLabs(userId);
    } else {
      return NextResponse.json({ error: 'Invalid entity type' }, { status: 400 });
    }

    return NextResponse.json({ matches });

  } catch (error) {
    console.error('Error fetching matches:', error);
    return NextResponse.json({ 
      error: 'Failed to fetch matches',
      details: error.message 
    }, { status: 500 });
  }
}

