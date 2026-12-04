// Masuk dengan email/nomor WhatsApp + kata sandi, sesi 30 hari, ganti kata sandi, dan kelola akun oleh Admin HR.
import { hashPassword, tempPassword, verifyPassword } from '../crypto.ts'
import { ADMIN, body, bool, fail, first, json, notFound, run } from '../http.ts'
import { jakartaStamp } from '../rules/time.ts'
import { issueToken, now } from '../shared.ts'
import type { Ctx, Role, Route } from '../types.ts'

const SESSION_DAYS = 30
const MAX_FAILS = 5
const LOCK_MINUTES = 15
const ROLES: Role[] = ['karyawan', 'manajer', 'admin_hr', 'owner']

/** Email (huruf kecil) atau nomor WhatsApp (angka, 08… menjadi 628…). null bila tidak valid. */
export function normalizeLogin(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim().toLowerCase()
  if (value.includes('@')) return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) && value.length <= 120 ? value : null
  const digits = value.replace(/[\s()+.-]/g, '')
  if (!/^\d{9,15}$/.test(digits)) return null
  return digits.startsWith('0') ? '62' + digits.slice(1) : digits
}

export function validPassword(value: unknown, field = 'new_password') {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) fail(422, 'validasi', 'Kata sandi minimal 8 karakter.', { [field]: 'Minimal 8 karakter.' })
  return value as string
}

/** Login yang belum dipakai akun lain. */
export async function freeLogin(c: Ctx, raw: unknown, selfId?: string) {
  const login = normalizeLogin(raw) ?? fail(422, 'validasi', 'Isi email atau nomor WhatsApp yang valid.', { login: 'Tidak valid.' })
  if (await first(c, 'SELECT id FROM users WHERE login = ? AND id IS NOT ?', login, selfId ?? null)) fail(409, 'login_dipakai', 'Email atau nomor ini sudah dipakai akun lain.', { login: 'Sudah dipakai.' })
  return login
}

const revokeAll = (c: Ctx, userId: string, except?: string) =>
  run(c, 'UPDATE api_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS NOT ?', now(), userId, except ?? null)

/** Admin HR tidak boleh mengubah akun Pemilik atau memberi peran Pemilik. */
async function loadTarget(c: Ctx, id: string) {
  const user = await first(c, 'SELECT * FROM users WHERE id = ? AND company_id = ?', id, c.user.company_id) ?? notFound('Akun')
  if (user.role === 'owner' && c.user.role !== 'owner') fail(403, 'dilarang', 'Hanya Pemilik yang bisa mengubah akun Pemilik.')
  return user
}

export const authRoutes: Route[] = [
  {
    method: 'POST', path: '/auth/login', public: true,
    async handler(c) {
      const data = await body(c)
      const login = normalizeLogin(data.login)
      const password = typeof data.password === 'string' ? data.password : ''
      const wrong = () => fail(401, 'login_gagal', 'Email/nomor WhatsApp atau kata sandi salah.')
      const user = login ? await first(c, 'SELECT * FROM users WHERE login = ?', login) : null
      if (!user?.password_hash) {
        await hashPassword(password || '-') // waktu jawab sama dengan login yang ada
        return wrong()
      }
      if (user.locked_until && String(user.locked_until) > now()) fail(429, 'terkunci', `Terlalu banyak percobaan gagal. Coba lagi ${LOCK_MINUTES} menit lagi.`)
      if (!await verifyPassword(password, String(user.password_hash)) || !bool(user.active)) {
        const fails = Number(user.failed_logins) + 1
        const locked = fails >= MAX_FAILS
        await run(c, 'UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?', locked ? 0 : fails, locked ? jakartaStamp(Date.now() + LOCK_MINUTES * 60_000) : null, user.id)
        return wrong()
      }
      await run(c, 'UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', user.id)
      return { token: await issueToken(c, String(user.id), SESSION_DAYS), must_change_password: bool(user.must_change_password) }
    },
  },
  {
    method: 'POST', path: '/auth/logout',
    async handler(c) {
      if (c.user.token_id) await run(c, 'UPDATE api_tokens SET revoked_at = ? WHERE id = ?', now(), c.user.token_id)
      return { status: 'keluar' }
    },
  },
  // Ganti kata sandi sendiri. Akun lama tanpa kata sandi (masuk dengan token) bisa sekaligus mengatur login.
  {
    method: 'POST', path: '/auth/password',
    async handler(c) {
      const data = await body(c)
      const user = (await first(c, 'SELECT * FROM users WHERE id = ?', c.user.id))!
      if (user.password_hash && !await verifyPassword(String(data.current_password ?? ''), String(user.password_hash))) {
        fail(422, 'validasi', 'Kata sandi saat ini salah.', { current_password: 'Salah.' })
      }
      const password = validPassword(data.new_password)
      if (data.current_password === password) fail(422, 'validasi', 'Kata sandi baru harus berbeda.', { new_password: 'Harus berbeda.' })
      const login = data.login ? await freeLogin(c, data.login, c.user.id) : user.login
      if (!login) fail(422, 'validasi', 'Isi email atau nomor WhatsApp untuk masuk.', { login: 'Wajib diisi.' })
      await run(c, 'UPDATE users SET login = ?, password_hash = ?, must_change_password = 0, failed_logins = 0, locked_until = NULL WHERE id = ?',
        login, await hashPassword(password), c.user.id)
      await revokeAll(c, c.user.id, c.user.token_id)
      return { status: 'diubah', login }
    },
  },
  {
    method: 'PATCH', path: '/users/:id', roles: ADMIN,
    async handler(c) {
      const user = await loadTarget(c, c.params.id)
      const data = await body(c)
      const self = user.id === c.user.id
      const role = data.role === undefined ? String(user.role) : String(data.role)
      if (!ROLES.includes(role as Role)) fail(422, 'validasi', 'Peran tidak dikenal.', { role: 'Tidak dikenal.' })
      if (role === 'owner' && user.role !== 'owner' && c.user.role !== 'owner') fail(403, 'dilarang', 'Hanya Pemilik yang bisa memberi peran Pemilik.')
      const active = data.active === undefined ? bool(user.active) : data.active === true
      if (self && (role !== user.role || !active)) fail(422, 'validasi', 'Anda tidak bisa mengubah peran atau menonaktifkan akun sendiri.')
      const login = data.login === undefined ? user.login : data.login ? await freeLogin(c, data.login, String(user.id)) : null
      await run(c, 'UPDATE users SET role = ?, active = ?, login = ? WHERE id = ?', role, active ? 1 : 0, login ?? null, user.id)
      if (!active || role !== user.role) await revokeAll(c, String(user.id))
      return { id: user.id, role, active, login: login ?? null }
    },
  },
  // Admin HR membuat kata sandi sementara; semua sesi lama akun itu diputus.
  {
    method: 'POST', path: '/users/:id/password-reset', roles: ADMIN,
    async handler(c) {
      const user = await loadTarget(c, c.params.id)
      if (!user.login) fail(422, 'belum_ada_login', 'Akun ini belum punya email/nomor untuk masuk. Isi dulu lewat ubah akun.')
      const password = tempPassword()
      await run(c, 'UPDATE users SET password_hash = ?, must_change_password = 1, failed_logins = 0, locked_until = NULL WHERE id = ?', await hashPassword(password), user.id)
      await revokeAll(c, String(user.id))
      return json({ user_id: user.id, login: user.login, temporary_password: password }, 201)
    },
  },
]
