import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getPaperResults } from "@/lib/paper_search/aggregator";
import { buildCitationTree } from "@/lib/paper_search/citationGraph";

// Use service role client for background processing
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(request) {
  try {
    // Verify this is an internal call (basic auth check)
    const authHeader = request.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ') || 
        authHeader.slice(7) !== process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { jobId, jobType, title, paperId } = await request.json();

    if (!jobId || !jobType || !title) {
      return NextResponse.json({ 
        error: "Job ID, job type, and title are required" 
      }, { status: 400 });
    }

    if (!['research', 'citation_tree'].includes(jobType)) {
      return NextResponse.json({ 
        error: "Invalid job type" 
      }, { status: 400 });
    }

    console.log(`🚀 Starting background processing for ${jobType} job ${jobId}: "${title}"`);

    // Update job status to processing
    const { error: updateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({ status: 'processing' })
      .eq('id', jobId);

    if (updateError) {
      console.error("Error updating job status to processing:", updateError);
      return NextResponse.json({ error: "Failed to update job status" }, { status: 500 });
    }

    // Start processing in the background (don't await)
    if (jobType === 'research') {
      processResearchJobInBackground(jobId, title).catch(error => {
        console.error(`Research job processing failed for job ${jobId}:`, error);
      });
    } else if (jobType === 'citation_tree') {
      processCitationTreeJobInBackground(jobId, title, paperId).catch(error => {
        console.error(`Citation tree job processing failed for job ${jobId}:`, error);
      });
    }

    return NextResponse.json({ 
      message: "Background processing started", 
      jobId 
    });

  } catch (error) {
    console.error("Error in citation job processor:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * Process research job in background
 * Searches for papers and returns accordion-style results
 */
async function processResearchJobInBackground(jobId, title) {
  const startTime = Date.now();
  console.log(`📊 Processing research job ${jobId} - Started at ${new Date().toISOString()}`);

  try {
    console.log(`🔍 Researching papers for "${title}"`);
    const researchResults = await getPaperResults(title);
    
    if (!researchResults || researchResults.length === 0) {
      throw new Error("No papers found for the given query");
    }

    console.log(`✅ Found ${researchResults.length} papers`);

    // Save research results
    const finalResult = {
      papers: researchResults,
      query: title,
      processingTime: Date.now() - startTime,
      completedAt: new Date().toISOString(),
      metadata: {
        paperCount: researchResults.length,
        sources: [...new Set(researchResults.map(p => p.isArxiv ? 'arxiv' : 'other'))]
      }
    };

    const { error: finalUpdateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: finalResult
      })
      .eq('id', jobId);

    if (finalUpdateError) {
      throw new Error(`Failed to save research results: ${finalUpdateError.message}`);
    }

    console.log(`🎉 Research job ${jobId} completed successfully in ${Date.now() - startTime}ms`);

  } catch (error) {
    console.error(`❌ Research job ${jobId} failed:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Process citation tree job in background
 * Builds citation tree for a specific paper
 */
async function processCitationTreeJobInBackground(jobId, title, paperId) {
  const startTime = Date.now();
  console.log(`📊 Processing citation tree job ${jobId} - Started at ${new Date().toISOString()}`);

  try {
    console.log(`🌳 Building citation tree for paper: "${title}" (ID: ${paperId})`);
    
    let citationTree;
    if (paperId && paperId.match(/\d{4}\.\d{4,5}/)) {
      // Use arXiv ID for citation tree
      citationTree = await buildCitationTree(paperId);
    } else if (title) {
      // Use title as fallback
      citationTree = await buildCitationTree(title);
    } else {
      throw new Error("Cannot build citation tree: no valid identifier found");
    }

    console.log(`✅ Citation tree generated with ${citationTree.children?.length || 0} citations`);

    // Save citation tree results
    const finalResult = {
      citationTree,
      paperId,
      title,
      processingTime: Date.now() - startTime,
      completedAt: new Date().toISOString(),
      metadata: {
        totalCitations: citationTree.children?.length || 0,
        paperSource: paperId && paperId.match(/\d{4}\.\d{4,5}/) ? 'arxiv' : 'other'
      }
    };

    const { error: finalUpdateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: finalResult
      })
      .eq('id', jobId);

    if (finalUpdateError) {
      throw new Error(`Failed to save citation tree results: ${finalUpdateError.message}`);
    }

    console.log(`🎉 Citation tree job ${jobId} completed successfully in ${Date.now() - startTime}ms`);

  } catch (error) {
    console.error(`❌ Citation tree job ${jobId} failed:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Helper function to update job with error status
 */
async function updateJobError(jobId, error, startTime) {
  const { error: errorUpdateError } = await supabaseAdmin
    .from('citation_jobs')
    .update({
      status: 'error',
      error_message: error.message || 'Unknown error occurred',
      result_json: {
        error: true,
        errorMessage: error.message,
        failedAt: new Date().toISOString(),
        processingTime: Date.now() - startTime
      }
    })
    .eq('id', jobId);

  if (errorUpdateError) {
    console.error(`Failed to update job ${jobId} with error status:`, errorUpdateError);
  }
}


