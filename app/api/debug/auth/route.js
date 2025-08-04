import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function GET() {
  try {
    // Add timeout to prevent 504 errors
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Request timeout')), 3000) // Reduced to 3 seconds
    })
    
    const cookieStore = await cookies()
    const supabase = createRouteHandlerClient({ cookies: () => cookieStore })
    
    // Get all cookies for debugging
    const allCookies = cookieStore.getAll()
    const supabaseCookies = allCookies.filter(cookie => 
      cookie.name.startsWith('sb-') || cookie.name.includes('supabase')
    )
    
    const sessionPromise = supabase.auth.getSession()
    
    // Race between timeout and session fetch
    const { data: { session }, error } = await Promise.race([
      sessionPromise,
      timeoutPromise
    ])
    
    return NextResponse.json({
      hasSession: !!session,
      sessionExpiry: session?.expires_at ? new Date(session.expires_at * 1000).toISOString() : null,
      user: session?.user ? {
        id: session.user.id,
        email: session.user.email,
        emailConfirmed: session.user.email_confirmed_at
      } : null,
      error: error?.message || null,
      cookies: {
        total: allCookies.length,
        supabase: supabaseCookies.length,
        supabaseNames: supabaseCookies.map(c => c.name)
      },
      environment: {
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ? '✅ Set' : '❌ Missing',
        supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? '✅ Set' : '❌ Missing',
        nodeEnv: process.env.NODE_ENV
      },
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    return NextResponse.json({
      error: error.message,
      timeout: error.message.includes('timeout'),
      timestamp: new Date().toISOString()
    }, { status: error.message.includes('timeout') ? 504 : 500 })
  }
} 