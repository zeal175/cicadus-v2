import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { generateColdEmailTemplate, generateGenericColdEmailTemplate } from '../../../lib/templates/coldEmail.js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(request) {
  try {
    const body = await request.json();
    const { taskId, userId } = body;

    if (!taskId) {
      return NextResponse.json({ error: 'Task ID required' }, { status: 400 });
    }

    // Get task with lab info
    const { data: task, error: taskError } = await supabase
      .from('micro_tasks')
      .select(`
        *,
        labs(name, department, website, owner_user_id)
      `)
      .eq('id', taskId)
      .single();

    if (taskError || !task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    let template;

    if (userId) {
      // Get student profile for personalized template
      const { data: studentProfile, error: profileError } = await supabase
        .from('profiles_ext')
        .select(`
          display_name,
          department,
          student_skills(skill_id, level, taxonomy_skills(slug, name)),
          student_topics(topic_id, interest_level, taxonomy_topics(slug, name)),
          student_availability(weekly_hours, timeslots)
        `)
        .eq('user_id', userId)
        .single();

      if (profileError || !studentProfile) {
        // Fall back to generic template
        template = generateGenericColdEmailTemplate(task, task.labs);
      } else {
        // Generate personalized template
        template = generateColdEmailTemplate(studentProfile, task, task.labs);
      }
    } else {
      // Generate generic template
      template = generateGenericColdEmailTemplate(task, task.labs);
    }

    return NextResponse.json({ template });

  } catch (error) {
    console.error('Error generating cold email template:', error);
    return NextResponse.json({ 
      error: 'Failed to generate email template',
      details: error.message 
    }, { status: 500 });
  }
}

