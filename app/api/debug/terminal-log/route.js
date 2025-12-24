import { NextResponse } from "next/server";

export async function POST(request) {
  try {
    const { step, message, data, level = 'info' } = await request.json();
    
    const timestamp = new Date().toISOString();
    const logPrefix = `[${timestamp}] ${step}`;
    
    // Log to server terminal based on level
    switch (level) {
      case 'error':
        console.error(`${logPrefix} ❌ ${message}`, data ? data : '');
        break;
      case 'warn':
        console.warn(`${logPrefix} ⚠️ ${message}`, data ? data : '');
        break;
      case 'success':
        console.log(`${logPrefix} ✅ ${message}`, data ? data : '');
        break;
      case 'info':
      default:
        console.log(`${logPrefix} 🔍 ${message}`, data ? data : '');
        break;
    }
    
    return NextResponse.json({ success: true, logged: true });
    
  } catch (error) {
    console.error('❌ [TERMINAL LOG] Error in terminal logging endpoint:', error);
    return NextResponse.json({ error: "Failed to log to terminal" }, { status: 500 });
  }
}

