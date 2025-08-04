import { NextResponse } from 'next/server'
import { config } from '@/lib/config'

export async function GET() {
  try {
    const supabaseValidation = config.supabase.validate()
    
    return NextResponse.json({
      environment: process.env.NODE_ENV,
      supabase: {
        isConfigured: config.supabase.isConfigured(),
        validation: supabaseValidation,
        url: process.env.NEXT_PUBLIC_SUPABASE_URL ? '✅ Set' : '❌ Missing',
        anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? '✅ Set' : '❌ Missing'
      },
      siteUrl: config.getSiteUrl(),
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    return NextResponse.json({
      error: error.message,
      timestamp: new Date().toISOString()
    }, { status: 500 })
  }
} 