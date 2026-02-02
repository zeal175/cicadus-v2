import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";

export async function GET(request) {
  try {
    const cookieStore = await cookies();
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore });

    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get user profile
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("created_at, first_job_created_at, total_jobs_count, last_active_at")
      .eq("id", user.id)
      .single();

    if (profileError) {
      console.error("Error fetching profile:", profileError);
      // Return basic info from auth user if profile doesn't exist
      return NextResponse.json({
        created_at: user.created_at,
        first_job_created_at: null,
        total_jobs_count: 0,
        last_active_at: null,
      });
    }

    return NextResponse.json(profile || {
      created_at: user.created_at,
      first_job_created_at: null,
      total_jobs_count: 0,
      last_active_at: null,
    });
  } catch (error) {
    console.error("Error in profile route:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}



