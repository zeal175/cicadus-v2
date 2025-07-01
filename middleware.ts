import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export async function middleware(req: NextRequest) {
  const res = NextResponse.next()
  const supabase = createMiddlewareClient({ req, res })

  try {
    const { data: { session } } = await supabase.auth.getSession()
    const pathname = req.nextUrl.pathname

    const isPublicRoute =
      ['/login', '/signup', '/auth/callback', '/debug-oauth', '/api/query-classifier', '/api/semantic/relationship', '/api/generateTitle'].includes(pathname) ||
      pathname.startsWith('/auth/callback') || 
      pathname.startsWith('/api/notes') ||
      pathname.startsWith('/api/annotations') ||
      pathname.startsWith('/api/tags') ||
      pathname.startsWith('/api/citations') ||
      pathname.startsWith('/api/citationTree')

    // Enhanced logging for production debugging
    console.log('🛣️ Middleware - Path:', pathname)
    console.log('🧠 Middleware - Session exists:', !!session)
    console.log('🪪 Middleware - Public route?', isPublicRoute)
    console.log('🌐 Middleware - Host:', req.headers.get('host'))
    console.log('🔗 Middleware - Protocol:', req.headers.get('x-forwarded-proto') || 'http')

    if (!session && !isPublicRoute) {
      const redirectUrl = req.nextUrl.clone()
      redirectUrl.pathname = '/login'
      console.log('🔒 Middleware - Redirecting to login:', redirectUrl.toString())
      return NextResponse.redirect(redirectUrl)
    }

    if (session && ['/login', '/signup'].includes(pathname) && !pathname.startsWith('/auth/callback')) {
      const redirectUrl = req.nextUrl.clone()
      redirectUrl.pathname = '/'
      console.log('✅ Middleware - Already authenticated, redirecting to home:', redirectUrl.toString())
      return NextResponse.redirect(redirectUrl)
    }

    return res
  } catch (error) {
    console.error('❌ Middleware error:', error)
    // On error, allow the request to continue to avoid breaking the app
    return res
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|favicon.svg|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)'],
}
