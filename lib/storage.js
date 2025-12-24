import { createClient } from '@supabase/supabase-js'

// Create Supabase client with service role key for storage operations
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ Missing Supabase environment variables for storage operations')
}

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

/**
 * Upload a PDF file to Supabase storage
 * @param {Buffer} pdfBuffer - The PDF file as a buffer
 * @param {string} filename - The original filename
 * @param {string} userId - The user ID for organizing files
 * @returns {Promise<{url: string, path: string}>} - The public URL and storage path
 */
export async function uploadPDFToStorage(pdfBuffer, filename, userId) {
  try {
    console.log(`📤 [STEP 5 - STORAGE] Starting PDF upload to storage:`)
    console.log(`📤 [STEP 5 - STORAGE] File details:`, {
      filename: filename,
      size: pdfBuffer.length,
      userId: userId,
      timestamp: new Date().toISOString()
    })
    
    // Generate a unique filename to avoid conflicts
    const timestamp = Date.now()
    const sanitizedFilename = filename.replace(/[^a-zA-Z0-9.-]/g, '_')
    const storagePath = `pdfs/${userId}/${timestamp}_${sanitizedFilename}`
    
    console.log(`📤 [STEP 5 - STORAGE] Generated storage path:`, {
      originalFilename: filename,
      sanitizedFilename: sanitizedFilename,
      storagePath: storagePath,
      timestamp: timestamp
    })
    
    // Upload the file to the pdf-storage bucket
    console.log(`📤 [STEP 5 - STORAGE] Uploading to Supabase storage bucket 'pdf-storage'...`)
    const { data, error } = await supabaseAdmin.storage
      .from('pdf-storage')
      .upload(storagePath, pdfBuffer, {
        contentType: 'application/pdf',
        upsert: false // Don't overwrite existing files
      })
    
    if (error) {
      console.error('❌ [STEP 5 - STORAGE] Error uploading PDF to storage:', error)
      console.error('❌ [STEP 5 - STORAGE] Error details:', {
        errorCode: error.error,
        errorMessage: error.message,
        errorDetails: error.error_description,
        storagePath: storagePath,
        filename: filename
      })
      throw new Error(`Failed to upload PDF: ${error.message}`)
    }
    
    console.log(`✅ [STEP 5 - STORAGE] PDF uploaded successfully to storage:`)
    console.log(`✅ [STEP 5 - STORAGE] Upload details:`, {
      storagePath: data.path,
      fullPath: data.fullPath,
      id: data.id,
      size: pdfBuffer.length
    })
    
    // Get the public URL
    console.log(`🔗 [STEP 5 - STORAGE] Generating public URL for stored PDF...`)
    const { data: urlData } = supabaseAdmin.storage
      .from('pdf-storage')
      .getPublicUrl(data.path)
    
    console.log(`🔗 [STEP 5 - STORAGE] Public URL generated:`, {
      publicUrl: urlData.publicUrl,
      storagePath: data.path,
      urlLength: urlData.publicUrl?.length || 0
    })
    
    const result = {
      url: urlData.publicUrl,
      path: data.path
    }
    
    console.log(`✅ [STEP 5 - STORAGE] PDF storage upload completed successfully:`)
    console.log(`✅ [STEP 5 - STORAGE] Final result:`, result)
    
    return result
    
  } catch (error) {
    console.error('❌ [STEP 5 - STORAGE] Storage upload error:', error)
    console.error('❌ [STEP 5 - STORAGE] Error stack:', error.stack)
    throw error
  }
}

/**
 * Delete a PDF file from Supabase storage
 * @param {string} storagePath - The storage path of the file to delete
 * @returns {Promise<boolean>} - Success status
 */
export async function deletePDFFromStorage(storagePath) {
  try {
    console.log(`🗑️ Deleting PDF from storage: ${storagePath}`)
    
    const { error } = await supabaseAdmin.storage
      .from('pdf-storage')
      .remove([storagePath])
    
    if (error) {
      console.error('❌ Error deleting PDF from storage:', error)
      return false
    }
    
    console.log(`✅ PDF deleted successfully: ${storagePath}`)
    return true
    
  } catch (error) {
    console.error('❌ Storage deletion error:', error)
    return false
  }
}

/**
 * Get the public URL for a stored PDF
 * @param {string} storagePath - The storage path
 * @returns {string} - The public URL
 */
export function getPDFPublicUrl(storagePath) {
  const { data } = supabaseAdmin.storage
    .from('pdf-storage')
    .getPublicUrl(storagePath)
  
  return data.publicUrl
}

/**
 * Fix incomplete PDF storage URL by reconstructing it from the storage path
 * @param {string} incompleteUrl - The incomplete URL (just the domain)
 * @param {string} storagePath - The storage path of the PDF
 * @returns {string} - The complete public URL
 */
export function fixIncompletePDFUrl(incompleteUrl, storagePath) {
  if (!incompleteUrl || !storagePath) {
    return null;
  }
  
  // If the URL already looks complete, return it
  if (incompleteUrl.includes('/storage/v1/object/public/')) {
    return incompleteUrl;
  }
  
  // Extract the base URL (domain)
  const baseUrl = incompleteUrl.replace(/\/$/, ''); // Remove trailing slash
  
  // Construct the complete URL
  const completeUrl = `${baseUrl}/storage/v1/object/public/pdf-storage/${storagePath}`;
  
  console.log(`🔧 [URL FIX] Reconstructing PDF URL:`, {
    incompleteUrl: incompleteUrl,
    storagePath: storagePath,
    completeUrl: completeUrl
  });
  
  return completeUrl;
}

/**
 * Get or fix PDF storage URL for a job
 * @param {string} jobId - The job ID
 * @returns {Promise<{url: string, path: string}>} - The complete URL and storage path
 */
export async function getOrFixPDFStorageUrl(jobId) {
  try {
    console.log(`🔍 [URL FIX] Getting PDF storage info for job: ${jobId}`);
    
    // Get job data
    const { data: jobData, error: jobError } = await supabaseAdmin
      .from('citation_jobs')
      .select('pdf_storage_url, result_json')
      .eq('id', jobId)
      .single();
    
    if (jobError || !jobData) {
      console.error(`❌ [URL FIX] Failed to get job data:`, jobError);
      return null;
    }
    
    const currentUrl = jobData.pdf_storage_url;
    const resultJson = jobData.result_json;
    
    // Try to extract storage path from result_json
    let storagePath = null;
    if (resultJson?.storagePath) {
      storagePath = resultJson.storagePath;
    } else if (resultJson?.citationTree?.storagePath) {
      storagePath = resultJson.citationTree.storagePath;
    }
    
    console.log(`🔍 [URL FIX] Current URL analysis:`, {
      currentUrl: currentUrl,
      hasStoragePath: !!storagePath,
      storagePath: storagePath
    });
    
    // If we have a complete URL, return it
    if (currentUrl && currentUrl.includes('/storage/v1/object/public/')) {
      return {
        url: currentUrl,
        path: storagePath || extractPathFromUrl(currentUrl)
      };
    }
    
    // If we have an incomplete URL and storage path, fix it
    if (currentUrl && storagePath) {
      const fixedUrl = fixIncompletePDFUrl(currentUrl, storagePath);
      
      // Update the database with the fixed URL
      const { error: updateError } = await supabaseAdmin
        .from('citation_jobs')
        .update({ pdf_storage_url: fixedUrl })
        .eq('id', jobId);
      
      if (updateError) {
        console.error(`❌ [URL FIX] Failed to update job with fixed URL:`, updateError);
      } else {
        console.log(`✅ [URL FIX] Successfully updated job with fixed URL: ${fixedUrl}`);
      }
      
      return {
        url: fixedUrl,
        path: storagePath
      };
    }
    
    console.warn(`⚠️ [URL FIX] Cannot fix URL - missing data:`, {
      hasUrl: !!currentUrl,
      hasStoragePath: !!storagePath
    });
    
    return null;
    
  } catch (error) {
    console.error(`❌ [URL FIX] Error getting/fixing PDF storage URL:`, error);
    return null;
  }
}

/**
 * Extract storage path from a complete Supabase storage URL
 * @param {string} url - The complete storage URL
 * @returns {string} - The storage path
 */
function extractPathFromUrl(url) {
  if (!url) return null;
  
  const match = url.match(/\/storage\/v1\/object\/public\/pdf-storage\/(.+)$/);
  return match ? match[1] : null;
}

export { supabaseAdmin }

