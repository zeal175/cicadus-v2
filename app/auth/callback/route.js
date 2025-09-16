import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// Helper function to get the correct site URL
function getSiteUrl() {
  return process.env.NODE_ENV === 'development' 
    ? 'http://localhost:3000' 
    : (process.env.NEXT_PUBLIC_SITE_URL || 'https://app.cicadus.com')
}

export async function GET(request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const error = requestUrl.searchParams.get('error')

  console.log('🔄 OAuth callback received:', {
    hasCode: !!code,
    hasError: !!error,
    error,
    url: requestUrl.toString()
  })

  if (error) {
    console.error('❌ OAuth error received:', error)
    return NextResponse.redirect(new URL(`/login?error=${error}`, getSiteUrl()))
  }

  if (code) {
    try {
      const cookieStore = await cookies()
      const supabase = createRouteHandlerClient({ cookies: () => cookieStore })
      
      console.log('🔄 Processing OAuth callback with code:', code.substring(0, 8) + '...')
      
      // Check session before exchange
      const { data: { session: beforeSession } } = await supabase.auth.getSession()
      console.log('📋 Session before exchange:', !!beforeSession)
      
      // Check cookies before exchange
      const allCookies = cookieStore.getAll()
      const supabaseCookies = allCookies.filter(cookie => 
        cookie.name.startsWith('sb-') || cookie.name.includes('supabase')
      )
      console.log('🍪 Cookies before exchange:', supabaseCookies.map(c => c.name))
      
      const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
      
      if (exchangeError) {
        console.error('❌ OAuth exchange error:', exchangeError)
        return NextResponse.redirect(new URL('/login?error=auth_failed', getSiteUrl()))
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
      
    } catch (error) {
      console.error('❌ OAuth callback exception:', error)
      return NextResponse.redirect(new URL('/login?error=auth_failed', getSiteUrl()))
    }
  } else {
    console.log('⚠️ No code received in OAuth callback')
  }

  // URL to redirect to after sign in process completes
  const siteUrl = getSiteUrl()
  console.log('🔄 Redirecting to:', siteUrl)
  return NextResponse.redirect(siteUrl)
} 