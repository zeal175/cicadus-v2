import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function PATCH(request, { params }) {
  try {
    const { id } = params;
    const body = await request.json();
    const { userId, status } = body;

    if (!userId || !status) {
      return NextResponse.json({ error: 'User ID and status required' }, { status: 400 });
    }

    const validStatuses = ['submitted', 'shortlist', 'rejected', 'accepted', 'completed'];
    if (!validStatuses.includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    // Get application with task info
    const { data: application, error: applicationError } = await supabase
      .from('applications')
      .select(`
        *,
        micro_tasks(
          id,
          lab_id,
          labs(owner_user_id)
        )
      `)
      .eq('id', id)
      .single();

    if (applicationError || !application) {
      return NextResponse.json({ error: 'Application not found' }, { status: 404 });
    }

    // Verify user is the PI who owns the lab
    const labOwnerId = application.micro_tasks?.labs?.owner_user_id;
    if (labOwnerId !== userId) {
      return NextResponse.json({ error: 'Not authorized to update this application' }, { status: 403 });
    }

    // Update application status
    const { data: updatedApplication, error: updateError } = await supabase
      .from('applications')
      .update({
        status,
        updated_at: new Date().toISOString()
      })
      .eq('id', id)
      .select(`
        *,
        micro_tasks(
          id,
          title,
          labs(name, department)
        ),
        profiles_ext(display_name, department)
      `)
      .single();

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({ application: updatedApplication });

  } catch (error) {
    console.error('Error updating application status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

