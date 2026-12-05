// Fungsi bersama antar-rute: hak akses per karyawan, tautan berkas bertanda tangan, idempotensi.
import { hmac, newToken, sha256Hex } from './crypto.ts'
import { all, fail, first, isAdmin, json, run } from './http.ts'
import { deliverChannels } from './channels.ts'
import type { Ctx, Env, Row } from './types.ts'
import { jakartaStamp } from './rules/time.ts'

export const now = () => jakartaStamp()

/** Token akses baru (hanya hash yang disimpan). Dengan `days`, token berkedaluwarsa (sesi login). */
export async function issueToken(c: Ctx, userId: string, days?: number) {
  const token = newToken()
  await run(c, 'INSERT INTO api_tokens (id, user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    crypto.randomUUID(), userId, await sha256Hex(token), now(), days ? jakartaStamp(Date.now() + days * 86_400_000) : null)
  return token
}

/** Klausa WHERE untuk karyawan yang boleh dilihat pengguna: admin semua, manajer timnya, karyawan dirinya. */
export function employeeScope(c: Ctx, column = 'e.id') {
  if (isAdmin(c)) return { sql: '1 = 1', args: [] as unknown[] }
  if (!c.user.employee_id) return { sql: '1 = 0', args: [] as unknown[] }
  if (c.user.role === 'manajer') {
    return { sql: `(${column} = ? OR ${column} IN (SELECT id FROM employees WHERE manager_id = ?))`, args: [c.user.employee_id, c.user.employee_id] }
  }
  return { sql: `${column} = ?`, args: [c.user.employee_id] }
}

export async function loadEmployee(c: Ctx, id: string) {
  const scope = employeeScope(c)
  const row = await first(c, `SELECT e.* FROM employees e WHERE e.id = ? AND e.company_id = ? AND ${scope.sql}`, id, c.user.company_id, ...scope.args)
  return row ?? fail(404, 'tidak_ditemukan', 'Karyawan tidak ditemukan.')
}

/** Penyetuju: admin, atau manajer langsung karyawan itu. Tidak boleh menyetujui pengajuan sendiri. */
export async function assertApprover(c: Ctx, employeeId: string) {
  if (employeeId === c.user.employee_id) fail(403, 'dilarang', 'Anda tidak bisa menyetujui pengajuan sendiri.')
  if (isAdmin(c)) return
  const row = await first(c, 'SELECT manager_id FROM employees WHERE id = ? AND company_id = ?', employeeId, c.user.company_id)
  if (c.user.role !== 'manajer' || row?.manager_id !== c.user.employee_id) fail(403, 'dilarang', 'Hanya atasan langsung atau Admin HR yang bisa memutuskan.')
}

export const ownEmployeeId = (c: Ctx) => c.user.employee_id ?? fail(403, 'bukan_karyawan', 'Akun ini tidak terhubung dengan data karyawan.')

/** Tautan berkas di R2 yang berlaku sementara, aman dipakai di <img src>. */
export async function signedUrl(c: Ctx, key: string | null | unknown, seconds = 86_400) {
  if (typeof key !== 'string' || !key) return null
  const exp = Math.floor(Date.now() / 1000) + seconds
  const sig = await hmac(`${key}:${exp}`, c.env.SIGNING_KEY)
  return `${c.url.origin}/api/v1/files?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`
}

export async function serveSignedFile(env: Env, url: URL, generate: (env: Env, key: string) => Promise<Response>) {
  const key = url.searchParams.get('key') ?? ''
  const exp = Number(url.searchParams.get('exp'))
  const sig = url.searchParams.get('sig') ?? ''
  if (!key || !(exp > Date.now() / 1000) || sig !== await hmac(`${key}:${exp}`, env.SIGNING_KEY)) {
    return json({ error: { code: 'tautan_tidak_berlaku', message: 'Tautan berkas tidak berlaku.' } }, 403)
  }
  if (key.startsWith('export/')) return generate(env, key)
  const object = await env.FILES.get(key)
  if (!object) return json({ error: { code: 'tidak_ditemukan', message: 'Berkas tidak ditemukan.' } }, 404)
  return new Response(object.body, {
    // sandbox: berkas unggahan (mis. HTML) tidak bisa menjalankan skrip di domain API.
    headers: { 'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream', 'Cache-Control': 'private, max-age=3600', 'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" },
  })
}

export async function storeUpload(c: Ctx, file: unknown, prefix: string, { image = false, maxMb = 5 } = {}) {
  if (!(file instanceof File) || file.size === 0) return null
  if (file.size > maxMb * 1024 * 1024) fail(422, 'berkas_terlalu_besar', `Ukuran berkas maksimal ${maxMb} MB.`)
  if (image && !file.type.startsWith('image/')) fail(422, 'bukan_gambar', 'Berkas harus berupa gambar.')
  const ext = (file.name.match(/\.(\w{1,5})$/)?.[1] ?? 'bin').toLowerCase()
  const key = `${c.user.company_id}/${prefix}/${crypto.randomUUID()}.${ext}`
  await c.env.FILES.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type || 'application/octet-stream' } })
  return key
}

/** Header Idempotency-Key: permintaan yang sama dikirim ulang (antrean offline) mendapat jawaban yang sama. */
export async function idempotent(c: Ctx, action: () => Promise<unknown>) {
  const key = c.req.headers.get('Idempotency-Key')
  if (!key) return action()
  const saved = await first(c, 'SELECT status, body FROM idempotency WHERE user_id = ? AND key = ?', c.user.id, key)
  if (saved) return json(JSON.parse(String(saved.body)), Number(saved.status))
  const result = await action()
  await run(c, 'INSERT OR IGNORE INTO idempotency (user_id, key, status, body, created_at) VALUES (?, ?, 200, ?, ?)',
    c.user.id, key, JSON.stringify(result), now())
  return result
}

export async function ruleValue(c: Ctx, key: string, date: string) {
  const row = await first(c, 'SELECT value FROM rule_values WHERE key = ? AND effective_from <= ? ORDER BY effective_from DESC LIMIT 1', key, date)
  return row ? Number(row.value) : fail(500, 'aturan_kosong', `Nilai aturan "${key}" belum diisi.`)
}

export async function notify(c: Ctx, userIds: string[], title: string, bodyText: string, link: string | null, companyId = c.user.company_id) {
  const at = now()
  for (const userId of userIds) {
    await run(c, 'INSERT INTO notifications (id, company_id, user_id, title, body, link, read, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
      crypto.randomUUID(), companyId, userId, title, bodyText, link, at)
  }
  if (userIds.length && companyId === c.user?.company_id) await deliverChannels(c, userIds, { title, body: bodyText, link })
  // Teruskan ke webhook (untuk WhatsApp/email lewat layanan pihak ketiga). Impor dinamis: developer.ts mengimpor modul ini.
  if (userIds.length && companyId === c.user?.company_id
    && await first(c, "SELECT 1 x FROM webhooks WHERE company_id = ? AND active = 1 AND events_json LIKE '%notification.created%'", companyId)) {
    const { emit } = await import('./developer.ts')
    for (const userId of userIds) {
      const contact = await first(c, 'SELECT e.phone_wa, e.email, u.login FROM users u LEFT JOIN employees e ON e.id = u.employee_id WHERE u.id = ?', userId)
      await emit(c, 'notification.created', { user_id: userId, title, body: bodyText, link, phone_wa: contact?.phone_wa || null, email: contact?.email ?? null, login: contact?.login ?? null })
    }
  }
}

export const adminUsers = async (c: Ctx, companyId = c.user.company_id) =>
  (await all<{ id: string }>(c, "SELECT id FROM users WHERE company_id = ? AND active = 1 AND role IN ('admin_hr', 'owner')", companyId)).map((row) => row.id)

export const usersOfEmployees = async (c: Ctx, employeeIds: string[]) => employeeIds.length
  ? (await all<{ id: string }>(c, `SELECT id FROM users WHERE active = 1 AND company_id = ? AND employee_id IN (${employeeIds.map(() => '?').join(',')})`,
    c.user.company_id, ...employeeIds)).map((row) => row.id)
  : []

export const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!))

/** Dokumen HTML sederhana (surat, sertifikat, bukti) di R2; dibuka lewat signedUrl yang ber-CSP sandbox. */
export async function storeHtml(c: Ctx, folder: string, title: string, paragraphs: string[]) {
  const html = `<!doctype html><html lang="id"><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px;line-height:1.6;color:#1c2430}</style>
<h1>${esc(title)}</h1>${paragraphs.map((line) => `<p>${esc(line) || '&nbsp;'}</p>`).join('')}</html>`
  const key = `${c.user.company_id}/${folder}/${crypto.randomUUID()}.html`
  await c.env.FILES.put(key, new TextEncoder().encode(html).buffer as ArrayBuffer, { httpMetadata: { contentType: 'text/html; charset=utf-8' } })
  return key
}

export const pick = (data: Row, keys: string[]) => Object.fromEntries(keys.filter((key) => data[key] !== undefined).map((key) => [key, data[key]]))
