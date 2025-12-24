// scripts/setup-storage.js
// Run this script to create the necessary storage bucket in Supabase

import { createClient } from '@supabase/supabase-js';

// Create a Supabase client for this script
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ Missing required environment variables:');
  console.error('   NEXT_PUBLIC_SUPABASE_URL:', supabaseUrl ? '✅ Set' : '❌ Missing');
  console.error('   SUPABASE_SERVICE_ROLE_KEY:', supabaseServiceKey ? '✅ Set' : '❌ Missing');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function setupStorage() {
  console.log("Setting up Supabase storage bucket...");

  try {
    // Check if pdf-storage bucket exists
    const { data: buckets, error: listError } = await supabase.storage.listBuckets();
    
    if (listError) {
      console.error('❌ Error listing buckets:', listError);
      return;
    }

    const pdfStorageBucket = buckets.find(bucket => bucket.name === 'pdf-storage');
    
    if (pdfStorageBucket) {
      console.log("✅ pdf-storage bucket already exists");
    } else {
      console.log("Creating pdf-storage bucket...");
      
      // Create the pdf-storage bucket
      const { data, error } = await supabase.storage.createBucket('pdf-storage', {
        public: true, // Make bucket public so PDFs can be accessed via URL
        allowedMimeTypes: ['application/pdf'],
        fileSizeLimit: 52428800 // 50MB limit
      });

      if (error) {
        console.error('❌ Error creating pdf-storage bucket:', error);
        return;
      }

      console.log("✅ pdf-storage bucket created successfully");
    }

    // Set up RLS policies for the bucket
    console.log("Setting up storage policies...");
    
    // Note: Storage policies need to be set up manually in the Supabase dashboard
    // or via SQL commands. Here we'll just log what needs to be done.
    console.log(`
📋 Manual Setup Required:

To complete the storage setup, you need to run these SQL commands in your Supabase SQL editor:

-- Allow authenticated users to upload PDFs
INSERT INTO storage.policies (id, bucket_id, name, definition, check_expression)
VALUES (
  'pdf-upload-policy',
  'pdf-storage',
  'Allow authenticated users to upload PDFs',
  'auth.role() = ''authenticated''',
  'auth.role() = ''authenticated'''
) ON CONFLICT (id) DO NOTHING;

-- Allow public access to view PDFs
INSERT INTO storage.policies (id, bucket_id, name, definition, check_expression)
VALUES (
  'pdf-view-policy',
  'pdf-storage',
  'Allow public access to view PDFs',
  'true',
  'true'
) ON CONFLICT (id) DO NOTHING;

-- Allow users to delete their own PDFs
INSERT INTO storage.policies (id, bucket_id, name, definition, check_expression)
VALUES (
  'pdf-delete-policy',
  'pdf-storage',
  'Allow users to delete their own PDFs',
  'auth.uid()::text = (storage.foldername(name))[1]',
  'auth.uid()::text = (storage.foldername(name))[1]'
) ON CONFLICT (id) DO NOTHING;
    `);

    console.log("✅ Storage setup completed!");
    console.log("📄 PDF files will be stored in the 'pdf-storage' bucket");
    console.log("🔗 PDFs will be accessible via public URLs");

  } catch (error) {
    console.error('❌ Error setting up storage:', error);
  }
}

// Run the setup
setupStorage();

