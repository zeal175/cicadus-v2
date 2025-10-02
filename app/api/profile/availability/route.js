import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function PUT(request) {
  try {
    const body = await request.json();
    const { userId, weeklyHours, timeslots } = body;

    if (!userId || weeklyHours === undefined) {
      return NextResponse.json({ error: 'User ID and weekly hours required' }, { status: 400 });
    }

    if (weeklyHours < 0) {
      return NextResponse.json({ error: 'Weekly hours must be non-negative' }, { status: 400 });
    }

    // Upsert availability
    const { data: availability, error: availabilityError } = await supabase
      .from('student_availability')
      .upsert({
        user_id: userId,
        weekly_hours: weeklyHours,
        timeslots: timeslots || [],
        updated_at: new Date().toISOString()
      })
      .select()
      .single();

    if (availabilityError) {
      return NextResponse.json({ error: availabilityError.message }, { status: 500 });
    }

    return NextResponse.json({ availability });
  } catch (error) {
    console.error('Error updating availability:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

