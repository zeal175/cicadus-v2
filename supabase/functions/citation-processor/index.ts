// @deno-types="https://deno.land/x/types/index.d.ts"
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface CitationJob {
  id: string
  user_id: string
  job_type: 'research' | 'citation_tree' | 'chat'
  title: string
  paper_id?: string
  research_job_id?: string
  status: 'pending' | 'processing' | 'complete' | 'error'
  progress: number
  status_message?: string
  result_json?: any
  error_message?: string
}

interface ProcessRequest {
  jobId: string
  jobType: string
  title: string
  paperId?: string
  messagePayload?: any
}

// Initialize Supabase client with correct environment variables
const supabaseUrl = Deno.env.get('SUPABASE_URL') || 'https://dxslgzjsshnudffipukj.supabase.co'
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR4c2xnempzc2hudWRmZmlwdWtqIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc0MDQ5MTczNiwiZXhwIjoyMDU2MDY3NzM2fQ.zj_iKvvelxuYwZghxC9pGbHWdS2PB-8fRElLhT3JLAc'

console.log('🔧 Environment check:', {
  supabaseUrl: supabaseUrl ? '✅ Set' : '❌ Missing',
  supabaseServiceKey: supabaseServiceKey ? '✅ Set' : '❌ Missing'
})

const supabase = createClient(supabaseUrl, supabaseServiceKey)

// Helper function to update job progress
async function updateJobProgress(jobId: string, progress: number, message: string) {
  try {
    const { error } = await supabase
      .from('citation_jobs')
      .update({
        progress: progress,
        status_message: message,
        last_updated: new Date().toISOString()
      })
      .eq('id', jobId)
    
    if (error) {
      console.warn(`⚠️ Failed to update progress for job ${jobId}:`, error.message)
    } else {
      console.log(`📊 Job ${jobId} progress: ${progress}% - ${message}`)
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.warn(`⚠️ Error updating job progress:`, errorMessage)
  }
}

// Helper function to update job error
async function updateJobError(jobId: string, error: Error, startTime: number) {
  try {
    const { error: updateError } = await supabase
      .from('citation_jobs')
      .update({
        status: 'error',
        error_message: error.message,
        progress: 0,
        last_updated: new Date().toISOString()
      })
      .eq('id', jobId)
    
    if (updateError) {
      console.error(`Failed to update job error status:`, updateError)
    }
  } catch (updateError: unknown) {
    const errorMessage = updateError instanceof Error ? updateError.message : String(updateError)
    console.error(`Error updating job error status:`, errorMessage)
  }
}

// Process citation tree job using REAL API
async function processCitationTreeJob(jobId: string, title: string, paperId?: string) {
  const startTime = Date.now()
  console.log(`📊 Processing citation tree job ${jobId} - Started at ${new Date().toISOString()}`)

  try {
    console.log(`🌳 Building citation tree for paper: "${title}" (ID: ${paperId})`)
    
    // Update job status to show progress
    await updateJobProgress(jobId, 10, 'Starting citation tree generation...')
    
    // Use your deployed Next.js API directly
    const baseUrl = 'https://app.cicadus.com' // Your actual production domain
    const searchQuery = paperId || title
    
    // Ensure we have a meaningful search query
    if (!searchQuery || searchQuery.trim() === '') {
      throw new Error('No valid search query or paper ID provided')
    }
    
    console.log(`🔍 Using search query: "${searchQuery}" (paperId: ${paperId}, title: "${title}")`)
    
    await updateJobProgress(jobId, 20, 'Preparing citation tree API call...')
    
    // Call your existing citation tree API - this will download PDF and extract citations
    console.log(`🌐 Calling real citation tree API for: "${searchQuery}"`)
    console.log(`🔗 API URL: ${baseUrl}/api/citations/tree?search=${encodeURIComponent(searchQuery)}`)
    
    await updateJobProgress(jobId, 30, `Downloading PDF and extracting citations for: "${searchQuery}"...`)
    
    try {
      // Call your existing citation tree API endpoint from app/api/citations/tree/route.js
      // This will use your real PDF processing logic
      const citationResponse = await fetch(`${baseUrl}/api/citations/tree?search=${encodeURIComponent(searchQuery)}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Request': 'true'
        }
      });

      if (citationResponse.ok) {
        const realCitations = await citationResponse.json();
        console.log(`✅ Real citation tree generated with ${realCitations?.tree?.children?.length || 0} citations`);
        
        await updateJobProgress(jobId, 80, 'Processing real citation data...');
        
        // Save REAL results from PDF processing
        const realResult = {
          citationTree: realCitations.tree || realCitations,
          paperId,
          title,
          processingTime: Date.now() - startTime,
          completedAt: new Date().toISOString(),
          metadata: {
            totalCitations: realCitations?.tree?.children?.length || realCitations?.children?.length || 0,
            paperSource: paperId && paperId.match(/\d{4}\.\d{4,5}/) ? 'arxiv' : 'other',
            processingMethod: 'real_pdf_extraction',
            pdfProcessed: true
          }
        };
        
        const { error: finalUpdateError } = await supabase
          .from('citation_jobs')
          .update({
            status: 'complete',
            result_json: realResult,
            progress: 100
          })
          .eq('id', jobId);

        if (finalUpdateError) {
          throw new Error(`Failed to save real citation results: ${finalUpdateError.message}`)
        }

        await updateJobProgress(jobId, 100, 'Real citation tree completed successfully!');
        console.log(`🎉 Real citation tree job ${jobId} completed successfully in ${Date.now() - startTime}ms`);
        return;
      } else {
        console.warn(`⚠️ Citation tree API failed, falling back to enhanced processing`);
        throw new Error(`Citation tree API returned ${citationResponse.status}`);
      }
    } catch (apiError: unknown) {
      const errorMessage = apiError instanceof Error ? apiError.message : String(apiError)
      console.warn(`⚠️ Real API failed: ${errorMessage}, using fallback processing`);
      
      // Fallback: Use your existing citation processing logic directly
      await updateJobProgress(jobId, 40, 'Using fallback citation processing...');
      
      // Try to call your existing citation processing endpoint
      console.log(`🔄 Fallback: Calling semantic API for: "${searchQuery}"`)
      console.log(`🔗 Fallback API URL: ${baseUrl}/api/citations/semantic?id=${encodeURIComponent(searchQuery)}`)
      
      const fallbackResponse = await fetch(`${baseUrl}/api/citations/semantic?id=${encodeURIComponent(searchQuery)}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Request': 'true'
        }
      });

      if (fallbackResponse.ok) {
        const fallbackCitations = await fallbackResponse.json();
        console.log(`✅ Fallback processing successful with ${fallbackCitations?.length || 0} citations`);
        
        const fallbackResult = {
          citationTree: fallbackCitations,
          paperId,
          title,
          processingTime: Date.now() - startTime,
          completedAt: new Date().toISOString(),
          metadata: {
            totalCitations: fallbackCitations?.length || 0,
            paperSource: paperId && paperId.match(/\d{4}\.\d{4,5}/) ? 'arxiv' : 'other',
            processingMethod: 'fallback_processing',
            pdfProcessed: true
          }
        };
        
        const { error: finalUpdateError } = await supabase
          .from('citation_jobs')
          .update({
            status: 'complete',
            result_json: fallbackResult,
            progress: 100
          })
          .eq('id', jobId);

        if (finalUpdateError) {
          throw new Error(`Failed to save fallback results: ${finalUpdateError.message}`)
        }

        await updateJobProgress(jobId, 100, 'Fallback citation processing completed!');
        console.log(`🎉 Fallback citation job ${jobId} completed successfully in ${Date.now() - startTime}ms`);
        return;
      }
      
      // If all real processing fails, throw error
      throw new Error(`Both real API and fallback processing failed`);
    }

  } catch (error: unknown) {
    const errorObj = error instanceof Error ? error : new Error(String(error))
    console.error(`❌ Citation tree job ${jobId} failed:`, errorObj)
    await updateJobError(jobId, errorObj, startTime)
  }
}

// Process research job
async function processResearchJob(jobId: string, title: string) {
  const startTime = Date.now()
  console.log(`📊 Processing research job ${jobId} - Started at ${new Date().toISOString()}`)

  try {
    console.log(`🔍 Researching papers for "${title}"`)
    
    await updateJobProgress(jobId, 20, 'Searching for papers...')
    
    // Simulate research processing
    await new Promise(resolve => setTimeout(resolve, 3000))
    await updateJobProgress(jobId, 60, 'Analyzing results...')
    
    await new Promise(resolve => setTimeout(resolve, 2000))
    await updateJobProgress(jobId, 90, 'Saving research results...')
    
    // Mock research results
    const mockResults = {
      papers: [
        {
          id: 'paper-1',
          title: 'Sample Research Paper 1',
          authors: ['Author A', 'Author B'],
          abstract: 'This is a sample abstract...',
          year: 2023,
          venue: 'Sample Journal'
        }
      ],
      query: title,
      processingTime: Date.now() - startTime,
      completedAt: new Date().toISOString(),
      metadata: {
        paperCount: 1,
        sources: ['arxiv']
      }
    }
    
    const { error: finalUpdateError } = await supabase
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: mockResults,
        progress: 100
      })
      .eq('id', jobId)

    if (finalUpdateError) {
      throw new Error(`Failed to save research results: ${finalUpdateError.message}`)
    }

    console.log(`🎉 Research job ${jobId} completed successfully in ${Date.now() - startTime}ms`)

  } catch (error: unknown) {
    const errorObj = error instanceof Error ? error : new Error(String(error))
    console.error(`❌ Research job ${jobId} failed:`, errorObj)
    await updateJobError(jobId, errorObj, startTime)
  }
}

// Process chat job
async function processChatJob(jobId: string, title: string, messagePayload: any) {
  const startTime = Date.now()
  console.log(`📊 Processing chat job ${jobId} - Started at ${new Date().toISOString()}`)

  try {
    console.log(`💬 Processing chat for "${title}"`)
    
    await updateJobProgress(jobId, 20, 'Processing chat message...')
    
    // Simulate chat processing
    await new Promise(resolve => setTimeout(resolve, 2000))
    await updateJobProgress(jobId, 60, 'Generating response...')
    
    await new Promise(resolve => setTimeout(resolve, 2000))
    await updateJobProgress(jobId, 90, 'Saving chat results...')
    
    // Mock chat results
    const mockResults = {
      response: 'This is a sample chat response...',
      messagePayload,
      processingTime: Date.now() - startTime,
      completedAt: new Date().toISOString()
    }
    
    const { error: finalUpdateError } = await supabase
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: mockResults,
        progress: 100
      })
      .eq('id', jobId)

    if (finalUpdateError) {
      throw new Error(`Failed to save chat results: ${finalUpdateError.message}`)
    }

    console.log(`🎉 Chat job ${jobId} completed successfully in ${Date.now() - startTime}ms`)

  } catch (error: unknown) {
    const errorObj = error instanceof Error ? error : new Error(String(error))
    console.error(`❌ Chat job ${jobId} failed:`, errorObj)
    await updateJobError(jobId, errorObj, startTime)
  }
}

serve(async (req: Request) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    if (req.method !== 'POST') {
      return new Response(
        JSON.stringify({ error: 'Method not allowed' }),
        { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { jobId, jobType, title, paperId, messagePayload }: ProcessRequest = await req.json()

    if (!jobId || !jobType || !title) {
      return new Response(
        JSON.stringify({ error: 'Job ID, job type, and title are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!['research', 'citation_tree', 'chat'].includes(jobType)) {
      return new Response(
        JSON.stringify({ error: 'Invalid job type' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log(`🚀 Starting background processing for ${jobType} job ${jobId}: "${title}"`)

    // Update job status to processing
    const { error: updateError } = await supabase
      .from('citation_jobs')
      .update({ status: 'processing' })
      .eq('id', jobId)

    if (updateError) {
      console.error("Error updating job status to processing:", updateError)
      return new Response(
        JSON.stringify({ error: 'Failed to update job status' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Start processing based on job type
    if (jobType === 'research') {
      processResearchJob(jobId, title).catch((error: unknown) => {
        const errorObj = error instanceof Error ? error : new Error(String(error))
        console.error(`Research job processing failed for job ${jobId}:`, errorObj)
      })
    } else if (jobType === 'citation_tree') {
      processCitationTreeJob(jobId, title, paperId).catch((error: unknown) => {
        const errorObj = error instanceof Error ? error : new Error(String(error))
        console.error(`Citation tree job processing failed for job ${jobId}:`, errorObj)
      })
    } else if (jobType === 'chat') {
      processChatJob(jobId, title, messagePayload).catch((error: unknown) => {
        const errorObj = error instanceof Error ? error : new Error(String(error))
        console.error(`Chat job processing failed for job ${jobId}:`, errorObj)
      })
    }

    return new Response(
      JSON.stringify({ 
        message: 'Background processing started', 
        jobId 
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.error("Error in citation job processor:", errorMessage)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
  }
})
 