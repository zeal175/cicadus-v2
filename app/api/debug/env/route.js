import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    
    return NextResponse.json({
      hasApiKey: !!apiKey,
      keyLength: apiKey ? apiKey.length : 0,
      keyPrefix: apiKey ? apiKey.substring(0, 4) : 'none',
      keySuffix: apiKey ? apiKey.substring(apiKey.length - 4) : 'none',
      environment: process.env.NODE_ENV,
      allEnvKeys: Object.keys(process.env).filter(key => 
        key.includes('GEMINI') || key.includes('API')
      ),
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    return NextResponse.json({
      error: error.message,
      timestamp: new Date().toISOString()
    }, { status: 500 });
  }
} 