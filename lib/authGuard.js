import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

function bearerToken(request) {
  const header = request?.headers?.get?.('authorization') || request?.headers?.get?.('Authorization')
  if (!header) return null
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

/**
 * Require authentication for API routes.
 * Supports cookie session (Next.js) and Bearer token (extension / desktop clients).
 *
 * @param {Object} options
 * @param {Request} [options.request] - Incoming request for Bearer auth
 * @param {boolean} [options.requireAdmin=false] - If true, also checks profiles.role === 'admin'
 * @returns {Promise<{user: object, supabase: object, authMethod: string} | {error: NextResponse}>}
 */
export async function requireAuth({ requireAdmin = false, request = null } = {}) {
  const token = request ? bearerToken(request) : null

  if (token) {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      }
    )
    const { data: { user }, error } = await supabase.auth.getUser(token)
    if (error || !user) {
      return { error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) }
    }
    if (requireAdmin) {
      const admin = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
      )
      const { data: profile } = await admin.from('profiles').select('role').eq('id', user.id).single()
      if (!profile || profile.role !== 'admin') {
        return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
      }
    }
    return { user, supabase, authMethod: 'bearer' }
  }

  const cookieStore = await cookies()
  const supabase = createRouteHandlerClient({ cookies: () => cookieStore })
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error || !user) {
    return { error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) }
  }

  if (requireAdmin) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (!profile || profile.role !== 'admin') {
      return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
    }
  }

  return { user, supabase, authMethod: 'cookie' }
}
