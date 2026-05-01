import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { isAllowedRedirect } from '@/lib/config'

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

// Dev: allow both localhost and 127.0.0.1 — Supabase cookies are host-scoped; mixing them drops the session
const ALLOWED_CORS_ORIGINS = process.env.NODE_ENV === 'development'
  ? ['https://app.cicadus.com', 'https://cicadus.com', 'http://localhost:3000', 'http://127.0.0.1:3000']
  : ['https://app.cicadus.com', 'https://cicadus.com']

function getCorsOrigin(req: NextRequest): string | null {
  const origin = req.headers.get('origin')
  if (!origin) return null
  return ALLOWED_CORS_ORIGINS.includes(origin) ? origin : null
}

function addCorsHeaders(res: NextResponse, req: NextRequest): NextResponse {
  const origin = getCorsOrigin(req)
  if (origin && req.nextUrl.pathname.startsWith('/api/')) {
    res.headers.set('Access-Control-Allow-Origin', origin)
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    res.headers.set('Access-Control-Max-Age', '86400')
  }
  return res
}

const SAFE_REDIRECT_BASE = process.env.NODE_ENV === 'development'
  ? 'http://localhost:3000'
  : 'https://app.cicadus.com'

function getSafeRedirectUrl(req: NextRequest, pathname: string): URL {
  const targetUrl = new URL(pathname, req.url)
  if (isAllowedRedirect(targetUrl.toString())) {
    return targetUrl
  }
  return new URL(pathname, SAFE_REDIRECT_BASE)
}

export async function middleware(req: NextRequest) {
  // Block debug endpoints in production (security)
  if (process.env.NODE_ENV === 'production' && req.nextUrl.pathname.startsWith('/api/debug/')) {
    const notFoundRes = NextResponse.json({ error: 'Not found' }, { status: 404 })
    return addCorsHeaders(notFoundRes, req)
  }

  const pathname = req.nextUrl.pathname

  // CORS preflight for API routes
  if (req.method === 'OPTIONS' && pathname.startsWith('/api/')) {
    const res = new NextResponse(null, { status: 200 })
    return addCorsHeaders(res, req)
  }

  const res = NextResponse.next()
  const supabase = createMiddlewareClient({ req, res })

  // Validate Supabase configuration
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error('❌ Missing Supabase environment variables')
    return NextResponse.redirect(getSafeRedirectUrl(req, '/login'))
  }

  try {
    const sessionResult = await supabase.auth.getSession()

    if (sessionResult.error) {
      const errMsg = sessionResult.error.message || ''
      const code = (sessionResult.error as { status?: number }).status
      const isInvalidRefresh =
        errMsg.includes('refresh_token_not_found') ||
        errMsg.includes('Invalid Refresh Token') ||
        errMsg.includes('JWT expired') ||
        code === 401

      if (isInvalidRefresh) {
        console.error('🔴 Session invalid, signing out:', sessionResult.error)
        await supabase.auth.signOut()
        return NextResponse.redirect(getSafeRedirectUrl(req, '/login'))
      }

      // Transient / unknown errors: do not wipe cookies (avoids logout on every cold dev run)
      console.warn('⚠️ Session check warning (non-fatal):', errMsg || sessionResult.error)
    }

    const { data: { session } } = sessionResult

    const isInternalRequest =
      req.headers.get('X-Internal-Request') === 'true' ||
      req.headers.get('authorization')?.startsWith(`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`) ||
      req.headers.get('Authorization')?.startsWith(`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`)

    const isPublicRoute =
      ['/login', '/signup', '/auth/callback', '/debug-oauth', '/api/generateTitle', '/api/query-classifier', '/api/semantic/relationship'].includes(pathname) ||
      pathname.startsWith('/auth/callback') ||
      pathname.startsWith('/auth/') ||
      pathname.startsWith('/api/debug/') ||
      pathname.startsWith('/api/citations') ||
      pathname.startsWith('/demo/') ||
      pathname.startsWith('/api/demo/') ||
      pathname.startsWith('/api/citation-jobs/process') ||
      pathname.startsWith('/api/cron/') ||
      isInternalRequest

    if (process.env.NODE_ENV === 'production') {
      console.log({ path: pathname, hasSession: !!session, isPublic: isPublicRoute })
    }

    // Session refresh is handled by client-side AuthContext
    // The middleware only checks for existing valid sessions

    if (!session && !isPublicRoute) {
      // Special handling for auth callback - don't redirect immediately
      if (pathname.startsWith('/auth/callback')) {
        console.log('🔄 Auth callback detected, allowing to proceed')
        return addCorsHeaders(res, req)
      }

      // Special handling for root path after OAuth - give it time to establish session
      if (pathname === '/' && req.headers.get('referer')?.includes('/auth/callback')) {
        console.log('🔄 Root path after OAuth callback, allowing to proceed')
        return addCorsHeaders(res, req)
      }

      console.log('🔒 Redirecting to login:', {
        from: pathname,
        userAgent: req.headers.get('user-agent'),
        timestamp: new Date().toISOString()
      })
      return NextResponse.redirect(getSafeRedirectUrl(req, '/login'))
    }

    if (session && ['/login', '/signup'].includes(pathname) && !pathname.startsWith('/auth/callback')) {
      return NextResponse.redirect(getSafeRedirectUrl(req, '/'))
    }

    return addCorsHeaders(res, req)
  } catch (error) {
    console.error('❌ Critical middleware error:', error)
    // In development, do not destroy auth cookies on transient failures (HMR / cold start)
    if (process.env.NODE_ENV === 'development') {
      return addCorsHeaders(NextResponse.next(), req)
    }
    try {
      await supabase.auth.signOut()
    } catch (signOutError) {
      console.error('Failed to sign out after error:', signOutError)
    }
    return NextResponse.redirect(getSafeRedirectUrl(req, '/login'))
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|favicon.svg|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)'],
}
