import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function GET(request) {
  try {
    const requestUrl = new URL(request.url)
    const code = requestUrl.searchParams.get('code')
    const error = requestUrl.searchParams.get('error')
    const errorDescription = requestUrl.searchParams.get('error_description')

    console.log('🔄 Server-side OAuth callback:', {
      hasCode: !!code,
      error,
      errorDescription,
      origin: requestUrl.origin,
    })

    if (error) {
      console.error('❌ OAuth error from provider:', error, errorDescription)
      return NextResponse.redirect(
        `${requestUrl.origin}/login?error=${encodeURIComponent(errorDescription || error)}`
      )
    }

    if (code) {
      const cookieStore = cookies()
      const supabase = createRouteHandlerClient({ cookies: () => cookieStore })
      
      console.log('🔄 Server-side: Exchanging code for session...')
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)

      if (exchangeError) {
        console.error('❌ Server-side OAuth exchange error:', exchangeError.message)
        return NextResponse.redirect(
          `${requestUrl.origin}/login?error=${encodeURIComponent(exchangeError.message)}`
        )
      }

      console.log('✅ Server-side OAuth exchange successful')
      return NextResponse.redirect(`${requestUrl.origin}/`)
    }

    // No code and no error - redirect to login
    console.warn('⛔ Server-side: No code or error in callback')
    return NextResponse.redirect(`${requestUrl.origin}/login`)

  } catch (err) {
    console.error('❌ Server-side OAuth callback error:', err)
    const requestUrl = new URL(request.url)
    return NextResponse.redirect(
      `${requestUrl.origin}/login?error=${encodeURIComponent('Authentication failed. Please try again.')}`
    )
  }
} 