import { NextResponse } from "next/server";

export async function POST(request) {
  try {
    const body = await request.json();
    const { action, jobId, pdfStorageUrl, message } = body;
    
    // Log to server console (will appear in terminal)
    console.log(`🔍 [PDF VIEWER DEBUG] Action: ${action}`);
    if (jobId) {
      console.log(`🔍 [PDF VIEWER DEBUG] Job ID: ${jobId}`);
    }
    if (pdfStorageUrl) {
      console.log(`🔍 [PDF VIEWER DEBUG] PDF Storage URL: ${pdfStorageUrl}`);
    }
    if (message) {
      console.log(`🔍 [PDF VIEWER DEBUG] Message: ${message}`);
    }
    console.log(`🔍 [PDF VIEWER DEBUG] Timestamp: ${new Date().toISOString()}`);
    console.log('---');
    
    return NextResponse.json({ 
      success: true, 
      message: 'Debug log recorded',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('❌ [PDF VIEWER DEBUG] Error:', error);
    return NextResponse.json({ 
      error: 'Failed to log debug info' 
    }, { status: 500 });
  }
}

