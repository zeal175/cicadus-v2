import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";

export async function POST(request) {
  try {
    const cookieStore = await cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });
    
    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { jobType, payload, priority = 0 } = await request.json();

    if (!jobType || !payload) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // Create job in database
    const { data: job, error: insertError } = await supabase
      .from('background_jobs')
      .insert({
        user_id: user.id,
        job_type: jobType,
        payload: payload,
        priority: priority,
        status: 'pending'
      })
      .select()
      .single();

    if (insertError) {
      console.error("Error creating job:", insertError);
      return NextResponse.json({ error: "Failed to create job" }, { status: 500 });
    }

    console.log(`✅ Created background job ${job.id} for user ${user.id}`);

    return NextResponse.json({
      jobId: job.id,
      status: 'pending',
      message: 'Job created successfully'
    });

  } catch (error) {
    console.error("Error in job creation:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
} 