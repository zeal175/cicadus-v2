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

    // Get user profile with onboarding status
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("onboarding_completed")
      .eq("id", user.id)
      .single();

    if (profileError) {
      console.error("Error fetching onboarding status:", profileError);
      // If profile doesn't exist, assume onboarding not completed
      return NextResponse.json({ onboarding_completed: false });
    }

    return NextResponse.json({
      onboarding_completed: profile?.onboarding_completed ?? false,
    });
  } catch (error) {
    console.error("Error in onboarding-status route:", error);
    return NextResponse.json(
      { error: "Internal server error", onboarding_completed: false },
      { status: 500 }
    );
  }
}



