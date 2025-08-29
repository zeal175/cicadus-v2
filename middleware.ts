import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

// Helper function for retry logic with exponential backoff
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number = 2,
  baseDelay: number = 200
): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (error: any) {
      if (attempt === maxRetries) {
        throw error
      }
      
      // Only retry on network errors
      if (error?.message?.includes('fetch failed') || 
          error?.message?.includes('network') ||
          error?.code === 'NETWORK_ERROR') {
        const delay = baseDelay * Math.pow(1.5, attempt)
        console.log(`🌐 Network error, retrying in ${delay}ms (attempt ${attempt + 1}/${maxRetries + 1})`)
        await new Promise(resolve => setTimeout(resolve, delay))
        continue
      }
      
      // Don't retry on other errors
      throw error
    }
  }
  throw new Error('Max retries exceeded')
}

export async function middleware(req: NextRequest) {
  const res = NextResponse.next()
  const supabase = createMiddlewareClient({ req, res })

  // Debug cookies
  const cookies = req.cookies
  const supabaseCookies = Array.from(cookies.getAll()).filter(cookie => 
    cookie.name.startsWith('sb-') || cookie.name.includes('supabase')
  )
  /*console.log('🍪 Supabase cookies found:', supabaseCookies.length, 
    supabaseCookies.map(cookie => cookie.name))*/

  // Validate Supabase configuration
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error('❌ Missing Supabase environment variables')
    return NextResponse.redirect(new URL('/login', req.url))
  }

  try {
    // Get session with error handling
    const sessionResult = await supabase.auth.getSession()
    
    // Debug the session result
    /*console.log('🔍 Raw session result:', {
      hasData: !!sessionResult.data,
      hasError: !!sessionResult.error,
      errorMessage: sessionResult.error?.message,
      sessionUser: sessionResult.data?.session?.user?.email,
      sessionExpiry: sessionResult.data?.session?.expires_at
    })*/
    
    if (sessionResult.error) {
      console.error('🔴 Session error:', sessionResult.error)
      // Clear any invalid session data
      await supabase.auth.signOut()
      const redirectUrl = req.nextUrl.clone()
      redirectUrl.pathname = '/login'
      return NextResponse.redirect(redirectUrl)
    }

    const { data: { session } } = sessionResult
    const pathname = req.nextUrl.pathname

    // Debug session state
    /*console.log('🔍 Session check:', {
      pathname,
      hasSession: !!session,
      sessionExpiry: session?.expires_at ? new Date(session.expires_at * 1000).toISOString() : 'none',
      isAuthCallback: pathname.startsWith('/auth/callback'),
      timestamp: new Date().toISOString()
    })*/

    // Check for internal requests (bypass auth)
    const isInternalRequest = req.headers.get('X-Internal-Request') === 'true' ||
      req.headers.get('X-Internal-Request') === 'true' || // Double check for case sensitivity
      req.headers.get('authorization')?.startsWith(`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`) ||
      req.headers.get('Authorization')?.startsWith(`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`);
    
    // Debug internal request detection
    if (pathname.startsWith('/api/citations/')) {
      console.log('🔍 Citation API request debug:', {
        pathname,
        xInternalRequest: req.headers.get('X-Internal-Request'),
        authorization: req.headers.get('Authorization')?.substring(0, 20) + '...',
        isInternalRequest,
        timestamp: new Date().toISOString()
      });
    }

    const isPublicRoute =
      ['/login', '/signup', '/auth/callback', '/debug-oauth', '/api/query-classifier', '/api/semantic/relationship', '/api/generateTitle', '/api/debug/env', '/api/debug/auth'].includes(pathname) ||
      pathname.startsWith('/auth/callback') || 
      pathname.startsWith('/auth/') ||
      pathname.startsWith('/api/debug/') ||
      pathname.startsWith('/api/notes') ||
      pathname.startsWith('/api/annotations') ||
      pathname.startsWith('/api/tags') ||
      pathname.startsWith('/api/citations') ||
      pathname.startsWith('/api/citationTree') ||
      pathname.startsWith('/api/citation-jobs/process') || // Allow background processing
      pathname.startsWith('/api/cron/') || // Allow cron triggers
      isInternalRequest

    // Production-specific logging
    if (process.env.NODE_ENV === 'production') {
      console.log({
        path: pathname,
        hasSession: !!session,
        isPublic: isPublicRoute,
        host: req.headers.get('host'),
        protocol: req.headers.get('x-forwarded-proto'),
        userAgent: req.headers.get('user-agent'),
        timestamp: new Date().toISOString()
      })
    }
    
    // Special debug logging for citation tree API
    if (pathname === '/api/citations/tree') {
      console.log('🌳 Citation Tree API Request Debug:', {
        pathname,
        hasSession: !!session,
        isPublic: isPublicRoute,
        isInternalRequest,
        xInternalRequest: req.headers.get('X-Internal-Request'),
        authorization: req.headers.get('Authorization')?.substring(0, 20) + '...',
        method: req.method,
        timestamp: new Date().toISOString()
      });
    }

    // Handle session refresh for long-running sessions (Vercel-optimized)
    if (session?.expires_at) {
      const sessionExpiry = new Date(session.expires_at * 1000)
      const now = new Date()
      const timeUntilExpiry = sessionExpiry.getTime() - now.getTime()
      
      // Only refresh if session expires in less than 10 minutes (reduced from 15)
      if (timeUntilExpiry < 10 * 60 * 1000) {
        try {
          // Vercel-optimized retry settings
          const maxRetries = 1; // Reduced retries
          const baseDelay = 100; // Faster delays
          
          const { data: { session: newSession }, error: refreshError } = await retryWithBackoff(
            () => supabase.auth.refreshSession(),
            maxRetries,
            baseDelay
          )
          
          if (refreshError) {
            // If refresh token is invalid, clear the session and redirect to login
            if (refreshError.message?.includes('refresh_token_not_found') || 
                refreshError.message?.includes('Invalid Refresh Token') ||
                refreshError.status === 400) {
              console.log('🚪 Invalid refresh token detected, clearing session')
              await supabase.auth.signOut()
              const redirectUrl = req.nextUrl.clone()
              redirectUrl.pathname = '/login'
              return NextResponse.redirect(redirectUrl)
            }
            throw refreshError
          }
          console.log('✅ Session refreshed successfully')
        } catch (refreshError: any) {
          console.error('❌ Session refresh failed after retries:', refreshError)
          
          // Handle network errors more gracefully
          if (refreshError?.message?.includes('fetch failed') || 
              refreshError?.message?.includes('network') ||
              refreshError?.code === 'NETWORK_ERROR') {
            console.log('🌐 Network error during session refresh, continuing with current session')
            // Don't redirect on network errors, let the user continue with current session
            return res
          }
          
          // Don't continue retrying if it's a client error
          if (refreshError?.status >= 400 && refreshError?.status < 500) {
            await supabase.auth.signOut()
            const redirectUrl = req.nextUrl.clone()
            redirectUrl.pathname = '/login'
            return NextResponse.redirect(redirectUrl)
          }
        }
      }
    }

    if (!session && !isPublicRoute) {
      // Special handling for auth callback - don't redirect immediately
      if (pathname.startsWith('/auth/callback')) {
        console.log('🔄 Auth callback detected, allowing to proceed')
        return res
      }
      
      // Special handling for root path after OAuth - give it time to establish session
      if (pathname === '/' && req.headers.get('referer')?.includes('/auth/callback')) {
        console.log('🔄 Root path after OAuth callback, allowing to proceed')
        return res
      }
      
      const redirectUrl = req.nextUrl.clone()
      redirectUrl.pathname = '/login'
      console.log('🔒 Redirecting to login:', {
        from: pathname,
        userAgent: req.headers.get('user-agent'),
        timestamp: new Date().toISOString()
      })
      return NextResponse.redirect(redirectUrl)
    }

    if (session && ['/login', '/signup'].includes(pathname) && !pathname.startsWith('/auth/callback')) {
      const redirectUrl = req.nextUrl.clone()
      redirectUrl.pathname = '/'
      return NextResponse.redirect(redirectUrl)
    }

    return res
  } catch (error) {
    console.error('❌ Critical middleware error:', error)
    // On critical error, clear session and redirect to login
    try {
      await supabase.auth.signOut()
    } catch (signOutError) {
      console.error('Failed to sign out after error:', signOutError)
    }
    const redirectUrl = req.nextUrl.clone()
    redirectUrl.pathname = '/login'
    return NextResponse.redirect(redirectUrl)
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|favicon.svg|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)'],
}
