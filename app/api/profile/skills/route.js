import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function PUT(request) {
  try {
    const body = await request.json();
    const { userId, skills } = body;

    if (!userId || !Array.isArray(skills)) {
      return NextResponse.json({ error: 'User ID and skills array required' }, { status: 400 });
    }

    // Delete existing skills
    const { error: deleteError } = await supabase
      .from('student_skills')
      .delete()
      .eq('user_id', userId);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }

    // Insert new skills
    if (skills.length > 0) {
      const skillsData = skills.map(skill => ({
        user_id: userId,
        skill_id: skill.skillId,
        level: skill.level
      }));

      const { error: insertError } = await supabase
        .from('student_skills')
        .insert(skillsData);

      if (insertError) {
        return NextResponse.json({ error: insertError.message }, { status: 500 });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error updating skills:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

