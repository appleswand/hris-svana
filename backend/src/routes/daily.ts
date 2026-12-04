// Laporan harian karyawan: aktivitas + angka per KPI bersumber "laporan". Angka baru menambah capaian KPI
// setelah divalidasi atasan (atau Admin HR), agar KPI tidak bisa diisi sendiri tanpa pemeriksaan.
import { all, body, fail, first, form, isAdmin, json, list, notFound, query, run } from '../http.ts'
import { addDays, isDate, jakartaDate } from '../rules/time.ts'
import { assertApprover, employeeScope, notify, now, ownEmployeeId, signedUrl, storeUpload, usersOfEmployees } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'

const STATUSES = ['disetujui', 'dikoreksi', 'ditolak']
const BACKDATE_DAYS = 3

/** KPI bersumber laporan yang berlaku untuk karyawan: miliknya, unitnya, atau perusahaan. */
async function reportableKrs(c: Ctx, employeeId: string) {
  const unit = (await first(c, 'SELECT org_unit_id FROM employees WHERE id = ?', employeeId))?.org_unit_id
  return all(c, `SELECT k.id key_result_id, k.title, k.unit, k.target, o.title objective_title FROM key_results k JOIN objectives o ON o.id = k.objective_id
    WHERE o.company_id = ? AND k.source = 'laporan' AND ((o.owner_kind = 'karyawan' AND o.owner_id = ?) OR (o.owner_kind = 'unit' AND o.owner_id = ?) OR o.owner_kind = 'perusahaan')
    ORDER BY o.created_at, k.position`, c.user.company_id, employeeId, unit ?? '')
}

function parseMetrics(raw: unknown, allowed: Set<string>) {
  let value: unknown
  try { value = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw ?? {} } catch { fail(422, 'validasi', 'Angka KPI tidak terbaca.', { metrics: 'Format tidak valid.' }) }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(422, 'validasi', 'Angka KPI tidak terbaca.', { metrics: 'Format tidak valid.' })
  const out: Record<string, number> = {}
  for (const [key, n] of Object.entries(value as Row)) {
    if (n === '' || n === null || n === undefined) continue
    if (!allowed.has(key)) fail(422, 'validasi', 'Ada KPI yang tidak berlaku untuk Anda.', { metrics: 'KPI tidak dikenal.' })
    const num = Number(n)
    if (!Number.isFinite(num) || num < 0 || num > 1e9) fail(422, 'validasi', 'Angka KPI harus 0 atau lebih.', { metrics: 'Isi angka.' })
    out[key] = num
  }
  return out
}

async function reportRow(c: Ctx, r: Row) {
  return {
    id: r.id, employee_id: r.employee_id, employee_name: r.employee_name ?? null, date: r.date, activities: r.activities, obstacles: r.obstacles ?? null,
    metrics: JSON.parse(String(r.metrics_json ?? '{}')), approved: r.approved_json ? JSON.parse(String(r.approved_json)) : null,
    attachment_url: await signedUrl(c, r.attachment_key, 3600), status: r.status, review_note: r.review_note ?? null, reviewed_at: r.reviewed_at ?? null,
  }
}

export const dailyRoutes: Route[] = [
  { method: 'GET', path: '/daily-reports/form', handler: async (c) => list(c, await reportableKrs(c, ownEmployeeId(c))) },
  {
    method: 'GET', path: '/daily-reports',
    async handler(c) {
      // scope=me: milik sendiri; selain itu: yang boleh dilihat (tim untuk manajer, semua untuk admin).
      const mine = query(c, 'scope') === 'me' || (!isAdmin(c) && c.user.role !== 'manajer')
      const scope = mine ? { sql: 'e.id = ?', args: [ownEmployeeId(c)] } : employeeScope(c)
      const rows = await all(c, `SELECT d.*, e.full_name employee_name FROM daily_reports d JOIN employees e ON e.id = d.employee_id
        WHERE d.company_id = ? AND ${scope.sql} AND (? IS NULL OR d.status = ?) AND d.date BETWEEN ? AND ? ORDER BY d.date DESC, e.full_name LIMIT 500`,
        c.user.company_id, ...scope.args, query(c, 'status') ?? null, query(c, 'status') ?? null, query(c, 'from') ?? addDays(jakartaDate(), -31), query(c, 'to') ?? jakartaDate())
      return list(c, await Promise.all(rows.map((r) => reportRow(c, r))))
    },
  },
  // Multipart: date (opsional, maks. 3 hari ke belakang), activities, obstacles, metrics (JSON { key_result_id: angka }), attachment (opsional).
  {
    method: 'POST', path: '/daily-reports',
    async handler(c) {
      const employeeId = ownEmployeeId(c)
      const data = await form(c)
      const today = jakartaDate()
      const date = String(data.get('date') || today)
      if (!isDate(date) || date > today || date < addDays(today, -BACKDATE_DAYS)) fail(422, 'validasi', `Tanggal laporan hari ini atau paling lama ${BACKDATE_DAYS} hari lalu.`, { date: 'Tanggal tidak valid.' })
      const activities = String(data.get('activities') ?? '').trim()
      if (activities.length < 10 || activities.length > 4000) fail(422, 'validasi', 'Tulis aktivitas hari ini (10–4.000 karakter).', { activities: 'Minimal 10 karakter.' })
      const obstacles = String(data.get('obstacles') ?? '').trim().slice(0, 2000) || null
      const metrics = parseMetrics(data.get('metrics'), new Set((await reportableKrs(c, employeeId)).map((k) => String(k.key_result_id))))
      const existing = await first(c, 'SELECT id, status FROM daily_reports WHERE employee_id = ? AND date = ?', employeeId, date)
      if (existing && existing.status !== 'diajukan') fail(409, 'sudah_divalidasi', 'Laporan tanggal ini sudah divalidasi dan tidak bisa diubah.')
      const attachment = await storeUpload(c, data.get('attachment'), `laporan/${date}`, { maxMb: 5 })
      const id = String(existing?.id ?? crypto.randomUUID())
      await run(c, `INSERT INTO daily_reports (id, company_id, employee_id, date, activities, obstacles, metrics_json, attachment_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (employee_id, date) DO UPDATE SET activities = excluded.activities, obstacles = excluded.obstacles, metrics_json = excluded.metrics_json,
          attachment_key = COALESCE(excluded.attachment_key, daily_reports.attachment_key)`,
        id, c.user.company_id, employeeId, date, activities, obstacles, JSON.stringify(metrics), attachment, now())
      const manager = (await first(c, 'SELECT manager_id FROM employees WHERE id = ?', employeeId))?.manager_id
      if (!existing && manager) await notify(c, await usersOfEmployees(c, [String(manager)]), 'Laporan harian menunggu validasi', `${c.user.full_name} · ${date}`, '/app/laporan')
      return json(await reportRow(c, (await first(c, 'SELECT * FROM daily_reports WHERE id = ?', id))!), existing ? 200 : 201)
    },
  },
  // Validasi atasan/Admin HR: { status: disetujui | dikoreksi | ditolak, metrics? (angka koreksi), note? }.
  {
    method: 'POST', path: '/daily-reports/:id/review',
    async handler(c) {
      const report = await first(c, 'SELECT * FROM daily_reports WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Laporan harian')
      await assertApprover(c, String(report.employee_id))
      if (report.status !== 'diajukan') fail(409, 'sudah_divalidasi', 'Laporan ini sudah divalidasi.')
      const data = await body(c)
      const status = String(data.status)
      if (!STATUSES.includes(status)) fail(422, 'validasi', 'Status: disetujui, dikoreksi, atau ditolak.', { status: 'Tidak dikenal.' })
      const note = typeof data.note === 'string' ? data.note.trim().slice(0, 1000) : null
      if (status !== 'disetujui' && !note) fail(422, 'validasi', 'Tulis alasan koreksi atau penolakan.', { note: 'Wajib diisi.' })
      const allowed = new Set((await reportableKrs(c, String(report.employee_id))).map((k) => String(k.key_result_id)))
      const approved = status === 'ditolak' ? {} : status === 'dikoreksi' ? parseMetrics(data.metrics, allowed) : JSON.parse(String(report.metrics_json))
      const at = now()
      const statements = [c.env.DB.prepare('UPDATE daily_reports SET status = ?, approved_json = ?, reviewer_id = ?, review_note = ?, reviewed_at = ? WHERE id = ?')
        .bind(status, JSON.stringify(approved), c.user.id, note, at, report.id)]
      // Angka yang divalidasi menambah capaian KPI bersumber laporan (tercatat sebagai check-in).
      for (const [kr, value] of Object.entries(approved as Record<string, number>)) {
        if (!value || !allowed.has(kr)) continue
        statements.push(c.env.DB.prepare('UPDATE key_results SET current = current + ? WHERE id = ?').bind(value, kr))
        statements.push(c.env.DB.prepare('INSERT INTO kr_checkins (id, key_result_id, value, user_id, created_at) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), kr, value, c.user.id, at))
      }
      await c.env.DB.batch(statements)
      await notify(c, await usersOfEmployees(c, [String(report.employee_id)]), `Laporan harian ${String(report.date)} ${status}`, note ?? 'Terima kasih.', '/app/laporan')
      return reportRow(c, (await first(c, 'SELECT * FROM daily_reports WHERE id = ?', report.id))!)
    },
  },
]
