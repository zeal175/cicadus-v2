import { NextResponse } from "next/server";
import { requireAuth } from '@/lib/authGuard';

// GET - List user's projects
export async function GET(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    
    const { data: projects, error } = await supabase
      .from('projects')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching projects:', error);
      return NextResponse.json({ error: 'Failed to fetch projects' }, { status: 500 });
    }

    return NextResponse.json({ projects: projects || [] });
  } catch (error) {
    const { handleApiError } = await import('@/lib/apiErrorHandler');
    return handleApiError(error, 'projects-get');
  }
}

// POST - Create new project
export async function POST(request) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user, supabase } = authResult;
    const { name, description, zen_mode_enabled, auto_summarize } = await request.json();

    if (!name || name.trim().length === 0) {
      return NextResponse.json({ error: 'Project name is required' }, { status: 400 });
    }

    // Build insert object with only required fields and optional fields if provided
    const insertData = {
      user_id: user.id,
      name: name.trim(),
      description: description || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    // Only include optional columns if they are explicitly provided
    // This makes project creation independent of these columns
    if (zen_mode_enabled !== undefined) {
      insertData.zen_mode_enabled = zen_mode_enabled;
    }
    if (auto_summarize !== undefined) {
      insertData.auto_summarize = auto_summarize;
    }

    const { data, error } = await supabase
      .from('projects')
      .insert(insertData)
      .select()
      .single();

    if (error) {
      console.error('Error creating project:', error);
      return NextResponse.json({ error: 'Failed to create project' }, { status: 500 });
    }

    return NextResponse.json({ project: data, message: 'Project created successfully' });
  } catch (error) {
    const { handleApiError } = await import('@/lib/apiErrorHandler');
    return handleApiError(error, 'projects-post');
  }
}


