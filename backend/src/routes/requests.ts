// Fase 2 · pengajuan dan persetujuan: alur, kotak masuk, lembur, reimbursement, kasbon, resign, offboarding, pesangon, tim.
import { APPROVER_KINDS, REQUEST_TYPES, checkDecision, decide, openApproval, taskRow, type Step } from '../approvals.ts'
import { ADMIN, all, body, bool, fail, first, form, isAdmin, json, list, notFound, query, required, run } from '../http.ts'
import { hours, overtimeCheck, overtimeMinutes, severance, weekStart } from '../rules/labor.ts'
import { addDays, isDate, jakartaDate } from '../rules/time.ts'
import { loadEmployee, now, ownEmployeeId, signedUrl, storeUpload } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'
import { balances } from './time.ts'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
export type Scope = 'admin' | 'team' | 'me'

/** ?scope=admin|team|me. Admin butuh peran admin, team butuh manajer (atau admin), me butuh data karyawan. */
export function scopeOf(c: Ctx): Scope {
  const scope = (query(c, 'scope') ?? 'admin') as Scope
  if (scope === 'admin' && !isAdmin(c)) fail(403, 'dilarang', 'Anda tidak punya akses ke data seluruh karyawan.')
  if (scope === 'team' && c.user.role !== 'manajer' && !isAdmin(c)) fail(403, 'dilarang', 'Hanya manajer yang punya tampilan tim.')
  if (scope === 'me' || scope === 'team') ownEmployeeId(c)
  if (!['admin', 'team', 'me'].includes(scope)) fail(422, 'validasi', 'scope harus admin, team, atau me.')
  return scope
}

/** Filter baris per pemilik (kolom employee_id) sesuai scope. */
export function ownerFilter(c: Ctx, scope: Scope, column = 'employee_id') {
  if (scope === 'admin') return { sql: `company_id = ?`, args: [c.user.company_id] as unknown[] }
  if (scope === 'me') return { sql: `${column} = ?`, args: [c.user.employee_id] as unknown[] }
  return { sql: `${column} IN (SELECT id FROM employees WHERE manager_id = ?)`, args: [c.user.employee_id] as unknown[] }
}

function parseSteps(raw: unknown): Step[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 10) fail(422, 'validasi', 'Alur harus berisi 1–10 langkah.')
  return (raw as Row[]).map((s, i) => {
    if (!APPROVER_KINDS.includes(s.approver_kind as never)) fail(422, 'validasi', `Langkah ${i + 1}: jenis penyetuju tidak dikenal.`)
    const needsRef = s.approver_kind === 'orang' || s.approver_kind === 'jabatan'
    if (needsRef && !s.approver_ref) fail(422, 'validasi', `Langkah ${i + 1}: pilih tujuan persetujuan.`)
    const cond = s.condition as Row | null | undefined
    if (cond && (cond.field !== 'nominal' || cond.op !== '>' || !(Number(cond.value) >= 0))) fail(422, 'validasi', `Langkah ${i + 1}: kondisi harus "nominal > angka".`)
    return {
      order: i + 1, approver_kind: s.approver_kind as Step['approver_kind'], approver_ref: needsRef ? String(s.approver_ref) : null,
      condition: cond ? { field: 'nominal', op: '>', value: Number(cond.value) } : null,
    }
  })
}

async function checkStepRefs(c: Ctx, steps: Step[]) {
  for (const s of steps) {
    const table = s.approver_kind === 'jabatan' ? 'positions' : s.approver_kind === 'orang' ? 'employees' : null
    if (table && !await first(c, `SELECT id FROM ${table} WHERE id = ? AND company_id = ?`, s.approver_ref, c.user.company_id)) {
      fail(422, 'validasi', `Langkah ${s.order}: tujuan persetujuan tidak ditemukan.`)
    }
  }
}

const flowRow = (r: Row) => ({ id: r.id, name: r.name, request_type: r.request_type, steps: JSON.parse(String(r.steps_json)), active: bool(r.active) })
const overtimeRow = (r: Row) => ({
  id: r.id, employee_id: r.employee_id, date: r.date, start_time: r.start_time, end_time: r.end_time, hours: hours(Number(r.minutes)),
  reason: r.reason, employee_consent: bool(r.employee_consent), limit_warning: r.limit_warning ?? null, status: r.status,
})
const claimRow = async (c: Ctx, r: Row) => ({
  id: r.id, employee_id: r.employee_id, category: r.category, amount: Number(r.amount), receipt_url: await signedUrl(c, r.receipt_key, 3600),
  ocr: r.merchant || r.receipt_date ? { merchant: r.merchant ?? '', date: r.receipt_date ?? '', amount: Number(r.amount) } : null,
  status: r.status, paid: bool(r.paid),
})
const resignationRow = (r: Row) => ({ id: r.id, employee_id: r.employee_id, submitted_at: r.submitted_at, last_day: r.last_day, reason: r.reason, status: r.status })
const checklistRow = (r: Row) => r.list === 'onboarding'
  ? { id: r.id, employee_id: r.employee_id, title: r.title, owner: r.owner, due_date: r.due_date, done: bool(r.done) }
  : { id: r.id, employee_id: r.employee_id, title: r.title, kind: r.kind, done: bool(r.done) }

/** Tugas yang boleh dilihat: admin semua; tim = ditugaskan ke saya (atau jabatan saya) atau dari bawahan; me = pengajuan saya. */
export async function taskScope(c: Ctx, scope: Scope) {
  if (scope === 'admin') return { sql: 'company_id = ?', args: [c.user.company_id] as unknown[] }
  if (scope === 'me') return { sql: 'requester_id = ?', args: [c.user.employee_id] as unknown[] }
  const me = await first(c, 'SELECT position_id FROM employees WHERE id = ?', c.user.employee_id)
  return {
    sql: `company_id = ? AND (approver_ref = ? OR (approver_kind = 'jabatan' AND approver_ref = ?) OR requester_id IN (SELECT id FROM employees WHERE manager_id = ?))`,
    args: [c.user.company_id, c.user.employee_id, me?.position_id ?? null, c.user.employee_id] as unknown[],
  }
}

/** Bulan kerja penuh + sisa cuti tahunan untuk pesangon. */
async function monthlyWage(c: Ctx, employeeId: string) {
  const row = await first(c, `SELECT COALESCE(SUM(i.amount), 0) wage FROM employee_pay_items i JOIN pay_components p ON p.id = i.component_id
    WHERE i.employee_id = ? AND p.bpjs_base = 1 AND p.kind = 'pendapatan'`, employeeId)
  return Number(row?.wage ?? 0)
}

export const requestRoutes: Route[] = [
  { method: 'GET', path: '/draft/flows', roles: ADMIN, handler: async (c) => list(c, (await all(c, 'SELECT * FROM approval_flows WHERE company_id = ? ORDER BY request_type, updated_at DESC', c.user.company_id)).map(flowRow)) },
  {
    method: 'POST', path: '/draft/flows', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['name', 'request_type'])
      if (!REQUEST_TYPES.includes(data.request_type as never)) fail(422, 'validasi', 'Jenis pengajuan tidak dikenal.', { request_type: 'Pilih jenis pengajuan.' })
      const steps = parseSteps(data.steps)
      await checkStepRefs(c, steps)
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO approval_flows (id, company_id, name, request_type, steps_json, active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, data.name, data.request_type, JSON.stringify(steps), data.active === false ? 0 : 1, now())
      return json(flowRow((await first(c, 'SELECT * FROM approval_flows WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'PATCH', path: '/draft/flows/:id', roles: ADMIN,
    async handler(c) {
      const flow = await first(c, 'SELECT * FROM approval_flows WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Alur')
      const data = await body(c)
      const steps = data.steps === undefined ? JSON.parse(String(flow.steps_json)) as Step[] : parseSteps(data.steps)
      await checkStepRefs(c, steps)
      if (data.request_type !== undefined && !REQUEST_TYPES.includes(data.request_type as never)) fail(422, 'validasi', 'Jenis pengajuan tidak dikenal.')
      await run(c, 'UPDATE approval_flows SET name = ?, request_type = ?, steps_json = ?, active = ?, updated_at = ? WHERE id = ?',
        data.name ?? flow.name, data.request_type ?? flow.request_type, JSON.stringify(steps), data.active === undefined ? flow.active : (data.active ? 1 : 0), now(), c.params.id)
      return flowRow((await first(c, 'SELECT * FROM approval_flows WHERE id = ?', c.params.id))!)
    },
  },
  {
    method: 'GET', path: '/draft/tasks',
    async handler(c) {
      const filter = await taskScope(c, scopeOf(c))
      return list(c, (await all(c, `SELECT * FROM approval_tasks WHERE ${filter.sql} ORDER BY created_at DESC LIMIT 2000`, ...filter.args)).map(taskRow))
    },
  },
  {
    method: 'POST', path: '/draft/tasks/decide', roles: ['manajer', 'admin_hr', 'owner'],
    async handler(c) {
      const data = await body(c)
      const ids = Array.isArray(data.ids) ? data.ids.map(String) : []
      if (!ids.length || ids.length > 200) fail(422, 'validasi', 'Pilih 1–200 tugas.')
      if (data.status !== 'disetujui' && data.status !== 'ditolak') fail(422, 'validasi', 'Status harus disetujui atau ditolak.')
      const tasks: Row[] = []
      for (const id of ids) {
        const task = await first(c, 'SELECT * FROM approval_tasks WHERE id = ? AND company_id = ?', id, c.user.company_id)
        await checkDecision(c, task, String(data.status))
        tasks.push(task!)
      }
      for (const task of tasks) await decide(c, task, data.status as 'disetujui' | 'ditolak', typeof data.note === 'string' ? data.note : null)
      return { decided: tasks.length }
    },
  },
  {
    method: 'GET', path: '/draft/overtime',
    async handler(c) {
      const f = ownerFilter(c, scopeOf(c))
      return list(c, (await all(c, `SELECT * FROM overtime_requests WHERE ${f.sql} ORDER BY date DESC LIMIT 2000`, ...f.args)).map(overtimeRow))
    },
  },
  {
    method: 'GET', path: '/draft/overtime/weekly',
    async handler(c) {
      const f = ownerFilter(c, scopeOf(c))
      const from = query(c, 'from')
      const rows = await all(c, `SELECT employee_id, date, minutes FROM overtime_requests WHERE ${f.sql} AND status != 'ditolak'
        AND (? IS NULL OR employee_id = ?) AND (? IS NULL OR date BETWEEN ? AND ?)`, ...f.args,
        query(c, 'employee_id') ?? null, query(c, 'employee_id') ?? null, from ?? null, from ? weekStart(from) : null, from ? addDays(weekStart(from), 6) : null)
      const totals = new Map<string, { employee_id: string; week_start: string; minutes: number }>()
      for (const r of rows) {
        const key = `${String(r.employee_id)}|${weekStart(String(r.date))}`
        const t = totals.get(key) ?? { employee_id: String(r.employee_id), week_start: weekStart(String(r.date)), minutes: 0 }
        t.minutes += Number(r.minutes)
        totals.set(key, t)
      }
      return list(c, [...totals.values()].sort((a, b) => b.week_start.localeCompare(a.week_start)).map(({ minutes, ...t }) => ({ ...t, hours: hours(minutes) })))
    },
  },
  // Multipart: date, start_time, end_time, reason, employee_consent ('true'/'false').
  {
    method: 'POST', path: '/draft/overtime',
    async handler(c) {
      const employee = await loadEmployee(c, ownEmployeeId(c))
      const f = await form(c)
      const input = Object.fromEntries(['date', 'start_time', 'end_time', 'reason'].map((k) => [k, String(f.get(k) ?? '').trim()]))
      required(input, ['date', 'start_time', 'end_time', 'reason'])
      if (!isDate(input.date)) fail(422, 'validasi', 'Tanggal tidak valid.', { date: 'Format YYYY-MM-DD.' })
      if (!HHMM.test(input.start_time) || !HHMM.test(input.end_time)) fail(422, 'validasi', 'Format jam HH:MM.')
      const minutes = overtimeMinutes(input.start_time, input.end_time)
      const sum = async (from: string, to: string) => Number((await first(c, `SELECT COALESCE(SUM(minutes), 0) n FROM overtime_requests
        WHERE employee_id = ? AND status != 'ditolak' AND date BETWEEN ? AND ?`, employee.id, from, to))?.n ?? 0)
      const check = overtimeCheck(minutes, await sum(input.date, input.date), await sum(weekStart(input.date), addDays(weekStart(input.date), 6)))
      if (check.error) fail(422, 'melewati_batas_lembur', check.error)
      const consent = ['true', 'on', '1'].includes(String(f.get('employee_consent')))
      const id = crypto.randomUUID()
      await run(c, `INSERT INTO overtime_requests (id, company_id, employee_id, date, start_time, end_time, minutes, reason, employee_consent, limit_warning, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, c.user.company_id, employee.id, input.date, input.start_time, input.end_time, minutes, input.reason, consent ? 1 : 0, check.warning, now())
      await openApproval(c, 'lembur', id, String(employee.id), `${String(employee.full_name)}: lembur ${input.date} ${input.start_time}–${input.end_time}`, minutes)
      return json(overtimeRow((await first(c, 'SELECT * FROM overtime_requests WHERE id = ?', id))!), 201)
    },
  },
  // shortcut: belum ada OCR otomatis; kolom kosong agar karyawan mengisi sendiri. Tambah Workers AI di Fase 3.
  { method: 'POST', path: '/draft/claims/ocr', handler: async () => ({ merchant: '', date: jakartaDate(), amount: 0, ocr_available: false }) },
  {
    method: 'GET', path: '/draft/claims',
    async handler(c) {
      const f = ownerFilter(c, scopeOf(c))
      return list(c, await Promise.all((await all(c, `SELECT * FROM claims WHERE ${f.sql} ORDER BY created_at DESC LIMIT 2000`, ...f.args)).map((r) => claimRow(c, r))))
    },
  },
  // Multipart: category, merchant, date, amount, receipt (foto/PDF struk).
  {
    method: 'POST', path: '/draft/claims',
    async handler(c) {
      const employee = await loadEmployee(c, ownEmployeeId(c))
      const f = await form(c)
      const amount = Number(f.get('amount'))
      const category = String(f.get('category') ?? '').trim()
      if (!category) fail(422, 'validasi', 'Pilih kategori.', { category: 'Wajib diisi.' })
      if (!Number.isInteger(amount) || amount <= 0) fail(422, 'validasi', 'Nominal harus bilangan bulat rupiah lebih dari 0.', { amount: 'Isi nominal.' })
      const date = String(f.get('date') ?? '')
      if (date && !isDate(date)) fail(422, 'validasi', 'Tanggal struk tidak valid.', { date: 'Format YYYY-MM-DD.' })
      const receipt = await storeUpload(c, f.get('receipt'), 'receipts')
      if (!receipt) fail(422, 'validasi', 'Foto struk wajib diunggah.', { receipt: 'Wajib diisi.' })
      const id = crypto.randomUUID()
      await run(c, `INSERT INTO claims (id, company_id, employee_id, category, amount, merchant, receipt_date, receipt_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, c.user.company_id, employee.id, category, amount, String(f.get('merchant') ?? '').trim() || null, date || null, receipt, now())
      await openApproval(c, 'reimbursement', id, String(employee.id), `${String(employee.full_name)}: ${category} Rp${amount.toLocaleString('id-ID')}`, amount)
      return json(await claimRow(c, (await first(c, 'SELECT * FROM claims WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'GET', path: '/draft/loans',
    async handler(c) {
      const f = ownerFilter(c, scopeOf(c))
      const loans = await all(c, `SELECT * FROM loans WHERE ${f.sql} ORDER BY created_at DESC LIMIT 2000`, ...f.args)
      return list(c, await Promise.all(loans.map(async (l) => ({
        id: l.id, employee_id: l.employee_id, kind: l.kind, principal: Number(l.principal), reason: l.reason, status: l.status,
        installments: (await all(c, 'SELECT period, amount, paid FROM loan_installments WHERE loan_id = ? ORDER BY period', l.id))
          .map((i) => ({ period: i.period, amount: Number(i.amount), paid: bool(i.paid) })),
      }))))
    },
  },
  // Multipart: principal, reason. Setelah disetujui, dipotong penuh di payroll periode berikutnya yang belum dikunci.
  {
    method: 'POST', path: '/draft/loans',
    async handler(c) {
      const employee = await loadEmployee(c, ownEmployeeId(c))
      const f = await form(c)
      const principal = Number(f.get('principal'))
      const reason = String(f.get('reason') ?? '').trim()
      if (!Number.isInteger(principal) || principal <= 0) fail(422, 'validasi', 'Pokok kasbon harus bilangan bulat rupiah lebih dari 0.', { principal: 'Isi nominal.' })
      if (!reason) fail(422, 'validasi', 'Isi alasan.', { reason: 'Wajib diisi.' })
      // Tenor (bulan): kasbon biasa 1x potong; pinjaman karyawan/koperasi bisa dicicil sampai 24 bulan.
      const tenor = f.get('tenor') === null || f.get('tenor') === '' ? 1 : Number(f.get('tenor'))
      if (!Number.isInteger(tenor) || tenor < 1 || tenor > 24) fail(422, 'validasi', 'Tenor 1–24 bulan.', { tenor: 'Isi 1–24.' })
      if (await first(c, "SELECT id FROM loans WHERE employee_id = ? AND status = 'menunggu'", employee.id)) fail(409, 'masih_menunggu', 'Masih ada kasbon yang menunggu persetujuan.')
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO loans (id, company_id, employee_id, kind, principal, reason, tenor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, employee.id, tenor > 1 ? 'pinjaman' : 'kasbon', principal, reason, tenor, now())
      await openApproval(c, 'kasbon', id, String(employee.id), `${String(employee.full_name)}: ${tenor > 1 ? `pinjaman ${tenor} bulan` : 'kasbon'} Rp${principal.toLocaleString('id-ID')}`, principal)
      return json({ id, employee_id: employee.id, kind: tenor > 1 ? 'pinjaman' : 'kasbon', principal, reason, tenor, status: 'menunggu', installments: [] }, 201)
    },
  },
  {
    method: 'GET', path: '/draft/resignations',
    async handler(c) {
      const f = ownerFilter(c, scopeOf(c))
      return list(c, (await all(c, `SELECT * FROM resignations WHERE ${f.sql} ORDER BY submitted_at DESC`, ...f.args)).map(resignationRow))
    },
  },
  // Multipart: last_day, reason. Checklist offboarding dibuat otomatis.
  {
    method: 'POST', path: '/draft/resignations',
    async handler(c) {
      const employee = await loadEmployee(c, ownEmployeeId(c))
      const f = await form(c)
      const lastDay = String(f.get('last_day') ?? '')
      const reason = String(f.get('reason') ?? '').trim()
      if (!isDate(lastDay) || lastDay < jakartaDate()) fail(422, 'validasi', 'Hari kerja terakhir harus hari ini atau setelahnya.', { last_day: 'Tanggal tidak valid.' })
      if (!reason) fail(422, 'validasi', 'Isi alasan.', { reason: 'Wajib diisi.' })
      if (await first(c, "SELECT id FROM resignations WHERE employee_id = ? AND status IN ('menunggu','disetujui')", employee.id)) fail(409, 'sudah_ada', 'Pengajuan pengunduran diri Anda masih berjalan.')
      const id = crypto.randomUUID()
      const at = now()
      await run(c, 'INSERT INTO resignations (id, company_id, employee_id, submitted_at, last_day, reason) VALUES (?, ?, ?, ?, ?, ?)', id, c.user.company_id, employee.id, at, lastDay, reason)
      for (const [kind, title] of [['aset', 'Pengembalian aset'], ['serah_terima', 'Serah terima pekerjaan'], ['akses', 'Pencabutan akses sistem'], ['dokumen', 'Dokumen keluar dan surat pengalaman kerja']]) {
        await run(c, "INSERT INTO checklist_tasks (id, company_id, employee_id, list, title, kind, created_at) VALUES (?, ?, ?, 'offboarding', ?, ?, ?)",
          crypto.randomUUID(), c.user.company_id, employee.id, title, kind, at)
      }
      await openApproval(c, 'resign', id, String(employee.id), `${String(employee.full_name)}: resign, hari terakhir ${lastDay}`)
      return json(resignationRow((await first(c, 'SELECT * FROM resignations WHERE id = ?', id))!), 201)
    },
  },
  // Selesaikan offboarding: harus disetujui dan semua aset kembali. Status karyawan menjadi resign dan akunnya dinonaktifkan.
  {
    method: 'POST', path: '/draft/resignations/:id/finish', roles: ADMIN,
    async handler(c) {
      const r = await first(c, 'SELECT * FROM resignations WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Pengunduran diri')
      if (r.status !== 'disetujui') fail(409, 'belum_disetujui', 'Pengunduran diri belum disetujui.')
      const held = await all(c, 'SELECT name FROM assets WHERE holder_employee_id = ?', r.employee_id)
      if (held.length) fail(409, 'aset_belum_kembali', `Kembalikan aset sebelum menyelesaikan offboarding: ${held.map((a) => String(a.name)).join(', ')}.`)
      const users = await all(c, 'SELECT id FROM users WHERE employee_id = ?', r.employee_id)
      await c.env.DB.batch([
        c.env.DB.prepare("UPDATE resignations SET status = 'selesai' WHERE id = ?").bind(r.id),
        c.env.DB.prepare("UPDATE employees SET status = 'resign' WHERE id = ?").bind(r.employee_id),
        c.env.DB.prepare('UPDATE users SET active = 0 WHERE employee_id = ?').bind(r.employee_id),
        ...users.map((u) => c.env.DB.prepare('UPDATE api_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now(), u.id)),
      ])
      return resignationRow({ ...r, status: 'selesai' })
    },
  },
  {
    method: 'GET', path: '/draft/offboarding',
    async handler(c) {
      const f = ownerFilter(c, scopeOf(c))
      return list(c, (await all(c, `SELECT * FROM checklist_tasks WHERE list = 'offboarding' AND ${f.sql} ORDER BY created_at`, ...f.args)).map(checklistRow))
    },
  },
  {
    method: 'PATCH', path: '/draft/offboarding/:id',
    async handler(c) {
      const t = await first(c, "SELECT * FROM checklist_tasks WHERE id = ? AND company_id = ? AND list = 'offboarding'", c.params.id, c.user.company_id) ?? notFound('Tugas')
      const own = t.employee_id === c.user.employee_id && ['serah_terima', 'dokumen'].includes(String(t.kind))
      if (!isAdmin(c) && !own) fail(403, 'dilarang', 'Tugas ini diselesaikan oleh Admin HR.')
      const done = (await body(c)).done
      if (typeof done !== 'boolean') fail(422, 'validasi', 'Kirim { done: true/false }.')
      await run(c, 'UPDATE checklist_tasks SET done = ? WHERE id = ?', done ? 1 : 0, t.id)
      return checklistRow({ ...t, done })
    },
  },
  // Rincian pesangon: alasan "resign" bila ada pengajuan pengunduran diri, selain itu ?reason=phk.
  {
    method: 'GET', path: '/draft/severance/:employee_id', roles: ADMIN,
    async handler(c) {
      const employee = await loadEmployee(c, c.params.employee_id)
      const resignation = await first(c, "SELECT last_day FROM resignations WHERE employee_id = ? AND status != 'ditolak' ORDER BY submitted_at DESC LIMIT 1", employee.id)
      const endDate = String(resignation?.last_day ?? query(c, 'end_date') ?? jakartaDate())
      const reason = resignation ? 'resign' : (query(c, 'reason') === 'resign' ? 'resign' : 'phk')
      const annual = (await balances(c, employee, Number(endDate.slice(0, 4))))[0]
      const result = severance({ reason, joinDate: String(employee.join_date), endDate, monthlyWage: await monthlyWage(c, String(employee.id)), unusedLeaveDays: Math.max(0, annual?.remaining ?? 0) })
      return { employee_id: employee.id, ...result }
    },
  },
  {
    method: 'GET', path: '/draft/team', roles: ['manajer', 'admin_hr', 'owner'],
    async handler(c) {
      const date = query(c, 'date') ?? jakartaDate()
      if (!isDate(date)) fail(422, 'validasi', 'Tanggal tidak valid.')
      const managerId = ownEmployeeId(c)
      const team = `SELECT id FROM employees WHERE manager_id = ? AND status IN ('aktif','cuti')`
      return {
        attendance: (await all(c, `SELECT a.id, e.full_name name, a.check_in_at, a.status FROM attendance a JOIN employees e ON e.id = a.employee_id
          WHERE a.employee_id IN (${team}) AND a.date = ? ORDER BY e.full_name`, managerId, date)).map((r) => ({ ...r, check_in_at: r.check_in_at ?? null })),
        leave: await all(c, `SELECT l.id, e.full_name name, l.start_date, l.end_date FROM leave_requests l JOIN employees e ON e.id = l.employee_id
          WHERE l.employee_id IN (${team}) AND l.status = 'disetujui' AND l.end_date >= ? AND l.start_date <= ? ORDER BY l.start_date`,
          managerId, addDays(date, -31), addDays(date, 62)),
      }
    },
  },
]

