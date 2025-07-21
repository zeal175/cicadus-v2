import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export async function middleware(req: NextRequest) {
  const res = NextResponse.next()
  const supabase = createMiddlewareClient({ req, res })

  try {
    // Get session with error handling
    const sessionResult = await supabase.auth.getSession()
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

    const isPublicRoute =
      ['/login', '/signup', '/auth/callback', '/debug-oauth', '/api/query-classifier', '/api/semantic/relationship', '/api/generateTitle'].includes(pathname) ||
      pathname.startsWith('/auth/callback') || 
      pathname.startsWith('/api/notes') ||
      pathname.startsWith('/api/annotations') ||
      pathname.startsWith('/api/tags') ||
      pathname.startsWith('/api/citations') ||
      pathname.startsWith('/api/citationTree')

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

    // Handle session refresh for long-running sessions
    if (session?.expires_at) {
      const sessionExpiry = new Date(session.expires_at * 1000)
      const now = new Date()
      const timeUntilExpiry = sessionExpiry.getTime() - now.getTime()
      
      // If session expires in less than 1 hour, try to refresh it
      if (timeUntilExpiry < 60 * 60 * 1000) {
        try {
          const { data: { session: newSession }, error: refreshError } = await supabase.auth.refreshSession()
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
          console.error('❌ Session refresh failed:', refreshError)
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
