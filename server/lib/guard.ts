import { createHash, timingSafeEqual } from 'node:crypto'

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

/** Only the dashboard's own address (ALLOWED_ORIGIN) and local dev may call this from a browser. */
export function cors(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') ?? ''
  const allowed = (process.env.ALLOWED_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const ok = allowed.includes(origin) || LOCAL.test(origin)
  return {
    vary: 'origin',
    ...(ok && {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type, x-passcode',
      'access-control-max-age': '86400',
    }),
  }
}

const hash = (s: string) => createHash('sha256').update(s).digest()

export function fail(request: Request, status: number, error: string) {
  return Response.json({ error }, { status, headers: cors(request) })
}

/** Returns a ready-to-send error, or null when the caller is allowed in. */
export function lockedOut(request: Request): Response | null {
  const real = process.env.PASSCODE
  if (!real) return fail(request, 500, 'The server has no PASSCODE set yet.')
  if (!process.env.ANTHROPIC_API_KEY) return fail(request, 500, 'The server has no ANTHROPIC_API_KEY set yet.')
  const given = request.headers.get('x-passcode') ?? ''
  if (!timingSafeEqual(hash(given), hash(real))) return fail(request, 401, 'Wrong passcode. Fix it in Settings.')
  return null
}
