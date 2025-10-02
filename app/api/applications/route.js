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

    // Get applications for the user
    const { data: applications, error: applicationsError } = await supabase
      .from('applications')
      .select(`
        *,
        micro_tasks(
          id,
          title,
          description,
          duration_hours,
          is_paid,
          status,
          labs(name, department)
        )
      `)
      .eq('applicant_user_id', userId)
      .order('created_at', { ascending: false });

    if (applicationsError) {
      return NextResponse.json({ error: applicationsError.message }, { status: 500 });
    }

    return NextResponse.json({ applications });

  } catch (error) {
    console.error('Error fetching applications:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { userId, taskId, coldEmailTemplate } = body;

    if (!userId || !taskId) {
      return NextResponse.json({ error: 'User ID and Task ID required' }, { status: 400 });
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
      return NextResponse.json({ error: 'Only students can apply to tasks' }, { status: 403 });
    }

    if (!profile.is_domain_verified) {
      return NextResponse.json({ error: 'Domain verification required' }, { status: 403 });
    }

    // Verify task exists and is open
    const { data: task, error: taskError } = await supabase
      .from('micro_tasks')
      .select('id, status')
      .eq('id', taskId)
      .single();

    if (taskError || !task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    if (task.status !== 'open') {
      return NextResponse.json({ error: 'Task is not open for applications' }, { status: 400 });
    }

    // Check if user already applied
    const { data: existingApplication, error: existingError } = await supabase
      .from('applications')
      .select('id')
      .eq('task_id', taskId)
      .eq('applicant_user_id', userId)
      .single();

    if (existingError && existingError.code !== 'PGRST116') {
      return NextResponse.json({ error: existingError.message }, { status: 500 });
    }

    if (existingApplication) {
      return NextResponse.json({ error: 'You have already applied to this task' }, { status: 400 });
    }

    // Create application
    const { data: application, error: applicationError } = await supabase
      .from('applications')
      .insert({
        task_id: taskId,
        applicant_user_id: userId,
        cold_email_template: coldEmailTemplate || null
      })
      .select(`
        *,
        micro_tasks(
          id,
          title,
          description,
          duration_hours,
          is_paid,
          labs(name, department)
        )
      `)
      .single();

    if (applicationError) {
      return NextResponse.json({ error: applicationError.message }, { status: 500 });
    }

    return NextResponse.json({ application });

  } catch (error) {
    console.error('Error creating application:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

