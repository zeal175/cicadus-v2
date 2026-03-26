import { NextResponse } from 'next/server'

/**
 * Centralized API error handler.
 * Logs full error details server-side, returns generic message to client.
 *
 * @param {Error} error - The caught error
 * @param {string} context - Route/context name for logging (e.g. 'chat', 'research')
 * @returns {NextResponse} - JSON response with generic error message
 */
export function handleApiError(error, context = '') {
  // Log full error server-side
  console.error(`[API Error] ${context}:`, {
    message: error?.message,
    stack: error?.stack,
    code: error?.code,
    status: error?.status,
    timestamp: new Date().toISOString(),
  })

  // Return generic message to client
  const status = error?.status || error?.statusCode || 500
  const clientMessage =
    status === 401
      ? 'Authentication required'
      : status === 403
        ? 'Forbidden'
        : status === 404
          ? 'Not found'
          : status === 429
            ? 'Too many requests'
            : 'Something went wrong'

  return NextResponse.json({ error: clientMessage }, { status: Number(status) })
}
