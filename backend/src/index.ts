// Titik masuk Cloudflare Worker: CORS, autentikasi token, pencocokan rute, format error.
import { sha256Hex } from './crypto.ts'
import { HttpError, json } from './http.ts'
import { assistantRoutes } from './routes/assistant.ts'
import { coreRoutes } from './routes/core.ts'
import { employeeRoutes } from './routes/employees.ts'
import { engagementRoutes } from './routes/engagement.ts'
import { featureRoutes } from './routes/features.ts'
import { growthRoutes } from './routes/growth.ts'
import { exportFile, peopleRoutes } from './routes/people.ts'
import { payrollRoutes } from './routes/payroll.ts'
import { requestRoutes } from './routes/requests.ts'
import { timeRoutes } from './routes/time.ts'
import { now, serveSignedFile } from './shared.ts'
import type { Ctx, Env, Route, User } from './types.ts'

const PREFIX = '/api/v1'

const compiled = [...coreRoutes, ...employeeRoutes, ...timeRoutes, ...payrollRoutes, ...requestRoutes, ...peopleRoutes,
  ...assistantRoutes, ...growthRoutes, ...engagementRoutes, ...featureRoutes].map((route) => ({
  route,
  pattern: new RegExp('^' + route.path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'),
}))

function cors(env: Env, req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean)
  if (!allowed.includes(origin) && !allowed.includes('*')) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

async function authenticate(env: Env, req: Request): Promise<User | null> {
  const token = req.headers.get('Authorization')?.match(/^Bearer (hris_[\w-]+)$/)?.[1]
  if (!token) return null
  const hash = await sha256Hex(token)
  const user = await env.DB.prepare(`SELECT u.id, u.company_id, u.employee_id, u.role, u.full_name, t.id token_id FROM api_tokens t
    JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND t.revoked_at IS NULL AND u.active = 1`).bind(hash).first<User & { token_id: string }>()
  if (user) await env.DB.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?').bind(now(), user.token_id).run()
  return user
}

async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url)
  if (!url.pathname.startsWith(PREFIX)) return json({ error: { code: 'tidak_ditemukan', message: 'Alamat tidak dikenal.' } }, 404)
  const path = url.pathname.slice(PREFIX.length) || '/'
  if (path === '/health') return json({ ok: true })
  if (path === '/files' && req.method === 'GET') return serveSignedFile(env, url, exportFile)

  const matches = compiled.filter(({ pattern }) => pattern.test(path))
  const match = matches.find(({ route }) => route.method === req.method)
  if (!match) {
    return matches.length
      ? json({ error: { code: 'metode_tidak_didukung', message: 'Metode tidak didukung untuk alamat ini.' } }, 405)
      : json({ error: { code: 'tidak_ditemukan', message: 'Alamat tidak dikenal.' } }, 404)
  }
  const { route, pattern } = match
  const user = route.public ? null : await authenticate(env, req)
  if (!route.public && !route.optionalAuth && !user) return json({ error: { code: 'tidak_berwenang', message: 'Sesi tidak berlaku. Silakan masuk kembali.' } }, 401)
  if (route.roles && (!user || !route.roles.includes(user.role))) return json({ error: { code: 'dilarang', message: 'Anda tidak punya akses ke fitur ini.' } }, 403)

  const params = Object.fromEntries(Object.entries(pattern.exec(path)!.groups ?? {}).map(([k, v]) => [k, decodeURIComponent(v)]))
  const ctx: Ctx = { env, req, url, params, user: user! }
  const result = await route.handler(ctx)
  return result instanceof Response ? result : json(result)
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const headers = cors(env, req)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    let response: Response
    try {
      response = await handle(req, env)
    } catch (error) {
      if (error instanceof HttpError) {
        response = json({ error: { code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) } }, error.status)
      } else {
        console.error(error)
        response = json({ error: { code: 'kesalahan_server', message: 'Terjadi kesalahan di server. Silakan coba lagi.' } }, 500)
      }
    }
    const out = new Response(response.body, response)
    for (const [key, value] of Object.entries(headers)) out.headers.set(key, value)
    out.headers.set('X-Content-Type-Options', 'nosniff')
    return out
  },
}
