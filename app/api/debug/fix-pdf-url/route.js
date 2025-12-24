import { NextResponse } from "next/server";
import { getOrFixPDFStorageUrl } from "@/lib/storage";

export async function POST(request) {
  try {
    const { jobId } = await request.json();
    
    if (!jobId) {
      return NextResponse.json({ error: "Job ID is required" }, { status: 400 });
    }

    console.log(`🔧 [URL FIX API] Attempting to fix PDF storage URL for job: ${jobId}`);

    const result = await getOrFixPDFStorageUrl(jobId);
    
    if (result) {
      console.log(`✅ [URL FIX API] Successfully fixed PDF storage URL:`, result);
      return NextResponse.json({
        success: true,
        jobId: jobId,
        url: result.url,
        path: result.path,
        message: "PDF storage URL fixed successfully"
      });
    } else {
      console.warn(`⚠️ [URL FIX API] Could not fix PDF storage URL for job: ${jobId}`);
      return NextResponse.json({
        success: false,
        jobId: jobId,
        message: "Could not fix PDF storage URL - missing data"
      });
    }

  } catch (error) {
    console.error(`❌ [URL FIX API] Error fixing PDF storage URL:`, error);
    return NextResponse.json({ 
      error: "Internal server error", 
      message: error.message 
    }, { status: 500 });
  }
}
