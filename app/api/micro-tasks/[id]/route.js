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

    // Verify user is domain verified
    const { data: profile, error: profileError } = await supabase
      .from('profiles_ext')
      .select('is_domain_verified')
      .eq('user_id', userId)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    if (!profile.is_domain_verified) {
      return NextResponse.json({ error: 'Domain verification required' }, { status: 403 });
    }

    // Get task with lab info and taxonomy details
    const { data: task, error: taskError } = await supabase
      .from('micro_tasks')
      .select(`
        *,
        labs(name, department, website, owner_user_id, description),
        applications!inner(
          id,
          status,
          created_at,
          profiles_ext(display_name, department)
        )
      `)
      .eq('id', id)
      .single();

    if (taskError) {
      return NextResponse.json({ error: taskError.message }, { status: 500 });
    }

    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    // Get taxonomy details for topics and skills
    const topicIds = task.topics || [];
    const skillIds = task.skills || [];

    let topics = [];
    let skills = [];

    if (topicIds.length > 0) {
      const { data: topicData } = await supabase
        .from('taxonomy_topics')
        .select('id, name, slug')
        .in('id', topicIds);
      topics = topicData || [];
    }

    if (skillIds.length > 0) {
      const { data: skillData } = await supabase
        .from('taxonomy_skills')
        .select('id, name, slug')
        .in('id', skillIds);
      skills = skillData || [];
    }

    return NextResponse.json({ 
      task: {
        ...task,
        topics,
        skills
      }
    });

  } catch (error) {
    console.error('Error fetching micro-task:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

