import { NextResponse } from "next/server";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";

// Create admin client for database operations
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(request) {
  try {
    const { jobId, action } = await request.json();
    
    if (!jobId) {
      return NextResponse.json({ error: "Job ID is required" }, { status: 400 });
    }

    console.log(`🔍 [PDF FLOW DEBUG] Starting flow check for jobId: ${jobId}, action: ${action}`);

    const flowCheck = {
      jobId: jobId,
      timestamp: new Date().toISOString(),
      steps: []
    };

    // Step 1: Check if job exists in database
    console.log(`📋 [PDF FLOW DEBUG] Step 1: Checking if job exists in database`);
    const { data: jobData, error: jobError } = await supabaseAdmin
      .from('citation_jobs')
      .select('*')
      .eq('id', jobId)
      .single();

    flowCheck.steps.push({
      step: 1,
      name: "Check job exists",
      success: !jobError,
      data: jobData ? {
        id: jobData.id,
        job_type: jobData.job_type,
        paper_id: jobData.paper_id,
        status: jobData.status,
        pdf_storage_url: jobData.pdf_storage_url,
        created_at: jobData.created_at,
        updated_at: jobData.updated_at
      } : null,
      error: jobError ? {
        code: jobError.code,
        message: jobError.message,
        details: jobError.details,
        hint: jobError.hint
      } : null
    });

    if (jobError) {
      flowCheck.error = "Job not found in database";
      return NextResponse.json(flowCheck, { status: 404 });
    }

    // Step 2: Check PDF storage URL field specifically
    console.log(`📋 [PDF FLOW DEBUG] Step 2: Checking PDF storage URL field`);
    const { data: pdfUrlData, error: pdfUrlError } = await supabaseAdmin
      .from('citation_jobs')
      .select('pdf_storage_url')
      .eq('id', jobId)
      .single();

    flowCheck.steps.push({
      step: 2,
      name: "Check PDF storage URL field",
      success: !pdfUrlError,
      data: {
        pdf_storage_url: pdfUrlData?.pdf_storage_url,
        pdf_storage_url_type: typeof pdfUrlData?.pdf_storage_url,
        pdf_storage_url_length: pdfUrlData?.pdf_storage_url?.length || 0,
        is_null: pdfUrlData?.pdf_storage_url === null,
        is_undefined: pdfUrlData?.pdf_storage_url === undefined,
        is_empty: pdfUrlData?.pdf_storage_url === '',
        has_value: !!pdfUrlData?.pdf_storage_url
      },
      error: pdfUrlError ? {
        code: pdfUrlError.code,
        message: pdfUrlError.message,
        details: pdfUrlError.details,
        hint: pdfUrlError.hint
      } : null
    });

    // Step 3: Test the status API endpoint
    console.log(`📋 [PDF FLOW DEBUG] Step 3: Testing status API endpoint`);
    try {
      const statusResponse = await fetch(`${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/api/citation-jobs/status/${jobId}`, {
        headers: {
          'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json'
        }
      });

      const statusData = await statusResponse.json();

      flowCheck.steps.push({
        step: 3,
        name: "Test status API endpoint",
        success: statusResponse.ok,
        data: {
          status: statusResponse.status,
          statusText: statusResponse.statusText,
          response: statusData,
          pdfStorageUrl: statusData.pdfStorageUrl,
          pdfStorageUrlType: typeof statusData.pdfStorageUrl
        },
        error: !statusResponse.ok ? {
          status: statusResponse.status,
          statusText: statusResponse.statusText,
          response: statusData
        } : null
      });
    } catch (apiError) {
      flowCheck.steps.push({
        step: 3,
        name: "Test status API endpoint",
        success: false,
        data: null,
        error: {
          message: apiError.message,
          stack: apiError.stack
        }
      });
    }

    // Step 4: Check if this is a PDF upload job
    console.log(`📋 [PDF FLOW DEBUG] Step 4: Analyzing job type and paper_id`);
    const isPdfUpload = jobData.paper_id === 'pdf_upload';
    const isCitationTreeJob = jobData.job_type === 'citation_tree';

    flowCheck.steps.push({
      step: 4,
      name: "Analyze job type",
      success: true,
      data: {
        job_type: jobData.job_type,
        paper_id: jobData.paper_id,
        is_pdf_upload: isPdfUpload,
        is_citation_tree_job: isCitationTreeJob,
        should_have_pdf_url: isPdfUpload && isCitationTreeJob
      },
      error: null
    });

    // Step 5: Check job processing status
    console.log(`📋 [PDF FLOW DEBUG] Step 5: Check job processing status`);
    flowCheck.steps.push({
      step: 5,
      name: "Check job processing status",
      success: true,
      data: {
        status: jobData.status,
        is_complete: jobData.status === 'complete',
        is_processing: jobData.status === 'processing',
        is_pending: jobData.status === 'pending',
        is_error: jobData.status === 'error',
        error_message: jobData.error_message
      },
      error: null
    });

    // Step 6: Check result_json for PDF content
    console.log(`📋 [PDF FLOW DEBUG] Step 6: Check result_json for PDF content`);
    const resultJson = jobData.result_json;
    const hasPdfContent = resultJson?.citationTree?.pdfContent;
    const hasFilename = resultJson?.citationTree?.filename;

    flowCheck.steps.push({
      step: 6,
      name: "Check result_json for PDF content",
      success: true,
      data: {
        has_result_json: !!resultJson,
        has_citation_tree: !!resultJson?.citationTree,
        has_pdf_content: !!hasPdfContent,
        has_filename: !!hasFilename,
        pdf_content_length: hasPdfContent?.length || 0,
        filename: hasFilename
      },
      error: null
    });

    // Summary analysis
    flowCheck.summary = {
      job_exists: !jobError,
      has_pdf_storage_url: !!pdfUrlData?.pdf_storage_url,
      is_pdf_upload_job: isPdfUpload,
      is_citation_tree_job: isCitationTreeJob,
      job_is_complete: jobData.status === 'complete',
      has_pdf_content_in_result: !!hasPdfContent,
      should_have_pdf_url: isPdfUpload && isCitationTreeJob && jobData.status === 'complete',
      flow_status: (isPdfUpload && isCitationTreeJob && jobData.status === 'complete' && pdfUrlData?.pdf_storage_url) ? 'COMPLETE' : 'INCOMPLETE'
    };

    console.log(`✅ [PDF FLOW DEBUG] Flow check completed for jobId: ${jobId}`);
    console.log(`📊 [PDF FLOW DEBUG] Summary:`, flowCheck.summary);

    return NextResponse.json(flowCheck);

  } catch (error) {
    console.error(`❌ [PDF FLOW DEBUG] Error in flow check:`, error);
    return NextResponse.json({ 
      error: "Internal server error", 
      message: error.message,
      stack: error.stack 
    }, { status: 500 });
  }
}

