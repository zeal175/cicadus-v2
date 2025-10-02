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
    const topic = searchParams.get('topic');
    const skill = searchParams.get('skill');
    const duration = searchParams.get('duration');
    const isPaid = searchParams.get('isPaid');
    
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

    // Build query
    let query = supabase
      .from('micro_tasks')
      .select(`
        *,
        labs(name, department, website, owner_user_id)
      `)
      .eq('status', 'open')
      .order('created_at', { ascending: false });

    // Apply filters
    if (topic) {
      query = query.contains('topics', [parseInt(topic)]);
    }
    if (skill) {
      query = query.contains('skills', [parseInt(skill)]);
    }
    if (duration) {
      const maxDuration = parseInt(duration);
      query = query.lte('duration_hours', maxDuration);
    }
    if (isPaid !== null && isPaid !== undefined) {
      query = query.eq('is_paid', isPaid === 'true');
    }

    const { data: tasks, error: tasksError } = await query;

    if (tasksError) {
      return NextResponse.json({ error: tasksError.message }, { status: 500 });
    }

    return NextResponse.json({ tasks });

  } catch (error) {
    console.error('Error fetching micro-tasks:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { userId, labId, title, description, topics, skills, durationHours, isPaid } = body;

    if (!userId || !labId || !title || !description || !durationHours) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    if (durationHours > 10) {
      return NextResponse.json({ error: 'Duration cannot exceed 10 hours' }, { status: 400 });
    }

    // Verify user is a PI and owns the lab
    const { data: profile, error: profileError } = await supabase
      .from('profiles_ext')
      .select('role, is_domain_verified')
      .eq('user_id', userId)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    if (profile.role !== 'pi') {
      return NextResponse.json({ error: 'Only PIs can create micro-tasks' }, { status: 403 });
    }

    if (!profile.is_domain_verified) {
      return NextResponse.json({ error: 'Domain verification required' }, { status: 403 });
    }

    // Verify lab ownership
    const { data: lab, error: labError } = await supabase
      .from('labs')
      .select('owner_user_id')
      .eq('id', labId)
      .single();

    if (labError || !lab) {
      return NextResponse.json({ error: 'Lab not found' }, { status: 404 });
    }

    if (lab.owner_user_id !== userId) {
      return NextResponse.json({ error: 'Not authorized to create tasks for this lab' }, { status: 403 });
    }

    // Create micro-task
    const { data: task, error: taskError } = await supabase
      .from('micro_tasks')
      .insert({
        lab_id: labId,
        title,
        description,
        topics: topics || [],
        skills: skills || [],
        duration_hours: durationHours,
        is_paid: isPaid || false
      })
      .select(`
        *,
        labs(name, department, website, owner_user_id)
      `)
      .single();

    if (taskError) {
      return NextResponse.json({ error: taskError.message }, { status: 500 });
    }

    return NextResponse.json({ task });

  } catch (error) {
    console.error('Error creating micro-task:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

