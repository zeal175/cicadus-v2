import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export async function middleware(req: NextRequest) {
  const res = NextResponse.next()

  // Bind the request/response to Supabase
  const supabase = createMiddlewareClient({ req, res })

  // This attaches the session to res.cookies
  const {
    data: { session },
  } = await supabase.auth.getSession()

  const publicRoutes = [
    '/login',
    '/signup',
    '/auth/callback',
    '/api/query-classifier',
    '/api/semantic/relationship',
    '/api/generateTitle',
  ]

  const pathname = req.nextUrl.pathname
  const isPublicRoute = publicRoutes.some(route =>
    pathname === route || pathname.startsWith(`${route}/`)
  )
  
  if (!session && !isPublicRoute) {
    const redirectUrl = req.nextUrl.clone()
    redirectUrl.pathname = '/login'
    return NextResponse.redirect(redirectUrl)
  }

  if (session && ['/login', '/signup'].includes(pathname)) {
    const redirectUrl = req.nextUrl.clone()
    redirectUrl.pathname = '/'
    return NextResponse.redirect(redirectUrl)
  }

  return res
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|favicon.svg).*)'],
}
