import { cors, lockedOut } from '../lib/guard.js'

export function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: cors(request) })
}

export function GET(request: Request) {
  return lockedOut(request) ?? Response.json({ ok: true }, { headers: cors(request) })
}
