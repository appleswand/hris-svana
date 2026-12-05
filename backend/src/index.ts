// Titik masuk Cloudflare Worker: CORS, autentikasi token, pencocokan rute, format error.
import { passwordPolicy, sha256Hex } from './crypto.ts'
import { runIfDue } from './jobs.ts'
import { API_SCOPES } from './developer.ts'
import { HttpError, first, json, run } from './http.ts'
import { assistantRoutes } from './routes/assistant.ts'
import { authRoutes } from './routes/auth.ts'
import { coreRoutes } from './routes/core.ts'
import { dailyRoutes } from './routes/daily.ts'
import { moduleRoutes } from './routes/modules.ts'
import { pushRoutes } from './channels.ts'
import { aiRoutes } from './ai.ts'
import { employeeRoutes } from './routes/employees.ts'
import { engagementRoutes } from './routes/engagement.ts'
import { featureRoutes } from './routes/features.ts'
import { enterpriseRoutes } from './routes/enterprise.ts'
import { governanceRoutes } from './routes/governance.ts'
import { growthRoutes } from './routes/growth.ts'
import { exportFile, peopleRoutes } from './routes/people.ts'
import { payrollRoutes } from './routes/payroll.ts'
import { requestRoutes } from './routes/requests.ts'
import { timeRoutes } from './routes/time.ts'
import { assertWritable, saasRoutes } from './routes/saas.ts'
import { now, serveSignedFile } from './shared.ts'
import type { Ctx, Env, Route, User } from './types.ts'

const PREFIX = '/api/v1'

const compiled = [...authRoutes, ...coreRoutes, ...employeeRoutes, ...timeRoutes, ...payrollRoutes, ...requestRoutes, ...peopleRoutes,
  ...assistantRoutes, ...growthRoutes, ...dailyRoutes, ...moduleRoutes, ...pushRoutes, ...aiRoutes, ...engagementRoutes, ...featureRoutes, ...enterpriseRoutes, ...governanceRoutes, ...saasRoutes].map((route) => ({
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
  const token = req.headers.get('Authorization')?.match(/^Bearer ((?:hris|sv)_[\w-]+)$/)?.[1]
  if (!token) return null
  const hash = await sha256Hex(token)
  if (token.startsWith('sv_')) {
    const key = await env.DB.prepare('SELECT * FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL').bind(hash).first<Record<string, string>>()
    if (!key) return null
    await env.DB.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').bind(now(), key.id).run()
    return { id: key.id, company_id: key.company_id, employee_id: null, role: 'admin_hr', full_name: `Kunci API ${key.name}`, scopes: JSON.parse(key.scopes_json) }
  }
  const user = await env.DB.prepare(`SELECT u.id, u.company_id, u.employee_id, u.role, u.full_name, u.must_change_password, t.id token_id FROM api_tokens t
    JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > ?) AND u.active = 1`)
    .bind(hash, now()).first<User & { token_id: string }>()
  if (user) await env.DB.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?').bind(now(), user.token_id).run()
  return user
}

// Dicatat sebagai audit: setiap perubahan oleh pengguna masuk, kecuali yang anonim/publik dan yang hanya menghitung.
const NO_AUDIT = new Set(['/assistant/messages', '/wallet/ewa/quotes', '/simulations/preview', '/notifications/:id/read'])

async function audit(c: Ctx, route: Route, result: unknown) {
  const segments = route.path.split('/').filter((s) => s && s !== 'draft')
  const last = segments.at(-1)!
  const action = c.req.method === 'DELETE' ? 'hapus' : c.req.method === 'POST' ? (segments.length > 1 && !last.startsWith(':') ? last : 'buat') : 'ubah'
  let id = c.params.id ?? c.params.employee_id ?? ''
  if (!id) {
    const data = result instanceof Response ? await result.clone().json().catch(() => null) : result
    id = typeof (data as { id?: unknown } | null)?.id === 'string' ? (data as { id: string }).id : ''
  }
  const org = segments[0] === 'employees' && id ? (await first(c, 'SELECT COALESCE(entity_id, company_id) e FROM employees WHERE id = ?', id))?.e ?? null : null
  await run(c, `INSERT INTO audit_logs (id, company_id, at, actor_id, actor_name, action, entity, entity_id, org_entity_id, ip, summary)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, crypto.randomUUID(), c.user.company_id, now(), c.user.id, c.user.full_name, action, segments[0], id, org,
  c.req.headers.get('CF-Connecting-IP') ?? '', `${c.req.method} ${route.path}`)
}

async function handle(req: Request, env: Env, wait?: Ctx['wait']): Promise<Response> {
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
  // Kata sandi sementara harus diganti dulu sebelum fitur lain bisa dipakai.
  if (user?.must_change_password && !['GET /me', 'POST /auth/password', 'POST /auth/logout'].includes(`${req.method} ${route.path}`)) {
    return json({ error: { code: 'wajib_ganti_kata_sandi', message: 'Ganti kata sandi sementara Anda terlebih dahulu.' } }, 403)
  }
  if (user?.scopes && !(req.method === 'GET' && user.scopes.some((s) => API_SCOPES[s]?.test(path)))) {
    return json({ error: { code: 'di_luar_cakupan_kunci', message: 'Kunci API ini tidak punya akses ke alamat tersebut.' } }, 403)
  }
  if (route.roles && (!user || !route.roles.includes(user.role))) return json({ error: { code: 'dilarang', message: 'Anda tidak punya akses ke fitur ini.' } }, 403)

  const params = Object.fromEntries(Object.entries(pattern.exec(path)!.groups ?? {}).map(([k, v]) => [k, decodeURIComponent(v)]))
  const ctx: Ctx = { env, req, url, params, user: user!, wait }
  // Paket langganan habis: baca tetap boleh, ubah ditolak. Keluar dan ganti kata sandi tetap boleh.
  if (user && req.method !== 'GET' && !['POST /auth/password', 'POST /auth/logout'].includes(`${req.method} ${route.path}`)) await assertWritable(ctx)
  const result = await route.handler(ctx)
  if (req.method !== 'GET' && user && !route.public && !route.optionalAuth && !NO_AUDIT.has(route.path)) {
    await audit(ctx, route, result).catch((error) => console.error('audit', error))
  }
  return result instanceof Response ? result : json(result)
}

export default {
  // Cron Trigger harian (scripts/pasang.sh menambahkan jadwalnya): alpa otomatis, masa simpan selfie, cadangan database.
  scheduled(_event: unknown, env: Env, exec?: { waitUntil(job: Promise<unknown>): void }) {
    const job = runIfDue(env)
    exec?.waitUntil(job)
    return job
  },
  async fetch(req: Request, env: Env, exec?: { waitUntil(job: Promise<unknown>): void }): Promise<Response> {
    if (env.PASSWORD_ITERATIONS) passwordPolicy.iterations = Math.min(100_000, Math.max(10_000, Number(env.PASSWORD_ITERATIONS) || 100_000))
    const headers = cors(env, req)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    exec?.waitUntil(runIfDue(env).catch((error) => console.error('tugas harian gagal', error)))
    let response: Response
    try {
      response = await handle(req, env, exec ? (job) => exec.waitUntil(job) : undefined)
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
