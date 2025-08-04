import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function GET(request) {
  try {
    const cookieStore = await cookies()
    const allCookies = cookieStore.getAll()
    
    return NextResponse.json({
      totalCookies: allCookies.length,
      cookies: allCookies.map(cookie => ({
        name: cookie.name,
        value: cookie.value.substring(0, 50) + (cookie.value.length > 50 ? '...' : ''),
        path: cookie.path,
        domain: cookie.domain,
        secure: cookie.secure,
        httpOnly: cookie.httpOnly
      })),
      headers: {
        host: request.headers.get('host'),
        origin: request.headers.get('origin'),
        referer: request.headers.get('referer')
      },
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    return NextResponse.json({
      error: error.message,
      timestamp: new Date().toISOString()
    }, { status: 500 })
  }
} 