import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(request) {
  try {
    const body = await request.json();
    const { userId, fileType, fileName } = body;

    if (!userId || !fileType || !fileName) {
      return NextResponse.json({ error: 'User ID, file type, and file name required' }, { status: 400 });
    }

    if (!['resume', 'transcript'].includes(fileType)) {
      return NextResponse.json({ error: 'File type must be resume or transcript' }, { status: 400 });
    }

    // Validate file extension
    const allowedExtensions = ['.pdf'];
    const fileExtension = fileName.toLowerCase().substring(fileName.lastIndexOf('.'));
    if (!allowedExtensions.includes(fileExtension)) {
      return NextResponse.json({ error: 'Only PDF files are allowed' }, { status: 400 });
    }

    // Create file path
    const filePath = `user-docs/${userId}/${fileType}${fileExtension}`;

    // Generate signed URL for upload
    const { data, error } = await supabase.storage
      .from('user-docs')
      .createSignedUploadUrl(filePath, {
        upsert: true
      });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ 
      signedUrl: data.signedUrl,
      path: filePath,
      token: data.token
    });
  } catch (error) {
    console.error('Error creating presigned URL:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

