import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(request) {
  try {
    const body = await request.json();
    const { userId, fileType, filePath } = body;

    if (!userId || !fileType || !filePath) {
      return NextResponse.json({ error: 'User ID, file type, and file path required' }, { status: 400 });
    }

    if (!['resume', 'transcript'].includes(fileType)) {
      return NextResponse.json({ error: 'File type must be resume or transcript' }, { status: 400 });
    }

    // Update profile with file path
    const updateField = fileType === 'resume' ? 'resume_path' : 'transcript_path';
    
    const { data: profile, error: profileError } = await supabase
      .from('profiles_ext')
      .update({
        [updateField]: filePath,
        updated_at: new Date().toISOString()
      })
      .eq('user_id', userId)
      .select()
      .single();

    if (profileError) {
      return NextResponse.json({ error: profileError.message }, { status: 500 });
    }

    return NextResponse.json({ profile });
  } catch (error) {
    console.error('Error confirming upload:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

