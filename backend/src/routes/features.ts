// Fase 3 · Fitur opsional per organisasi: Dompet (EWA + donasi) dan Mode nirlaba (relawan + honor kegiatan).
// Keduanya mati bawaan dan diperiksa di setiap operasi, bukan hanya disembunyikan di layar.
import { openApproval } from '../approvals.ts'
import { ADMIN, all, body, bool, fail, first, json, notFound, run, textField } from '../http.ts'
import { countWorkdays, eachDate, isDate, jakartaDate, jakartaStamp, periodBounds } from '../rules/time.ts'
import { adminUsers, idempotent, notify, now, ownEmployeeId, signedUrl, storeHtml } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'

const DONATION_KINDS = ['zakat', 'infak', 'wakaf']
const QUOTE_MINUTES = 5
const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID')

async function requireFlag(c: Ctx, flag: 'wallet_enabled' | 'nonprofit_mode') {
  const company = (await first(c, 'SELECT * FROM companies WHERE id = ?', c.user.company_id))!
  if (!bool(company[flag])) fail(403, 'fitur_nonaktif', flag === 'wallet_enabled' ? 'Dompet belum diaktifkan untuk organisasi Anda.' : 'Mode nirlaba belum diaktifkan.')
  return company
}

/**
 * Gaji yang sudah diperoleh bulan ini = (gaji pokok + tunjangan tetap) × hari hadir ÷ hari kerja (Senin–Jumat selain libur).
 * Batas EWA = persentase perusahaan dari angka itu, dikurangi EWA bulan ini yang belum ditolak.
 */
export function ewaAvailable(input: { monthlyBase: number; presentDays: number; workdays: number; limitPct: number; used: number }) {
  if (!input.workdays) return 0
  const earned = Math.floor(input.monthlyBase * Math.min(input.presentDays, input.workdays) / input.workdays)
  return Math.max(0, Math.floor(earned * input.limitPct / 100) - input.used)
}

async function walletState(c: Ctx, company: Row, employee: Row) {
  const today = jakartaDate()
  const period = today.slice(0, 7)
  const { start, end } = periodBounds(period)
  const locked = await first(c, "SELECT id FROM payroll_runs WHERE company_id = ? AND period = ? AND status IN ('dikunci', 'dibayar')", c.user.company_id, period)
  const monthlyBase = Number((await first(c, `SELECT COALESCE(SUM(i.amount), 0) n FROM employee_pay_items i JOIN pay_components p ON p.id = i.component_id
    WHERE i.employee_id = ? AND p.code IN ('GAJI_POKOK', 'TUNJ_TETAP')`, employee.id))?.n ?? 0)
  const holidays = new Set((await all(c, 'SELECT date FROM holidays WHERE company_id = ? AND date BETWEEN ? AND ?', c.user.company_id, start, end)).map((r) => String(r.date)))
  const presentDays = Number((await first(c, 'SELECT COUNT(*) n FROM attendance WHERE employee_id = ? AND date BETWEEN ? AND ? AND check_in_at IS NOT NULL', employee.id, start, today))?.n ?? 0)
  const used = Number((await first(c, `SELECT COALESCE(SUM(r.amount), 0) n FROM ewa_requests r JOIN loans l ON l.id = r.loan_id
    WHERE r.employee_id = ? AND r.period = ? AND l.status != 'ditolak'`, employee.id, period))?.n ?? 0)
  const available = employee.status !== 'aktif' || locked ? 0
    : ewaAvailable({ monthlyBase, presentDays, workdays: countWorkdays(eachDate(start, end), holidays, new Map()), limitPct: Number(company.ewa_limit_pct), used })
  return { period, available }
}

const loadSelf = async (c: Ctx) => (await first(c, 'SELECT * FROM employees WHERE id = ?', ownEmployeeId(c)))!
const partnersOf = (company: Row) => (JSON.parse(String(company.donation_partners ?? '[]')) as unknown[]).filter((p): p is string => typeof p === 'string')

const volunteerRow = (r: Row) => ({ id: r.id, full_name: r.full_name, phone_wa: r.phone_wa, program: r.program, active: bool(r.active) })
const paymentRow = (r: Row) => ({ id: r.id, activity_name: r.activity_name, date: r.date, person_id: r.person_id, amount: Number(r.amount), status: r.status })

function validVolunteer(data: Row) {
  const phone = typeof data.phone_wa === 'string' ? data.phone_wa.trim() : ''
  if (phone && !/^\+?[\d\s-]{8,20}$/.test(phone)) fail(422, 'validasi', 'Nomor WhatsApp tidak valid.', { phone_wa: 'Contoh: 081234567890' })
  return { full_name: textField(data, 'full_name', 100), phone_wa: phone, program: textField(data, 'program', 100), active: data.active === false ? 0 : 1 }
}

export const featureRoutes: Route[] = [
  {
    method: 'GET', path: '/features',
    async handler(c) {
      const company = (await first(c, 'SELECT wallet_enabled, nonprofit_mode FROM companies WHERE id = ?', c.user.company_id))!
      return { wallet_enabled: bool(company.wallet_enabled), nonprofit_mode: bool(company.nonprofit_mode) }
    },
  },

  // ---------- Dompet ----------
  {
    method: 'GET', path: '/wallet',
    async handler(c) {
      const company = await requireFlag(c, 'wallet_enabled')
      const employee = await loadSelf(c)
      const state = await walletState(c, company, employee)
      const requests = await all(c, `SELECT r.id, r.amount, r.fee, l.status FROM ewa_requests r JOIN loans l ON l.id = r.loan_id
        WHERE r.employee_id = ? ORDER BY r.created_at DESC LIMIT 50`, employee.id)
      const donations = await all(c, 'SELECT * FROM donations WHERE employee_id = ? ORDER BY created_at DESC LIMIT 50', employee.id)
      return {
        // Modul koperasi belum ada: simpanan dan pinjaman koperasi selalu 0.
        wallet: { ewa_available: state.available, ewa_limit_pct: Number(company.ewa_limit_pct), coop_savings: 0, coop_loan_balance: 0 },
        requests: requests.map((r) => ({ id: r.id, amount: Number(r.amount), fee: Number(r.fee), status: r.status })),
        donations: await Promise.all(donations.map(async (d) => ({
          id: d.id, kind: d.kind, partner_name: d.partner_name, amount: Number(d.amount), recurring: bool(d.recurring), receipt_url: await signedUrl(c, d.receipt_key, 3600),
        }))),
        partners: partnersOf(company),
      }
    },
  },
  {
    method: 'POST', path: '/wallet/ewa/quotes',
    async handler(c) {
      const company = await requireFlag(c, 'wallet_enabled')
      const employee = await loadSelf(c)
      const amount = Number((await body(c)).amount)
      const { available } = await walletState(c, company, employee)
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > available) {
        fail(422, 'validasi', 'Nominal melebihi saldo tersedia atau tidak valid.', { amount: `Maksimal ${rp(available)}.` })
      }
      const quote = { id: crypto.randomUUID(), amount, fee: Number(company.ewa_fee), expires_at: jakartaStamp(Date.now() + QUOTE_MINUTES * 60_000) }
      await run(c, 'INSERT INTO ewa_quotes (id, company_id, employee_id, amount, fee, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
        quote.id, c.user.company_id, employee.id, amount, quote.fee, quote.expires_at)
      return json(quote, 201)
    },
  },
  // Pencairan menjadi kasbon (pokok = nominal + biaya): masuk kotak persetujuan, lalu dipotong di payroll periode berjalan.
  {
    method: 'POST', path: '/wallet/ewa/requests',
    handler: (c) => idempotent(c, async () => {
      const company = await requireFlag(c, 'wallet_enabled')
      const employee = await loadSelf(c)
      const quote = await first(c, 'SELECT * FROM ewa_quotes WHERE id = ? AND employee_id = ?', (await body(c)).quote_id, employee.id) ?? notFound('Penawaran')
      const gone = () => fail(409, 'penawaran_tidak_berlaku', 'Penawaran sudah tidak tersedia. Minta rincian biaya baru.')
      if (bool(quote.used) || Date.parse(String(quote.expires_at)) <= Date.now()) gone()
      const { period, available } = await walletState(c, company, employee)
      if (Number(quote.amount) > available) gone()
      if (!(await run(c, 'UPDATE ewa_quotes SET used = 1 WHERE id = ? AND used = 0', quote.id)).meta.changes) gone()
      const amount = Number(quote.amount), fee = Number(quote.fee)
      const loanId = crypto.randomUUID()
      await run(c, "INSERT INTO loans (id, company_id, employee_id, kind, principal, reason, created_at) VALUES (?, ?, ?, 'kasbon', ?, ?, ?)",
        loanId, c.user.company_id, employee.id, amount + fee, `EWA: pencairan gaji yang sudah diperoleh ${rp(amount)}${fee ? ` + biaya ${rp(fee)}` : ''}`, now())
      await openApproval(c, 'kasbon', loanId, String(employee.id), `${String(employee.full_name)}: EWA ${rp(amount)} (dipotong dari gaji ${period})`, amount + fee)
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO ewa_requests (id, company_id, employee_id, loan_id, period, amount, fee, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, employee.id, loanId, period, amount, fee, now())
      return { id, amount, fee, status: 'menunggu' }
    }),
  },
  {
    method: 'POST', path: '/wallet/donations',
    async handler(c) {
      const company = await requireFlag(c, 'wallet_enabled')
      const employee = await loadSelf(c)
      const data = await body(c)
      const amount = Number(data.amount)
      if (!DONATION_KINDS.includes(String(data.kind))) fail(422, 'validasi', 'Pilih zakat, infak, atau wakaf.', { kind: 'Tidak dikenal.' })
      if (!partnersOf(company).includes(String(data.partner_name))) fail(422, 'validasi', 'Pilih lembaga mitra dari daftar organisasi.', { partner_name: 'Tidak terdaftar.' })
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 100_000_000) fail(422, 'validasi', 'Masukkan nominal positif (maks. Rp100.000.000).', { amount: 'Tidak valid.' })
      const id = crypto.randomUUID()
      const recurring = bool(data.recurring)
      const key = await storeHtml(c, 'receipts', 'Bukti pencatatan donasi', [
        `Nama: ${String(employee.full_name)}`, `Jenis: ${String(data.kind)}`, `Lembaga mitra: ${String(data.partner_name)}`, `Nominal: ${rp(amount)}`,
        `Frekuensi: ${recurring ? 'setiap bulan' : 'sekali'}`, `Tanggal pencatatan: ${jakartaDate()}`, `Nomor: ${id}`,
        'Dokumen ini mencatat niat donasi Anda di HRIS. Bukti setor resmi diterbitkan oleh lembaga mitra setelah dana disalurkan.',
      ])
      await run(c, 'INSERT INTO donations (id, company_id, employee_id, kind, partner_name, amount, recurring, receipt_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, employee.id, data.kind, data.partner_name, amount, recurring ? 1 : 0, key, now())
      await notify(c, await adminUsers(c), 'Donasi karyawan dicatat', `${String(employee.full_name)}: ${String(data.kind)} ${rp(amount)} ke ${String(data.partner_name)}`, null)
      return json({ id, kind: data.kind, partner_name: data.partner_name, amount, recurring, receipt_url: await signedUrl(c, key, 3600) }, 201)
    },
  },

  // ---------- Nirlaba ----------
  {
    method: 'GET', path: '/nonprofit/workspace', roles: ADMIN,
    async handler(c) {
      await requireFlag(c, 'nonprofit_mode')
      const [volunteers, payments, reports] = await Promise.all([
        all(c, 'SELECT * FROM volunteers WHERE company_id = ? ORDER BY active DESC, full_name', c.user.company_id),
        all(c, 'SELECT * FROM activity_payments WHERE company_id = ? ORDER BY date DESC, created_at DESC LIMIT 500', c.user.company_id),
        all(c, `SELECT substr(p.date, 1, 7) period, v.program, COUNT(DISTINCT p.person_id) volunteers, COUNT(DISTINCT p.activity_name || p.date) activities, SUM(p.amount) honor_total
          FROM activity_payments p JOIN volunteers v ON v.id = p.person_id WHERE p.company_id = ? AND p.status != 'ditolak'
          GROUP BY period, v.program ORDER BY period DESC, v.program`, c.user.company_id),
      ])
      return {
        volunteers: volunteers.map(volunteerRow), payments: payments.map(paymentRow),
        reports: reports.map((r) => ({ period: r.period, program: r.program, volunteers: Number(r.volunteers), activities: Number(r.activities), honor_total: Number(r.honor_total) })),
      }
    },
  },
  {
    method: 'POST', path: '/volunteers', roles: ADMIN,
    async handler(c) {
      await requireFlag(c, 'nonprofit_mode')
      const v = validVolunteer(await body(c))
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO volunteers (id, company_id, full_name, phone_wa, program, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, v.full_name, v.phone_wa, v.program, v.active, now())
      return json({ id, ...v, active: bool(v.active) }, 201)
    },
  },
  {
    method: 'PATCH', path: '/volunteers/:id', roles: ADMIN,
    async handler(c) {
      await requireFlag(c, 'nonprofit_mode')
      const current = await first(c, 'SELECT * FROM volunteers WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Relawan')
      const v = validVolunteer({ ...volunteerRow(current), ...await body(c) })
      await run(c, 'UPDATE volunteers SET full_name = ?, phone_wa = ?, program = ?, active = ? WHERE id = ?', v.full_name, v.phone_wa, v.program, v.active, current.id)
      return { id: current.id, ...v, active: bool(v.active) }
    },
  },
  {
    method: 'POST', path: '/activity-pay', roles: ADMIN,
    async handler(c) {
      await requireFlag(c, 'nonprofit_mode')
      const data = await body(c)
      const activity = textField(data, 'activity_name', 150)
      if (!isDate(data.date)) fail(422, 'validasi', 'Isi tanggal kegiatan.', { date: 'Wajib diisi.' })
      const amount = Number(data.amount)
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 100_000_000) fail(422, 'validasi', 'Masukkan nominal honor positif.', { amount: 'Tidak valid.' })
      const person = await first(c, 'SELECT id FROM volunteers WHERE id = ? AND company_id = ? AND active = 1', data.person_id, c.user.company_id)
      if (!person) fail(422, 'validasi', 'Pilih relawan aktif.', { person_id: 'Relawan tidak aktif atau tidak ditemukan.' })
      const id = crypto.randomUUID()
      await run(c, "INSERT INTO activity_payments (id, company_id, activity_name, date, person_id, amount, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'diajukan', ?)",
        id, c.user.company_id, activity, data.date, data.person_id, amount, now())
      return json(paymentRow((await first(c, 'SELECT * FROM activity_payments WHERE id = ?', id))!), 201)
    },
  },
  // Tambahan backend (belum ada layarnya): tandai honor dibayar atau ditolak.
  {
    method: 'PATCH', path: '/activity-pay/:id', roles: ADMIN,
    async handler(c) {
      await requireFlag(c, 'nonprofit_mode')
      const status = String((await body(c)).status)
      if (!['dibayar', 'ditolak'].includes(status)) fail(422, 'validasi', 'Status: dibayar atau ditolak.', { status: 'Tidak dikenal.' })
      const row = await first(c, 'SELECT * FROM activity_payments WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Honor')
      await run(c, 'UPDATE activity_payments SET status = ? WHERE id = ?', status, row.id)
      return paymentRow({ ...row, status })
    },
  },
]
