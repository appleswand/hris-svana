// Mode langganan: pendaftaran mandiri, batas paket, dan pengelolaan paket oleh operator platform.
// Mati bawaan. Nyala bila SIGNUP_ENABLED='1' (pendaftaran) dan PLATFORM_TOKEN diisi (pengelolaan paket).
import { sha256Hex } from '../crypto.ts'
import { all, body, fail, first, json, list, run } from '../http.ts'
import { addDays, jakartaDate } from '../rules/time.ts'
import { issueToken, now } from '../shared.ts'
import type { Ctx, Route } from '../types.ts'
import { createCompany } from './core.ts'

export const PLANS = ['mandiri', 'uji_coba', 'aktif', 'berhenti']
const SIGNUPS_PER_IP_PER_DAY = 3

/** Paket habis/berhenti: data tetap bisa dibaca dan diunduh, tetapi tidak bisa diubah. */
export async function assertWritable(c: Ctx) {
  const row = await first(c, 'SELECT plan, plan_until FROM companies WHERE id = ?', c.user.company_id)
  if (row?.plan === 'berhenti' || (row?.plan_until && String(row.plan_until) < jakartaDate())) {
    fail(402, 'langganan_habis', 'Masa langganan berakhir. Data tetap bisa dilihat dan diunduh; hubungi penyedia untuk memperpanjang.')
  }
}

/** Batas jumlah karyawan aktif sesuai paket. */
export async function assertSeats(c: Ctx, adding: number) {
  const row = await first(c, `SELECT max_employees m, (SELECT COUNT(*) FROM employees WHERE company_id = ? AND status NOT IN ('resign', 'phk')) n
    FROM companies WHERE id = ?`, c.user.company_id, c.user.company_id)
  if (row?.m != null && Number(row.n) + adding > Number(row.m)) {
    fail(402, 'batas_paket', `Paket Anda maksimal ${Number(row.m)} karyawan aktif (sekarang ${Number(row.n)}). Hubungi penyedia untuk menaikkan paket.`)
  }
}

async function platform(c: Ctx) {
  const given = c.req.headers.get('Authorization')?.replace(/^Bearer /, '') ?? ''
  if (!c.env.PLATFORM_TOKEN || await sha256Hex(given) !== await sha256Hex(c.env.PLATFORM_TOKEN)) fail(401, 'tidak_berwenang', 'Token platform salah.')
}

export const saasRoutes: Route[] = [
  {
    method: 'POST', path: '/signup', public: true,
    async handler(c) {
      if (c.env.SIGNUP_ENABLED !== '1') fail(404, 'tidak_ditemukan', 'Pendaftaran mandiri tidak dibuka di server ini.')
      const ip = c.req.headers.get('CF-Connecting-IP') ?? 'tanpa-ip'
      const recent = await first(c, 'SELECT COUNT(*) n FROM signup_attempts WHERE ip = ? AND at > ?', ip, addDays(jakartaDate(), -1))
      if (Number(recent?.n) >= SIGNUPS_PER_IP_PER_DAY) fail(429, 'terlalu_sering', 'Terlalu banyak pendaftaran dari jaringan ini. Coba lagi besok.')
      await run(c, 'INSERT INTO signup_attempts (ip, at) VALUES (?, ?)', ip, now())
      const data = await body(c)
      if (!data.owner_login || !data.owner_password) fail(422, 'validasi', 'Isi email/nomor WhatsApp dan kata sandi.', { owner_login: 'Wajib diisi.', owner_password: 'Wajib diisi.' })
      const { companyId, userId } = await createCompany(c, data)
      const days = Number(c.env.SIGNUP_TRIAL_DAYS ?? 14) || 14
      const seats = Number(c.env.SIGNUP_MAX_EMPLOYEES ?? 25) || 25
      await run(c, "UPDATE companies SET plan = 'uji_coba', plan_until = ?, max_employees = ? WHERE id = ?", addDays(jakartaDate(), days), seats, companyId)
      return json({ company_id: companyId, user_id: userId, token: await issueToken(c, userId) }, 201)
    },
  },
  {
    method: 'GET', path: '/platform/companies', public: true,
    async handler(c) {
      await platform(c)
      return list(c, await all(c, `SELECT c.id, c.name, c.org_type, c.plan, c.plan_until, c.max_employees, c.created_at,
        (SELECT COUNT(*) FROM employees e WHERE e.company_id = c.id AND e.status NOT IN ('resign', 'phk')) active_employees,
        (SELECT login FROM users u WHERE u.company_id = c.id AND u.role = 'owner' ORDER BY u.created_at LIMIT 1) owner_login
        FROM companies c ORDER BY c.created_at DESC`))
    },
  },
  {
    method: 'PATCH', path: '/platform/companies/:id', public: true,
    async handler(c) {
      await platform(c)
      const data = await body(c)
      const company = await first(c, 'SELECT * FROM companies WHERE id = ?', c.params.id) ?? fail(404, 'tidak_ditemukan', 'Perusahaan tidak ditemukan.')
      const plan = String(data.plan ?? company.plan)
      const until = data.plan_until === undefined ? company.plan_until : data.plan_until
      const seats = data.max_employees === undefined ? company.max_employees : data.max_employees
      if (!PLANS.includes(plan)) fail(422, 'validasi', `Paket: ${PLANS.join(', ')}.`, { plan: 'Tidak dikenal.' })
      if (until !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(until))) fail(422, 'validasi', 'Tanggal berlaku: YYYY-MM-DD atau null.', { plan_until: 'Format salah.' })
      if (seats !== null && (!Number.isInteger(seats) || Number(seats) < 1)) fail(422, 'validasi', 'Maksimal karyawan: bilangan bulat ≥ 1 atau null.', { max_employees: 'Tidak valid.' })
      await run(c, 'UPDATE companies SET plan = ?, plan_until = ?, max_employees = ? WHERE id = ?', plan, until, seats, company.id)
      return { id: company.id, plan, plan_until: until, max_employees: seats }
    },
  },
]
