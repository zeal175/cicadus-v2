import { NextResponse } from 'next/server'
import config from '@/lib/config'

export async function GET() {
  try {
    // Use environment-aware site URL
    const siteUrl = process.env.NODE_ENV === 'development' 
      ? 'http://localhost:3000' 
      : (process.env.NEXT_PUBLIC_SITE_URL || 'https://app.cicadus.com')
    
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    
    return NextResponse.json({
      oauth: {
        siteUrl,
        supabaseUrl,
        redirectUrl: `${siteUrl}/auth/callback`,
        loginUrl: `${siteUrl}/login`,
        hasSupabaseKey: !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      },
      environment: {
        nodeEnv: process.env.NODE_ENV,
        isLocalhost: siteUrl.includes('localhost'),
        isHttps: siteUrl.startsWith('https://'),
        actualSiteUrl: process.env.NEXT_PUBLIC_SITE_URL || 'not set'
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