import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

/**
 * Require authentication for API routes.
 * Optionally require admin role.
 *
 * @param {Object} options
 * @param {boolean} [options.requireAdmin=false] - If true, also checks profiles.role === 'admin'
 * @returns {Promise<{user: object, supabase: object} | {error: NextResponse}>}
 */
export async function requireAuth({ requireAdmin = false } = {}) {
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

  return { user, supabase }
}
