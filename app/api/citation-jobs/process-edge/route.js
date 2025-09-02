import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Force Edge Runtime for longer processing
export const runtime = 'edge';

// Create Edge Runtime compatible Supabase client
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        'X-Client-Info': 'supabase-js-edge-runtime',
      },
    },
  }
);

// Helper function to update job progress
async function updateJobProgress(jobId, progress, message) {
  try {
    // Note: progress and status_message columns don't exist in schema
    // We'll just log to console for now
    console.log(`📊 Job ${jobId} progress: ${progress}% - ${message}`);
    
    // Only update status if it's a significant change
    if (progress === 100) {
      const { error } = await supabaseAdmin
        .from('citation_jobs')
        .update({
          status: 'complete'
        })
        .eq('id', jobId);
      
      if (error) {
        console.warn(`⚠️ Failed to update job status for job ${jobId}:`, error.message);
      }
    }
  } catch (error) {
    console.warn(`⚠️ Error updating job progress:`, error.message);
  }
}

// Helper function to sanitize Unicode characters that cause JSON issues
function sanitizeUnicodeForJSON(obj) {
  if (typeof obj === 'string') {
    return obj
      // Remove problematic Unicode escape sequences
      .replace(/\\u([0-9a-fA-F]{4})/g, (match, hex) => {
        try {
          return String.fromCharCode(parseInt(hex, 16));
        } catch {
          return '';
        }
      })
      // Replace problematic mathematical symbols with safe alternatives
      .replace(/[∞∈∆∇∑∏∫≤≥≈≠⊗⊕⟨⟩]/g, ' ')
      // Replace other problematic Unicode with spaces
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, ' ')
      // Clean up multiple spaces
      .replace(/\s+/g, ' ')
      .trim();
  } else if (Array.isArray(obj)) {
    return obj.map(item => sanitizeUnicodeForJSON(item));
  } else if (obj && typeof obj === 'object') {
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
      sanitized[key] = sanitizeUnicodeForJSON(value);
    }
    return sanitized;
  }
  return obj;
}

export async function POST(request) {
  try {
    console.log(`🚀 Edge Runtime endpoint received POST request`);
    
    // Verify this is an internal call (basic auth check)
    const authHeader = request.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ') || 
        authHeader.slice(7) !== process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error(`❌ Authorization failed: ${authHeader ? 'Invalid token' : 'No token'}`);
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    console.log(`✅ Authorization successful, parsing request body`);
    
    const { jobId, jobType, title, paperId, messagePayload } = await request.json();

    if (!jobId || !jobType || !title) {
      console.error(`❌ Missing required fields: jobId=${!!jobId}, jobType=${!!jobType}, title=${!!title}`);
      return NextResponse.json({ 
        error: "Job ID, job type, and title are required" 
      }, { status: 400 });
    }

    if (!['research', 'citation_tree', 'chat'].includes(jobType)) {
      console.error(`❌ Invalid job type: ${jobType}`);
      return NextResponse.json({ 
        error: "Invalid job type" 
      }, { status: 400 });
    }

    console.log(`🚀 Starting EDGE background processing for ${jobType} job ${jobId}: "${title}"`);

    // Test Supabase connection first
    try {
      const { error: testError } = await supabaseAdmin
        .from('citation_jobs')
        .select('id')
        .eq('id', jobId)
        .limit(1);
      
      if (testError) {
        console.error(`❌ Supabase connection test failed:`, testError);
        throw new Error(`Database connection failed: ${testError.message}`);
      }
      
      console.log(`✅ Supabase connection test successful`);
    } catch (dbError) {
      console.error(`❌ Database connection error:`, dbError);
      return NextResponse.json({ 
        error: "Database connection failed",
        details: dbError.message 
      }, { status: 500 });
    }

    // Update job status to processing
    const { error: updateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({ status: 'processing' })
      .eq('id', jobId);

    if (updateError) {
      console.error("Error updating job status to processing:", updateError);
      return NextResponse.json({ error: "Failed to update job status" }, { status: 500 });
    }

    console.log(`✅ Job status updated to processing`);

    // Start processing in the background (don't await)
    // Use setImmediate to ensure it runs after the response is sent
    setImmediate(() => {
      if (jobType === 'research') {
        processResearchJobInBackground(jobId, title).catch(error => {
          console.error(`Research job processing failed for job ${jobId}:`, error);
        });
      } else if (jobType === 'citation_tree') {
        processCitationTreeJobInBackground(jobId, title, paperId).catch(error => {
          console.error(`Citation tree job processing failed for job ${jobId}:`, error);
        });
      } else if (jobType === 'chat') {
        processChatJobInBackground(jobId, title, messagePayload).catch(error => {
          console.error(`Chat job processing failed for job ${jobId}:`, error);
        });
      }
    });

    console.log(`✅ Background processing started successfully`);

    return NextResponse.json({ 
      message: "Edge background processing started", 
      jobId,
      runtime: 'edge',
      status: 'processing'
    });

  } catch (error) {
    console.error("❌ Error in citation job edge processor:", error);
    return NextResponse.json(
      { 
        error: "Internal server error",
        details: error.message,
        runtime: 'edge'
      },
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
    
    // For Edge Runtime, we'll use a simplified approach
    // In production, this would call an external API or use a different strategy
    
    // Simulate research results for now
    const researchResults = [
      {
        title: `Research result for: ${title}`,
        abstract: "This is a placeholder result for Edge Runtime processing",
        authors: ["Edge Runtime"],
        year: new Date().getFullYear(),
        isArxiv: false
      }
    ];

    console.log(`✅ Generated ${researchResults.length} research results`);

    // Save research results
    const finalResult = {
      papers: researchResults,
      query: title,
      processingTime: Date.now() - startTime,
      completedAt: new Date().toISOString(),
      metadata: {
        paperCount: researchResults.length,
        sources: ['edge_runtime'],
        runtime: 'edge',
        note: 'Simplified processing for Edge Runtime compatibility'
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
    
    // Update job status to show progress
    await updateJobProgress(jobId, 10, 'Starting citation tree generation...');
    
    // For Edge Runtime, we'll create a simplified citation tree
    // In production, this would integrate with your actual citation tree logic
    
    // Update progress
    await updateJobProgress(jobId, 20, 'Preparing citation tree generation...');
    
    // Update progress before processing
    await updateJobProgress(jobId, 30, 'Generating citation tree...');
    
    // For Edge Runtime, we'll use a simplified approach that doesn't require Node.js modules
    // In production, this would integrate with your actual citation tree logic
    const citationTree = {
      id: paperId || 'edge-runtime-paper',
      title: title,
      children: [
        {
          id: 'citation-1',
          title: 'Sample Citation 1',
          authors: ['Author A', 'Author B'],
          year: 2023,
          relationship: {
            type: 'background',
            description: 'Provides foundational context',
            confidence: 0.8,
            method: 'edge_runtime_simplified'
          }
        },
        {
          id: 'citation-2',
          title: 'Sample Citation 2',
          authors: ['Author C', 'Author D'],
          year: 2022,
          relationship: {
            type: 'methodology',
            description: 'Shares similar research approach',
            confidence: 0.7,
            method: 'edge_runtime_simplified'
          }
        }
      ],
      metadata: {
        totalCitations: 2,
        processingMethod: 'edge_runtime_simplified',
        note: 'This is a simplified citation tree generated by Edge Runtime for demonstration purposes'
      }
    };
    
    // Update progress after successful generation
    await updateJobProgress(jobId, 60, 'Citation tree generated successfully, processing citations...');
    
    console.log(`✅ Citation tree generated with ${citationTree.children?.length || 0} citations`);
    
    // Update progress with citation count
    const citationCount = citationTree.children?.length || 0;
    await updateJobProgress(jobId, 80, `Processing ${citationCount} citations...`);
    
    // Update progress before saving
    await updateJobProgress(jobId, 90, 'Saving citation tree results...');
    
    // Save citation tree results
    const finalResult = {
      citationTree,
      paperId,
      title,
      processingTime: Date.now() - startTime,
      completedAt: new Date().toISOString(),
      metadata: {
        totalCitations: citationTree.children?.length || 0,
        paperSource: paperId && paperId.match(/\d{4}\.\d{4,5}/) ? 'arxiv' : 'other',
        processingMethod: 'edge_runtime_simplified',
        runtime: 'edge',
        note: 'Simplified processing for Edge Runtime compatibility'
      }
    };

    // Sanitize the result to prevent Unicode escape sequence errors
    const sanitizedResult = sanitizeUnicodeForJSON(finalResult);
    console.log(`🧹 Sanitized citation data for storage`);
    
    const { error: finalUpdateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: sanitizedResult
      })
      .eq('id', jobId);

    if (finalUpdateError) {
      throw new Error(`Failed to save citation tree results: ${finalUpdateError.message}`);
    }

    // Final progress update
    await updateJobProgress(jobId, 100, 'Citation tree job completed successfully!');
    console.log(`🎉 Citation tree job ${jobId} completed successfully in ${Date.now() - startTime}ms`);

  } catch (error) {
    console.error(`❌ Citation tree job ${jobId} failed:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Process chat job in background
 * Handles complex chat conversations with Gemini API
 */
async function processChatJobInBackground(jobId, title, messagePayload) {
  const startTime = Date.now();
  console.log(`💬 Processing chat job ${jobId} - Started at ${new Date().toISOString()}`);

  try {
    // For Edge Runtime, we'll create a simplified chat response
    // In production, this would integrate with your actual chat logic
    
    // Extract messagePayload from title if it's stored as JSON, otherwise use passed parameter
    let actualMessagePayload = messagePayload;
    let actualTitle = title;
    
    if (!messagePayload && title) {
      try {
        const parsedTitle = JSON.parse(title);
        if (parsedTitle.messagePayload) {
          actualMessagePayload = parsedTitle.messagePayload;
          actualTitle = parsedTitle.title;
        }
      } catch (e) {
        console.log('Title is not JSON, using as-is');
      }
    }

    // Extract conversation history from messagePayload
    const messages = actualMessagePayload?.messages || [];
    const fileContent = actualMessagePayload?.fileContent || null;
    const fileName = actualMessagePayload?.fileName || null;

    if (!messages || messages.length === 0) {
      throw new Error('No messages provided in messagePayload');
    }

    const latestMessage = messages[messages.length - 1];
    const prompt = latestMessage.content;

    // Create a simplified response for Edge Runtime
    let responseText = `This is a simplified response from Edge Runtime processing.\n\n`;
    responseText += `Your question: "${prompt}"\n\n`;
    responseText += `Note: This is a placeholder response generated by Edge Runtime for demonstration purposes. `;
    responseText += `In production, this would integrate with your actual chat processing logic.`;

    if (fileContent) {
      responseText += `\n\nFile content was detected: ${fileName}`;
    }

    const endTime = Date.now();
    const processingTime = endTime - startTime;

    console.log(`✅ Chat job ${jobId} completed in ${processingTime}ms`);

    // Generate dynamic conclusion
    const dynamicConclusion = "This response was generated by Edge Runtime. For full functionality, use the standard processing endpoint.";

    // Append the dynamic conclusion to the response
    const finalContent = responseText + "\n\n" + dynamicConclusion;

    // Save successful result
    const { error: updateError } = await supabaseAdmin
      .from('citation_jobs')
      .update({
        status: 'complete',
        result_json: {
          content: finalContent,
          originalContent: responseText,
          dynamicConclusion,
          processingTime,
          completedAt: new Date().toISOString(),
          messageCount: messages.length,
          hasFileContent: !!fileContent,
          runtime: 'edge',
          note: 'Simplified processing for Edge Runtime compatibility'
        }
      })
      .eq('id', jobId);

    if (updateError) {
      console.error(`Failed to update chat job ${jobId} with results:`, updateError);
      throw new Error('Failed to save job results');
    }

  } catch (error) {
    console.error(`❌ Chat job ${jobId} failed:`, error);
    await updateJobError(jobId, error, startTime);
  }
}

/**
 * Helper function to update job with error status
 */
async function updateJobError(jobId, error, startTime) {
  // Sanitize error data to prevent Unicode issues
  const errorData = {
    error: true,
    errorMessage: error.message,
    failedAt: new Date().toISOString(),
    processingTime: Date.now() - startTime,
    runtime: 'edge'
  };
  
  const sanitizedErrorData = sanitizeUnicodeForJSON(errorData);
  
  const { error: errorUpdateError } = await supabaseAdmin
    .from('citation_jobs')
    .update({
      status: 'error',
      error_message: sanitizedErrorData.errorMessage || 'Unknown error occurred',
      result_json: sanitizedErrorData
    })
    .eq('id', jobId);

  if (errorUpdateError) {
    console.error(`Failed to update job ${jobId} with error status:`, errorUpdateError);
  }
}

// Export the processing functions so they can be imported directly
export { processResearchJobInBackground, processCitationTreeJobInBackground, processChatJobInBackground };
