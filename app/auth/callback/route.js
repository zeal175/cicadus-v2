import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { getSafeRedirectBase } from '@/lib/config'

// Prefer request origin in production so redirect stays on same host (avoids NEXT_PUBLIC_SITE_URL mismatch)
// Validated against allowlist to prevent open redirect attacks
function getRedirectBase(request) {
  try {
    const requestUrl = new URL(request.url)
    if (requestUrl.origin && requestUrl.origin !== 'null') {
      return getSafeRedirectBase(requestUrl.origin)
    }
  } catch (_) {}
  return process.env.NODE_ENV === 'development'
    ? 'http://localhost:3000'
    : (process.env.NEXT_PUBLIC_SITE_URL || 'https://app.cicadus.com')
}

function noIndexRedirect(url) {
  const response = NextResponse.redirect(url)
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  return response
}

export async function GET(request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const error = requestUrl.searchParams.get('error')
  const baseUrl = getRedirectBase(request)

  console.log('🔄 OAuth callback received:', {
    hasCode: !!code,
    hasError: !!error,
    error,
    baseUrl,
    url: requestUrl.toString()
  })

  if (error) {
    console.error('❌ OAuth error received:', error)
    return noIndexRedirect(new URL(`/login?error=${encodeURIComponent(error)}`, baseUrl))
  }

  if (code) {
    try {
      const cookieStore = await cookies()
      const supabase = createRouteHandlerClient({ cookies: () => cookieStore })
      
      console.log('🔄 Processing OAuth callback with code:', code.substring(0, 8) + '...')
      
      const { data: { session: beforeSession } } = await supabase.auth.getSession()
      console.log('📋 Session before exchange:', !!beforeSession)
      
      const allCookies = cookieStore.getAll()
      const supabaseCookies = allCookies.filter(cookie => 
        cookie.name.startsWith('sb-') || cookie.name.includes('supabase')
      )
      console.log('🍪 Cookies before exchange:', supabaseCookies.map(c => c.name))
      
      const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
      
      if (exchangeError) {
        console.error('❌ OAuth exchange error (production: check redirect URL and Supabase config):', exchangeError.message, exchangeError.status, exchangeError.code)
        return noIndexRedirect(new URL('/login?error=auth_failed', baseUrl))
      }
      
      console.log('✅ OAuth exchange successful')
      console.log('📋 Session after exchange:', !!data.session)
      console.log('👤 User email:', data.session?.user?.email)
      
      // Check session after exchange
      const { data: { session: afterSession } } = await supabase.auth.getSession()
      console.log('📋 Session after getSession:', !!afterSession)
      
      // Check cookies after exchange
      const allCookiesAfter = cookieStore.getAll()
      const supabaseCookiesAfter = allCookiesAfter.filter(cookie => 
        cookie.name.startsWith('sb-') || cookie.name.includes('supabase')
      )
      console.log('🍪 Cookies after exchange:', supabaseCookiesAfter.map(c => c.name))
      
      // Small delay to ensure session is properly set
      await new Promise(resolve => setTimeout(resolve, 100))
      
    } catch (err) {
      console.error('❌ OAuth callback exception:', err)
      return noIndexRedirect(new URL('/login?error=auth_failed', baseUrl))
    }
  } else {
    console.log('⚠️ No code received in OAuth callback')
  }

  console.log('🔄 Redirecting to:', baseUrl)
  return noIndexRedirect(baseUrl)
} 