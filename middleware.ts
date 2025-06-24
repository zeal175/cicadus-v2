import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export async function middleware(req: NextRequest) {
  const res = NextResponse.next()
  const supabase = createMiddlewareClient({ req, res })

  const { data: { session } } = await supabase.auth.getSession()
  const pathname = req.nextUrl.pathname

  const isPublicRoute =
    ['/login', '/signup', '/auth/callback', '/api/query-classifier', '/api/semantic/relationship', '/api/generateTitle'].includes(pathname) ||
    pathname.startsWith('/auth/callback') || 
    pathname.startsWith('/api/notes') ||
    pathname.startsWith('/api/annotations') ||
    pathname.startsWith('/api/tags')

  console.log('🛣️ Path:', pathname)
  console.log('🧠 Session:', !!session)
  console.log('🪪 Public route?', isPublicRoute)

  if (!session && !isPublicRoute) {
    const redirectUrl = req.nextUrl.clone()
    redirectUrl.pathname = '/login'
    return NextResponse.redirect(redirectUrl)
  }

  if (session && ['/login', '/signup'].includes(pathname) && !pathname.startsWith('/auth/callback')) {
    const redirectUrl = req.nextUrl.clone()
    redirectUrl.pathname = '/'
    return NextResponse.redirect(redirectUrl)
  }

  return res
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|favicon.svg).*)'],
}
