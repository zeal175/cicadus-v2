import { NextResponse } from 'next/server'

export async function GET() {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
    
    return NextResponse.json({
      supabase: {
        url: supabaseUrl || '❌ Missing',
        hasKey: !!supabaseKey,
        keyPrefix: supabaseKey ? supabaseKey.substring(0, 10) + '...' : 'Missing'
      },
      environment: {
        nodeEnv: process.env.NODE_ENV,
        siteUrl: siteUrl || '❌ Not set (will use fallback)',
        hostname: process.env.HOSTNAME || 'not set',
        port: process.env.PORT || 'not set'
      },
      oauth: {
        expectedRedirectUrl: siteUrl ? `${siteUrl}/auth/callback` : 'https://app.cicadus.com/auth/callback',
        fallbackUrl: 'https://app.cicadus.com/auth/callback'
      },
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    return NextResponse.json({
      error: error.message,
      timestamp: new Date().toISOString()
    }, { status: 500 })
  }
}
