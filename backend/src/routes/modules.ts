// Modul per jenis organisasi: proyek/program/outlet/kelas (alokasi biaya), upah variabel (komisi, honor per jam,
// borongan: jumlah × tarif per periode), dan lisensi profesi (STR, SIP, sertifikat) yang masuk radar kepatuhan.
import { ADMIN, all, body, fail, first, json, list, notFound, query, run, textField } from '../http.ts'
import { addMonths, isDate, isPeriod, jakartaDate, periodBounds } from '../rules/time.ts'
import { loadEmployee, now } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'

const PROJECT_KINDS = ['proyek', 'program', 'outlet', 'kelas']
const projectRow = (r: Row) => ({ id: r.id, name: r.name, kind: r.kind, monthly_budget: r.monthly_budget ?? null, active: r.active === 1 })
const payRow = (r: Row) => ({
  id: r.id, employee_id: r.employee_id, employee_name: r.employee_name ?? null, period: r.period, component_id: r.component_id, component_name: r.component_name ?? null,
  description: r.description, quantity: Number(r.quantity), rate: Number(r.rate), amount: Number(r.amount), project_id: r.project_id ?? null,
})
const credentialRow = (r: Row) => ({ id: r.id, employee_id: r.employee_id, employee_name: r.employee_name ?? null, name: r.name, number: r.number ?? null, expires_on: r.expires_on ?? null })

const periodLocked = async (c: Ctx, period: string) =>
  !!await first(c, "SELECT id FROM payroll_runs WHERE company_id = ? AND period = ? AND status IN ('dikunci','dibayar')", c.user.company_id, period)

async function validProject(c: Ctx, id: unknown) {
  if (id === undefined || id === null || id === '') return null
  return String((await first(c, 'SELECT id FROM projects WHERE id = ? AND company_id = ?', id, c.user.company_id) ?? fail(422, 'validasi', 'Proyek/program tidak ditemukan.', { project_id: 'Tidak ditemukan.' })).id)
}

export const moduleRoutes: Route[] = [
  { method: 'GET', path: '/projects', handler: async (c) => list(c, (await all(c, 'SELECT * FROM projects WHERE company_id = ? ORDER BY active DESC, name', c.user.company_id)).map(projectRow)) },
  {
    method: 'POST', path: '/projects', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const name = textField(data, 'name', 120)
      const kind = String(data.kind ?? 'proyek')
      if (!PROJECT_KINDS.includes(kind)) fail(422, 'validasi', `Jenis: ${PROJECT_KINDS.join(', ')}.`, { kind: 'Tidak dikenal.' })
      const budget = data.monthly_budget === undefined || data.monthly_budget === null || data.monthly_budget === '' ? null : Number(data.monthly_budget)
      if (budget !== null && !(Number.isInteger(budget) && budget >= 0)) fail(422, 'validasi', 'Anggaran harus rupiah bulat ≥ 0.', { monthly_budget: 'Isi angka.' })
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO projects (id, company_id, name, kind, monthly_budget, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, c.user.company_id, name, kind, budget, now())
      return json(projectRow((await first(c, 'SELECT * FROM projects WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'PATCH', path: '/projects/:id', roles: ADMIN,
    async handler(c) {
      const current = await first(c, 'SELECT * FROM projects WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Proyek/program')
      const data = await body(c)
      const name = data.name === undefined ? current.name : textField(data, 'name', 120)
      const budget = data.monthly_budget === undefined ? current.monthly_budget : data.monthly_budget === null || data.monthly_budget === '' ? null : Number(data.monthly_budget)
      if (budget !== null && budget !== undefined && !(Number.isInteger(budget) && Number(budget) >= 0)) fail(422, 'validasi', 'Anggaran harus rupiah bulat ≥ 0.', { monthly_budget: 'Isi angka.' })
      const active = data.active === undefined ? current.active : data.active ? 1 : 0
      await run(c, 'UPDATE projects SET name = ?, monthly_budget = ?, active = ? WHERE id = ?', name, budget ?? null, active, current.id)
      return projectRow((await first(c, 'SELECT * FROM projects WHERE id = ?', current.id))!)
    },
  },
  {
    method: 'GET', path: '/variable-pay', roles: ADMIN,
    async handler(c) {
      const period = query(c, 'period') ?? ''
      if (!isPeriod(period)) fail(422, 'validasi', 'Periode harus berformat YYYY-MM.', { period: 'Contoh: 2026-12' })
      return list(c, (await all(c, `SELECT v.*, e.full_name employee_name, p.name component_name FROM variable_pay v JOIN employees e ON e.id = v.employee_id
        JOIN pay_components p ON p.id = v.component_id WHERE v.company_id = ? AND v.period = ? ORDER BY e.full_name, v.created_at`, c.user.company_id, period)).map(payRow))
    },
  },
  // Satu atau banyak baris: { rows: [{ employee_id, period, component_id, quantity, rate, description?, project_id? }] } (maks. 500).
  {
    method: 'POST', path: '/variable-pay', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const rows = Array.isArray(data.rows) ? data.rows as Row[] : fail(422, 'validasi', 'Kirim { rows: [...] }.')
      if (!rows.length || rows.length > 500) fail(422, 'validasi', 'Isi 1–500 baris.')
      const allowed = new Map((await all(c, "SELECT id, name FROM pay_components WHERE company_id = ? AND kind = 'pendapatan' AND system = 0", c.user.company_id)).map((p) => [String(p.id), p.name]))
      const statements = []
      const ids: string[] = []
      for (const [i, r] of rows.entries()) {
        const where = `Baris ${i + 1}: `
        if (!isPeriod(r.period)) fail(422, 'validasi', `${where}periode harus YYYY-MM.`)
        if (await periodLocked(c, String(r.period))) fail(409, 'sudah_dikunci', `${where}payroll ${String(r.period)} sudah dikunci.`)
        if (!allowed.has(String(r.component_id))) fail(422, 'validasi', `${where}komponen harus pendapatan yang bukan hitungan mesin.`)
        await loadEmployee(c, String(r.employee_id))
        const quantity = Number(r.quantity), rate = Number(r.rate)
        if (!(Number.isFinite(quantity) && quantity > 0 && quantity <= 100_000)) fail(422, 'validasi', `${where}jumlah harus lebih dari 0.`)
        if (!(Number.isInteger(rate) && rate >= 0 && rate <= 1_000_000_000)) fail(422, 'validasi', `${where}tarif harus rupiah bulat ≥ 0.`)
        const project = await validProject(c, r.project_id)
        const id = crypto.randomUUID()
        ids.push(id)
        statements.push(c.env.DB.prepare(`INSERT INTO variable_pay (id, company_id, employee_id, period, component_id, description, quantity, rate, amount, project_id, created_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, c.user.company_id, r.employee_id, r.period, r.component_id, String(r.description ?? '').trim().slice(0, 200),
          quantity, rate, Math.round(quantity * rate), project, c.user.id, now()))
      }
      await c.env.DB.batch(statements)
      return json({ saved: ids.length, ids }, 201)
    },
  },
  {
    method: 'DELETE', path: '/variable-pay/:id', roles: ADMIN,
    async handler(c) {
      const row = await first(c, 'SELECT * FROM variable_pay WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Upah variabel')
      if (await periodLocked(c, String(row.period))) fail(409, 'sudah_dikunci', 'Payroll periode ini sudah dikunci.')
      await run(c, 'DELETE FROM variable_pay WHERE id = ?', row.id)
      return new Response(null, { status: 204 })
    },
  },
  {
    method: 'GET', path: '/credentials', roles: ADMIN,
    handler: async (c) => list(c, (await all(c, `SELECT k.*, e.full_name employee_name FROM credentials k JOIN employees e ON e.id = k.employee_id
      WHERE k.company_id = ? AND (? IS NULL OR k.employee_id = ?) ORDER BY k.expires_on IS NULL, k.expires_on`, c.user.company_id, query(c, 'employee_id') ?? null, query(c, 'employee_id') ?? null)).map(credentialRow)),
  },
  {
    method: 'POST', path: '/credentials', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      await loadEmployee(c, String(data.employee_id))
      const name = textField(data, 'name', 80)
      if (data.expires_on && !isDate(data.expires_on)) fail(422, 'validasi', 'Tanggal berlaku YYYY-MM-DD.', { expires_on: 'Tanggal tidak valid.' })
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO credentials (id, company_id, employee_id, name, number, expires_on, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, data.employee_id, name, data.number ? String(data.number).slice(0, 60) : null, data.expires_on || null, now())
      return json(credentialRow((await first(c, 'SELECT * FROM credentials WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'DELETE', path: '/credentials/:id', roles: ADMIN,
    async handler(c) {
      const row = await first(c, 'SELECT id FROM credentials WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Lisensi')
      await run(c, 'DELETE FROM credentials WHERE id = ?', row.id)
      return new Response(null, { status: 204 })
    },
  },
  // Analitik Pemilik: biaya SDM per unit dan proyek/program (dibanding anggaran), lembur 6 bulan, kehadiran, perputaran karyawan.
  {
    method: 'GET', path: '/analytics/owner', roles: ADMIN,
    async handler(c) {
      const period = query(c, 'period') ?? jakartaDate().slice(0, 7)
      if (!isPeriod(period)) fail(422, 'validasi', 'Periode harus berformat YYYY-MM.', { period: 'Contoh: 2026-12' })
      const { start, end } = periodBounds(period)
      const company = c.user.company_id
      const run = await first(c, "SELECT id, status FROM payroll_runs WHERE company_id = ? AND period = ? AND status != 'draf'", company, period)
      const slips = run ? await all(c, `SELECT s.employee_id, s.gross, s.bpjs_json, e.org_unit_id, e.project_id, u.name unit_name FROM payslips s
        JOIN employees e ON e.id = s.employee_id LEFT JOIN org_units u ON u.id = e.org_unit_id WHERE s.run_id = ?`, run.id) : []
      const cost = (s: Row) => {
        const b = JSON.parse(String(s.bpjs_json))
        return Number(s.gross) + Number(b.jht_company ?? 0) + Number(b.jkk ?? 0) + Number(b.jkm ?? 0) + Number(b.jp_company ?? 0) + Number(b.kes_company ?? 0)
      }
      const units = new Map<string, { name: string; cost: number; people: number }>()
      for (const s of slips) {
        const key = String(s.org_unit_id ?? '-')
        const row = units.get(key) ?? { name: String(s.unit_name ?? 'Tanpa unit'), cost: 0, people: 0 }
        row.cost += cost(s); row.people += 1
        units.set(key, row)
      }
      // Proyek: biaya karyawan yang ditugaskan, lalu upah variabel yang ditandai ke proyek lain dipindahkan.
      const projects = await all(c, 'SELECT * FROM projects WHERE company_id = ?', company)
      const byProject = new Map<string, number>(projects.map((p) => [String(p.id), 0]))
      for (const s of slips) if (s.project_id && byProject.has(String(s.project_id))) byProject.set(String(s.project_id), byProject.get(String(s.project_id))! + cost(s))
      if (run) {
        for (const v of await all(c, `SELECT v.amount, v.project_id, e.project_id home FROM variable_pay v JOIN employees e ON e.id = v.employee_id
          WHERE v.company_id = ? AND v.period = ? AND v.project_id IS NOT NULL AND v.project_id IS NOT e.project_id`, company, period)) {
          if (v.home && byProject.has(String(v.home))) byProject.set(String(v.home), byProject.get(String(v.home))! - Number(v.amount))
          if (byProject.has(String(v.project_id))) byProject.set(String(v.project_id), byProject.get(String(v.project_id))! + Number(v.amount))
        }
      }
      const months = Array.from({ length: 6 }, (_, i) => addMonths(`${period}-01`, i - 5).slice(0, 7))
      const overtime = await all(c, `SELECT substr(date, 1, 7) month, SUM(minutes) minutes FROM overtime_requests WHERE company_id = ? AND status = 'disetujui'
        AND date BETWEEN ? AND ? GROUP BY month`, company, `${months[0]}-01`, end)
      const presence = await first(c, `SELECT SUM(status IN ('hadir','terlambat')) present, SUM(status = 'terlambat') late, SUM(status = 'alpa') absent
        FROM attendance WHERE company_id = ? AND date BETWEEN ? AND ?`, company, start, end)
      const headcount = Number((await first(c, "SELECT COUNT(*) n FROM employees WHERE company_id = ? AND status IN ('aktif','cuti')", company))?.n ?? 0)
      const leavers = Number((await first(c, `SELECT COUNT(*) n FROM resignations WHERE company_id = ? AND status IN ('disetujui','selesai') AND last_day BETWEEN ? AND ?`,
        company, addMonths(start, -11), end))?.n ?? 0)
      const present = Number(presence?.present ?? 0), absent = Number(presence?.absent ?? 0)
      return {
        period, payroll_status: run?.status ?? null, headcount, total_cost: slips.reduce((t, s) => t + cost(s), 0),
        by_unit: [...units.values()].sort((a, b) => b.cost - a.cost),
        by_project: projects.map((p) => ({ id: p.id, name: p.name, kind: p.kind, cost: byProject.get(String(p.id)) ?? 0, budget: p.monthly_budget ?? null })),
        overtime_hours: months.map((m) => ({ period: m, hours: Math.round(Number(overtime.find((o) => o.month === m)?.minutes ?? 0) / 6) / 10 })),
        attendance_rate: present + absent ? Math.round(1000 * present / (present + absent)) / 10 : null,
        late_rate: present ? Math.round(1000 * Number(presence?.late ?? 0) / present) / 10 : null,
        turnover_12m: headcount + leavers ? Math.round(1000 * leavers / (headcount + leavers)) / 10 : 0,
      }
    },
  },
]
