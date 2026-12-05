// Akun, perusahaan, organisasi, lokasi, notifikasi, dashboard.
import { encrypt, hashPassword, mask, tempPassword } from '../crypto.ts'
import { ADMIN, all, body, bool, fail, first, isAdmin, json, list, notFound, query, required, run, stmt } from '../http.ts'
import { addDays, daysBetween, jakartaDate } from '../rules/time.ts'
import { employeeScope, issueToken, now, pick } from '../shared.ts'
import type { Ctx, Role, Route, Row } from '../types.ts'
import { DEFAULT_COMPONENTS, DEFAULT_LEAVE_TYPES, HOLIDAYS_2026 } from '../seed.ts'
import { freeLogin, normalizeLogin, validPassword } from './auth.ts'
import { payrollRunRow } from './payroll.ts'
import { taskScope } from './requests.ts'

const ROLES: Role[] = ['karyawan', 'manajer', 'admin_hr', 'owner']


export const companyRow = (row: Row) => ({
  id: row.id, name: row.name, npwp_masked: row.npwp_masked, logo_url: row.logo_url ?? null, timezone: 'Asia/Jakarta',
  payroll_cutoff_day: row.payroll_cutoff_day, umk: row.umk ?? null, jkk_rate: row.jkk_rate, late_grace_minutes: row.late_grace_minutes,
  wallet_enabled: row.wallet_enabled === 1, nonprofit_mode: row.nonprofit_mode === 1, ewa_limit_pct: row.ewa_limit_pct, ewa_fee: row.ewa_fee,
  donation_partners: JSON.parse(String(row.donation_partners ?? '[]')),
  deduct_unpaid: row.deduct_unpaid === 1, face_liveness: row.face_liveness === 1, org_type: row.org_type ?? 'umum', wa_enabled: row.wa_enabled === 1, ai_enabled: row.ai_enabled === 1,
  plan: row.plan ?? 'mandiri', plan_until: row.plan_until ?? null, max_employees: row.max_employees ?? null,
  bank_format: row.bank_format ? JSON.parse(String(row.bank_format)) : null, journal_accounts: row.journal_accounts ? JSON.parse(String(row.journal_accounts)) : {},
})
export const BANK_COLUMNS = ['no', 'nomor_karyawan', 'nama', 'bank', 'rekening', 'jumlah', 'keterangan', 'rekening_sumber', 'tanggal', 'email']
export const JOURNAL_KEYS = ['gaji', 'reimburse', 'bpjs_tk_beban', 'bpjs_kes_beban', 'pph21', 'bpjs_tk_utang', 'bpjs_kes_utang', 'kasbon', 'potongan_lain', 'utang_gaji']
/** Format file transfer mengikuti template unggah massal bank: urutan kolom, pemisah, baris judul. */
export function validBankFormat(value: unknown) {
  const f = value as Row
  const columns = Array.isArray(f?.columns) ? f.columns.map(String) : []
  if (!columns.length || columns.length > 12 || columns.some((c) => !BANK_COLUMNS.includes(c)) || !columns.includes('rekening') || !columns.includes('jumlah')) {
    fail(422, 'validasi', `Kolom bank: ${BANK_COLUMNS.join(', ')}; wajib ada rekening dan jumlah.`, { bank_format: 'Periksa kolom.' })
  }
  const separator = String(f.separator ?? ',')
  if (![',', ';', '|', 'tab'].includes(separator)) fail(422, 'validasi', 'Pemisah: koma, titik koma, garis tegak, atau tab.', { bank_format: 'Pemisah tidak dikenal.' })
  return { columns, separator, header: f.header !== false, source_account: String(f.source_account ?? '').replace(/\D/g, '').slice(0, 30) }
}
export const ORG_TYPES = ['umum', 'pt_cv', 'koperasi', 'yayasan', 'sekolah', 'klinik', 'kontraktor']

/** Perusahaan baru + data bawaan + akun Pemilik. Dipakai /setup (satu instalasi) dan /signup (mode langganan). */
export async function createCompany(c: Ctx, data: Row) {
  required(data, ['company_name', 'owner_name'])
  const orgType = String(data.org_type ?? 'umum')
  if (!ORG_TYPES.includes(orgType)) fail(422, 'validasi', `Jenis organisasi: ${ORG_TYPES.join(', ')}.`, { org_type: 'Tidak dikenal.' })
  // Opsional: email/nomor WhatsApp + kata sandi Pemilik untuk masuk tanpa token.
  const ownerLogin = data.owner_login ? await freeLogin(c, data.owner_login) : null
  const ownerHash = ownerLogin ? await hashPassword(validPassword(data.owner_password, 'owner_password')) : null
  const companyId = crypto.randomUUID()
  const userId = crypto.randomUUID()
  const at = now()
  await c.env.DB.batch([
    // Yayasan/lembaga: modul nirlaba (relawan, honor kegiatan) langsung menyala.
    stmt(c, 'INSERT INTO companies (id, name, org_type, nonprofit_mode, created_at) VALUES (?, ?, ?, ?, ?)', companyId, data.company_name, orgType, orgType === 'yayasan' ? 1 : 0, at),
    stmt(c, 'INSERT INTO entities (id, company_id, name, created_at) VALUES (?, ?, ?, ?)', companyId, companyId, data.company_name, at),
    ...DEFAULT_COMPONENTS.map((p) => stmt(c, 'INSERT INTO pay_components (id, company_id, code, name, kind, taxable, recurring, bpjs_base, system) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      crypto.randomUUID(), companyId, p.code, p.name, p.kind, p.taxable ? 1 : 0, p.recurring ? 1 : 0, p.bpjs_base ? 1 : 0, p.system ? 1 : 0)),
    ...DEFAULT_LEAVE_TYPES.map((t) => stmt(c, 'INSERT INTO leave_types (id, company_id, name, requires_attachment, annual_quota, min_service_months) VALUES (?, ?, ?, ?, ?, ?)',
      crypto.randomUUID(), companyId, t.name, t.requires_attachment ? 1 : 0, t.annual_quota, t.min_service_months)),
    ...HOLIDAYS_2026.map(([date, name, kind]) => stmt(c, 'INSERT INTO holidays (company_id, date, name, kind) VALUES (?, ?, ?, ?)', companyId, date, name, kind)),
    stmt(c, 'INSERT INTO users (id, company_id, role, full_name, login, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      userId, companyId, 'owner', data.owner_name, ownerLogin, ownerHash, at),
  ])
  return { companyId, userId }
}

const locationRow = (row: Row) => ({ id: row.id, name: row.name, address: row.address, lat: row.lat, lng: row.lng, radius_m: row.radius_m })

export const coreRoutes: Route[] = [
  // Penyiapan pertama: membuat perusahaan, data bawaan, dan akun pemilik. Hanya bisa sekali.
  {
    method: 'POST', path: '/setup', public: true,
    async handler(c) {
      if (c.req.headers.get('Authorization') !== `Bearer ${c.env.SETUP_TOKEN}` || !c.env.SETUP_TOKEN) fail(401, 'tidak_berwenang', 'Token penyiapan salah.')
      if (await first(c, 'SELECT id FROM companies LIMIT 1')) fail(409, 'sudah_disiapkan', 'Sistem sudah pernah disiapkan.')
      const { companyId, userId } = await createCompany(c, await body(c))
      return json({ company_id: companyId, user_id: userId, token: await issueToken(c, userId) }, 201)
    },
  },
  {
    method: 'GET', path: '/me',
    async handler(c) {
      const company = await first(c, 'SELECT * FROM companies WHERE id = ?', c.user.company_id)
      const account = await first(c, 'SELECT login, must_change_password FROM users WHERE id = ?', c.user.id)
      return { user_id: c.user.id, employee_id: c.user.employee_id, full_name: c.user.full_name, role: c.user.role, company: companyRow(company!),
        login: account?.login ?? null, must_change_password: bool(account?.must_change_password) }
    },
  },
  // Akun pengguna. Token hanya ditampilkan sekali; simpan dan kirimkan ke karyawan lewat jalur aman.
  {
    method: 'GET', path: '/users', roles: ADMIN,
    handler: async (c) => list(c, (await all(c, `SELECT u.id, u.employee_id, u.role, u.full_name, u.active, u.created_at, u.login, u.must_change_password,
      u.password_hash IS NOT NULL has_password, (SELECT MAX(last_used_at) FROM api_tokens WHERE user_id = u.id) last_seen_at
      FROM users u WHERE u.company_id = ? ORDER BY u.full_name`, c.user.company_id))
      .map((u) => ({ ...u, active: bool(u.active), must_change_password: bool(u.must_change_password), has_password: bool(u.has_password) }))),
  },
  {
    method: 'POST', path: '/users', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['role'])
      if (!ROLES.includes(data.role as Role)) fail(422, 'validasi', 'Peran tidak dikenal.', { role: 'Pilih karyawan, manajer, admin_hr, atau owner.' })
      if (data.role === 'owner' && c.user.role !== 'owner') fail(403, 'dilarang', 'Hanya pemilik yang bisa membuat akun pemilik.')
      let fullName = data.full_name as string | undefined
      if (data.employee_id) {
        const employee = await first(c, 'SELECT full_name FROM employees WHERE id = ? AND company_id = ?', data.employee_id, c.user.company_id) ?? notFound('Karyawan')
        if (await first(c, 'SELECT id FROM users WHERE employee_id = ? AND active = 1', data.employee_id)) fail(409, 'sudah_ada', 'Karyawan ini sudah punya akun.')
        fullName ??= String(employee.full_name)
      }
      if (!fullName) fail(422, 'validasi', 'Isi nama atau pilih karyawan.', { full_name: 'Wajib diisi.' })
      const id = crypto.randomUUID()
      // Dengan login: akun memakai kata sandi sementara yang wajib diganti saat pertama masuk. Tanpa login: token akses (cara lama).
      const login = data.login ? await freeLogin(c, data.login) : null
      const password = login ? tempPassword() : null
      await run(c, 'INSERT INTO users (id, company_id, employee_id, role, full_name, login, password_hash, must_change_password, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, data.employee_id ?? null, data.role, fullName, login, password ? await hashPassword(password) : null, login ? 1 : 0, now())
      return json(login ? { user_id: id, login, temporary_password: password } : { user_id: id, token: await issueToken(c, id) }, 201)
    },
  },
  {
    method: 'POST', path: '/users/:id/tokens', roles: ADMIN,
    async handler(c) {
      const user = await first(c, 'SELECT role FROM users WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Pengguna')
      if (user.role === 'owner' && c.user.role !== 'owner') fail(403, 'dilarang', 'Hanya pemilik yang bisa mengganti token pemilik.')
      await run(c, 'UPDATE api_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', now(), c.params.id)
      return json({ user_id: c.params.id, token: await issueToken(c, c.params.id) }, 201)
    },
  },
  {
    method: 'PATCH', path: '/company', roles: ADMIN,
    async handler(c) {
      const data = pick(await body(c), ['name', 'payroll_cutoff_day', 'umk', 'jkk_rate', 'late_grace_minutes', 'npwp',
        'wallet_enabled', 'nonprofit_mode', 'ewa_limit_pct', 'ewa_fee', 'donation_partners', 'deduct_unpaid', 'face_liveness', 'org_type', 'wa_enabled', 'ai_enabled', 'bank_format', 'journal_accounts'])
      if (data.bank_format !== undefined) data.bank_format = data.bank_format === null ? null : JSON.stringify(validBankFormat(data.bank_format))
      if (data.journal_accounts !== undefined) {
        const accounts = data.journal_accounts as Row
        if (!accounts || typeof accounts !== 'object' || Object.entries(accounts).some(([k, v]) => !JOURNAL_KEYS.includes(k) || typeof v !== 'string' || v.length > 30)) {
          fail(422, 'validasi', `Kode akun: ${JOURNAL_KEYS.join(', ')} (teks maks. 30).`, { journal_accounts: 'Periksa kode akun.' })
        }
        data.journal_accounts = JSON.stringify(accounts)
      }
      if (data.org_type !== undefined && !ORG_TYPES.includes(String(data.org_type))) fail(422, 'validasi', `Jenis organisasi: ${ORG_TYPES.join(', ')}.`, { org_type: 'Tidak dikenal.' })
      // Potongan hari tanpa upah dan cek wajah mengubah hak karyawan: hanya Pemilik yang memutuskan.
      for (const flag of ['deduct_unpaid', 'face_liveness', 'wa_enabled', 'ai_enabled']) {
        if (data[flag] === undefined) continue
        if (c.user.role !== 'owner') fail(403, 'dilarang', 'Hanya Pemilik yang bisa mengubah potongan hari tanpa upah dan cek wajah.')
        data[flag] = bool(data[flag]) ? 1 : 0
      }
      for (const flag of ['wallet_enabled', 'nonprofit_mode']) {
        if (data[flag] === undefined) continue
        if (c.user.role !== 'owner') fail(403, 'dilarang', 'Hanya Pemilik yang bisa menyalakan atau mematikan fitur Dompet dan Mode nirlaba.')
        data[flag] = bool(data[flag]) ? 1 : 0
      }
      if (data.ewa_limit_pct !== undefined && !(Number.isInteger(data.ewa_limit_pct) && Number(data.ewa_limit_pct) >= 0 && Number(data.ewa_limit_pct) <= 50)) {
        fail(422, 'validasi', 'Batas EWA 0–50% dari gaji yang sudah diperoleh.', { ewa_limit_pct: 'Isi 0–50.' })
      }
      if (data.ewa_fee !== undefined && !(Number.isInteger(data.ewa_fee) && Number(data.ewa_fee) >= 0 && Number(data.ewa_fee) <= 50_000)) {
        fail(422, 'validasi', 'Biaya EWA Rp0–Rp50.000 per pencairan.', { ewa_fee: 'Isi 0–50000.' })
      }
      if (data.donation_partners !== undefined) {
        const partners = data.donation_partners
        if (!Array.isArray(partners) || partners.length > 20 || partners.some((p) => typeof p !== 'string' || !p.trim() || p.length > 100)) {
          fail(422, 'validasi', 'Daftar lembaga mitra: maks. 20 nama.', { donation_partners: 'Isi daftar nama lembaga.' })
        }
        data.donation_partners = JSON.stringify((partners as string[]).map((p) => p.trim()))
      }
      if (data.payroll_cutoff_day !== undefined && !(Number(data.payroll_cutoff_day) >= 1 && Number(data.payroll_cutoff_day) <= 31)) {
        fail(422, 'validasi', 'Tanggal tutup payroll harus 1–31.', { payroll_cutoff_day: 'Isi angka 1–31.' })
      }
      if (data.jkk_rate !== undefined && !(Number(data.jkk_rate) >= 0.0024 && Number(data.jkk_rate) <= 0.0174)) {
        fail(422, 'validasi', 'Tarif JKK harus antara 0,0024 dan 0,0174.', { jkk_rate: 'Contoh: 0.0024 untuk risiko sangat rendah.' })
      }
      if (typeof data.npwp === 'string') {
        await run(c, 'UPDATE companies SET npwp_enc = ?, npwp_masked = ? WHERE id = ?', await encrypt(data.npwp, c.env.DATA_KEY), mask(data.npwp), c.user.company_id)
        delete data.npwp
      }
      for (const [key, value] of Object.entries(data)) await run(c, `UPDATE companies SET ${key} = ? WHERE id = ?`, value, c.user.company_id)
      return companyRow((await first(c, 'SELECT * FROM companies WHERE id = ?', c.user.company_id))!)
    },
  },
  {
    method: 'GET', path: '/holidays',
    handler: async (c) => list(c, await all(c, "SELECT date, name, kind FROM holidays WHERE company_id = ? AND (? IS NULL OR substr(date, 1, 4) = ?) ORDER BY date",
      c.user.company_id, query(c, 'year') ?? null, query(c, 'year') ?? null)),
  },
  {
    method: 'PUT', path: '/holidays', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const items = Array.isArray(data.holidays) ? data.holidays as Row[] : fail(422, 'validasi', 'Kirim { holidays: [{ date, name, kind }] }.')
      for (const h of items) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(h.date)) || !h.name || !['libur_nasional', 'cuti_bersama'].includes(String(h.kind))) fail(422, 'validasi', `Data libur tidak valid: ${JSON.stringify(h)}`)
        await run(c, 'INSERT OR REPLACE INTO holidays (company_id, date, name, kind) VALUES (?, ?, ?, ?)', c.user.company_id, h.date, h.name, h.kind)
      }
      return { saved: items.length }
    },
  },
  {
    method: 'GET', path: '/org-units',
    handler: async (c) => list(c, await all(c, 'SELECT id, name, parent_id, head_employee_id FROM org_units WHERE company_id = ? ORDER BY name', c.user.company_id)),
  },
  {
    method: 'POST', path: '/org-units', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['name'])
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO org_units (id, company_id, name, parent_id, head_employee_id) VALUES (?, ?, ?, ?, ?)',
        id, c.user.company_id, data.name, data.parent_id ?? null, data.head_employee_id ?? null)
      return json({ id, name: data.name, parent_id: data.parent_id ?? null, head_employee_id: data.head_employee_id ?? null }, 201)
    },
  },
  {
    method: 'GET', path: '/positions',
    handler: async (c) => list(c, await all(c, 'SELECT id, name, org_unit_id, grade FROM positions WHERE company_id = ? ORDER BY name', c.user.company_id)),
  },
  {
    method: 'POST', path: '/positions', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['name', 'org_unit_id'])
      await first(c, 'SELECT id FROM org_units WHERE id = ? AND company_id = ?', data.org_unit_id, c.user.company_id) ?? notFound('Unit kerja')
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO positions (id, company_id, name, org_unit_id, grade) VALUES (?, ?, ?, ?, ?)', id, c.user.company_id, data.name, data.org_unit_id, data.grade ?? null)
      return json({ id, name: data.name, org_unit_id: data.org_unit_id, grade: data.grade ?? null }, 201)
    },
  },
  {
    method: 'GET', path: '/locations',
    handler: async (c) => list(c, (await all(c, 'SELECT * FROM work_locations WHERE company_id = ? ORDER BY name', c.user.company_id)).map(locationRow)),
  },
  {
    method: 'POST', path: '/locations', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['name', 'lat', 'lng', 'radius_m'])
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO work_locations (id, company_id, name, address, lat, lng, radius_m) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, data.name, data.address ?? '', Number(data.lat), Number(data.lng), Number(data.radius_m))
      return json(locationRow((await first(c, 'SELECT * FROM work_locations WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'PATCH', path: '/locations/:id', roles: ADMIN,
    async handler(c) {
      await first(c, 'SELECT id FROM work_locations WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Lokasi')
      const data = pick(await body(c), ['name', 'address', 'lat', 'lng', 'radius_m'])
      for (const [key, value] of Object.entries(data)) await run(c, `UPDATE work_locations SET ${key} = ? WHERE id = ?`, value, c.params.id)
      return locationRow((await first(c, 'SELECT * FROM work_locations WHERE id = ?', c.params.id))!)
    },
  },
  {
    method: 'GET', path: '/notifications',
    handler: async (c) => list(c, (await all(c, 'SELECT id, title, body, link, read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 200', c.user.id))
      .map((n) => ({ ...n, read: bool(n.read) }))),
  },
  {
    method: 'POST', path: '/notifications/:id/read',
    async handler(c) {
      await run(c, 'UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?', c.params.id, c.user.id)
      return new Response(null, { status: 204 })
    },
  },
  {
    method: 'GET', path: '/dashboard/summary',
    async handler(c) {
      const today = jakartaDate()
      const scope = employeeScope(c)
      const count = async (sql: string, ...args: unknown[]) => Number((await first(c, sql, ...args))?.n ?? 0)
      const base = `FROM employees e WHERE e.company_id = ? AND ${scope.sql}`
      const args = [c.user.company_id, ...scope.args]
      const contracts = await all(c, `SELECT k.* FROM contracts k JOIN employees e ON e.id = k.employee_id WHERE k.company_id = ? AND ${scope.sql} AND k.type = 'PKWT' AND k.end_date IS NOT NULL AND e.status IN ('aktif','cuti')`, ...args)
      const latest = new Map<string, Row>()
      for (const k of contracts) if (!latest.has(String(k.employee_id)) || String(k.start_date) > String(latest.get(String(k.employee_id))!.start_date)) latest.set(String(k.employee_id), k)
      const tasks = c.user.role === 'karyawan' ? null : await taskScope(c, isAdmin(c) ? 'admin' : 'team')
      const latestRun = await first(c, 'SELECT * FROM payroll_runs WHERE company_id = ? ORDER BY period DESC LIMIT 1', c.user.company_id)
      return {
        headcount: await count(`SELECT COUNT(*) n ${base} AND e.status IN ('aktif','cuti')`, ...args),
        present_today: await count(`SELECT COUNT(*) n FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE e.company_id = ? AND ${scope.sql} AND a.date = ? AND a.status IN ('hadir','terlambat')`, ...args, today),
        late_today: await count(`SELECT COUNT(*) n FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE e.company_id = ? AND ${scope.sql} AND a.date = ? AND a.status = 'terlambat'`, ...args, today),
        on_leave_today: await count(`SELECT COUNT(*) n FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE e.company_id = ? AND ${scope.sql} AND l.status = 'disetujui' AND ? BETWEEN l.start_date AND l.end_date`, ...args, today),
        pending_approvals: c.user.role === 'karyawan' ? 0
          : await count(`SELECT COUNT(*) n FROM approval_tasks WHERE ${tasks!.sql} AND status = 'menunggu' AND requester_id IS NOT ?`, ...tasks!.args, c.user.employee_id)
          + await count(`SELECT COUNT(*) n FROM attendance_corrections k JOIN attendance a ON a.id = k.attendance_id JOIN employees e ON e.id = a.employee_id WHERE e.company_id = ? AND ${scope.sql} AND k.status = 'diajukan' AND e.id IS NOT ?`, ...args, c.user.employee_id),
        contracts_expiring_60d: [...latest.values()].filter((k) => daysBetween(today, String(k.end_date)) <= 60).length,
        current_payroll: latestRun && c.user.role !== 'karyawan' ? payrollRunRow(latestRun) : null,
      }
    },
  },
  {
    method: 'GET', path: '/dashboard/attendance-trend',
    async handler(c) {
      const to = jakartaDate()
      const from = addDays(to, -29)
      const scope = employeeScope(c)
      const rows = await all(c, `SELECT a.date, COUNT(*) present FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE e.company_id = ? AND ${scope.sql} AND a.date BETWEEN ? AND ? AND a.status IN ('hadir','terlambat') GROUP BY a.date`,
        c.user.company_id, ...scope.args, from, to)
      const byDate = new Map(rows.map((r) => [r.date, Number(r.present)]))
      return Array.from({ length: 30 }, (_, i) => addDays(from, i)).map((date) => ({ date, present: byDate.get(date) ?? 0 }))
    },
  },
]
