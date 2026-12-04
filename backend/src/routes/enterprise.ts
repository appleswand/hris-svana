// Fase 4 · Multi-entitas, konsolidasi, risiko keluar (berbasis aturan), dan simulasi biaya.
import { encrypt, mask } from '../crypto.ts'
import { ADMIN, all, body, fail, first, json, list, notFound, query, run, textField } from '../http.ts'
import { bpjs, companyTotal } from '../rules/bpjs.ts'
import { addDays, jakartaDate } from '../rules/time.ts'
import { now, ruleValue } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'
import { complianceItems } from './assistant.ts'

const ACTIVE = "e.status IN ('aktif', 'cuti')"
const ENTITY = 'COALESCE(e.entity_id, e.company_id)'
const KINDS = ['kenaikan_umk', 'tambah_karyawan', 'kenaikan_gaji']
const BPJS_TYPES = ['PKWTT', 'PKWT']
const rp = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID')
const round1 = (n: number) => Math.round(n * 10) / 10

/** Faktor risiko keluar dan bobotnya: ditetapkan manual, belum divalidasi dengan data historis. */
export const ATTRITION_FACTORS = {
  kontrak: { label: 'Kontrak PKWT berakhir dalam 60 hari', weight: 0.3 },
  masa: { label: 'Masa kerja kurang dari 1 tahun', weight: 0.2 },
  lembur: { label: 'Lembur lebih dari 40 jam dalam 4 minggu', weight: 0.2 },
  telat: { label: 'Terlambat 4 kali atau lebih dalam 30 hari', weight: 0.15 },
  kinerja: { label: 'Kinerja rendah pada kalibrasi terakhir', weight: 0.15 },
}
export const riskLevel = (score: number) => score >= 0.5 ? 'tinggi' : score >= 0.25 ? 'sedang' : 'rendah'

/** entity_id dari query: "all" (bawaan) atau ID entitas milik organisasi ini. */
async function scopeOf(c: Ctx) {
  const id = query(c, 'entity_id') ?? 'all'
  if (id !== 'all') await first(c, 'SELECT id FROM entities WHERE id = ? AND company_id = ?', id, c.user.company_id) ?? notFound('Entitas')
  return id
}
const entityFilter = (scope: string) => scope === 'all' ? { sql: '', args: [] as unknown[] } : { sql: ` AND ${ENTITY} = ?`, args: [scope] as unknown[] }

async function entityRows(c: Ctx) {
  return all(c, `SELECT x.*, (SELECT COUNT(*) FROM employees e WHERE ${ENTITY} = x.id AND ${ACTIVE}) headcount
    FROM entities x WHERE x.company_id = ? ORDER BY x.parent_entity_id IS NOT NULL, x.name`, c.user.company_id)
}
const entityRow = (r: Row) => ({ id: r.id, name: r.name, npwp_masked: r.npwp_masked, parent_entity_id: r.parent_entity_id ?? null, headcount: Number(r.headcount) })

/** Turnover setahun: keluar (resign disetujui/selesai, hari terakhir 12 bulan ke belakang) ÷ rata-rata headcount × 100. */
export const turnover = (headcount: number, leavers: number) => headcount + leavers ? round1(100 * leavers / (headcount + leavers / 2)) : 0

async function metrics(c: Ctx, scope: string) {
  const f = entityFilter(scope)
  const today = jakartaDate()
  const headcount = Number((await first(c, `SELECT COUNT(*) n FROM employees e WHERE e.company_id = ? AND ${ACTIVE}${f.sql}`, c.user.company_id, ...f.args))?.n ?? 0)
  const latest = await first(c, "SELECT id FROM payroll_runs WHERE company_id = ? AND status IN ('dikunci', 'dibayar') ORDER BY period DESC LIMIT 1", c.user.company_id)
  const payroll = latest ? Number((await first(c, `SELECT COALESCE(SUM(s.gross), 0) n FROM payslips s JOIN employees e ON e.id = s.employee_id WHERE s.run_id = ?${f.sql}`,
    latest.id, ...f.args))?.n ?? 0) : 0
  const leavers = Number((await first(c, `SELECT COUNT(*) n FROM resignations r JOIN employees e ON e.id = r.employee_id
    WHERE r.company_id = ? AND r.status IN ('disetujui', 'selesai') AND r.last_day BETWEEN ? AND ?${f.sql}`, c.user.company_id, addDays(today, -365), today, ...f.args))?.n ?? 0)
  const critical = (await complianceItems(c, scope === 'all' ? undefined : scope)).filter((i) => i.severity === 'kritis').length
  return { headcount, payroll_total: payroll, turnover_rate: turnover(headcount, leavers), compliance_critical: critical }
}

async function validEntity(c: Ctx, data: Row, selfId?: string) {
  const name = textField(data, 'name', 150)
  const npwp = typeof data.npwp === 'string' ? data.npwp.replace(/\D/g, '') : ''
  if (npwp && !/^\d{15,16}$/.test(npwp)) fail(422, 'validasi', 'NPWP 15 atau 16 digit.', { npwp: 'Tidak valid.' })
  const parent = data.parent_entity_id ? String(data.parent_entity_id) : null
  // Induk harus entitas organisasi ini dan tidak boleh membuat lingkaran.
  for (let id = parent, depth = 0; id; depth++) {
    const row = await first(c, 'SELECT id, parent_entity_id FROM entities WHERE id = ? AND company_id = ?', id, c.user.company_id)
    if (!row || id === selfId || depth > 20) fail(422, 'validasi', 'Entitas induk tidak valid.', { parent_entity_id: 'Tidak valid.' })
    id = (row!.parent_entity_id as string | null) ?? null
  }
  return { name, npwp, parent }
}

// ---------- Simulasi biaya ----------

export interface SimInput { kind: string; value: number; scope: string }

async function validInputs(c: Ctx, raw: unknown) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 5) fail(422, 'validasi', 'Isi 1–5 parameter simulasi.', { inputs: 'Periksa parameter.' })
  const entities = new Set((await all(c, 'SELECT id FROM entities WHERE company_id = ?', c.user.company_id)).map((r) => String(r.id)))
  return (raw as Row[]).map((input, i): SimInput => {
    const kind = String(input?.kind), value = Number(input?.value), scope = String(input?.scope ?? 'all')
    const ok = KINDS.includes(kind) && (scope === 'all' || entities.has(scope)) && (
      kind === 'kenaikan_umk' ? Number.isInteger(value) && value > 0 && value <= 100_000_000
        : kind === 'tambah_karyawan' ? Number.isInteger(value) && value > 0 && value <= 10_000
          : Number.isFinite(value) && value >= -50 && value <= 100)
    if (!ok) fail(422, 'validasi', 'UMK baru dalam rupiah, kenaikan gaji −50–100%, tambah karyawan 1–10.000, dan entitas yang dikenal.', { [`inputs.${i}`]: 'Tidak valid.' })
    return { kind, value, scope }
  })
}

/**
 * Biaya bulanan per karyawan = komponen pendapatan tetap + iuran BPJS bagian perusahaan (PKWTT/PKWT).
 * Kenaikan gaji dan penyesuaian UMK menambah gaji pokok.
 */
export async function simulate(c: Ctx, inputs: SimInput[]) {
  const today = jakartaDate()
  const company = (await first(c, 'SELECT * FROM companies WHERE id = ?', c.user.company_id))!
  const [jpCap, kesCap] = await Promise.all([ruleValue(c, 'jp_wage_cap', today), ruleValue(c, 'kes_wage_cap', today)])
  const entities = await all(c, 'SELECT id, name FROM entities WHERE company_id = ? ORDER BY name', c.user.company_id)
  const covered = new Set(inputs.some((i) => i.scope === 'all') ? entities.map((e) => String(e.id)) : inputs.map((i) => i.scope))
  const people = (await all(c, `SELECT e.id, ${ENTITY} entity, e.employment_type, COALESCE(u.name, 'Tanpa unit') unit FROM employees e
    LEFT JOIN org_units u ON u.id = e.org_unit_id WHERE e.company_id = ? AND ${ACTIVE}`, c.user.company_id)).filter((p) => covered.has(String(p.entity)))
  const items = new Map<string, Row[]>()
  for (const r of await all(c, `SELECT i.employee_id, i.amount, p.code, p.bpjs_base FROM employee_pay_items i JOIN pay_components p ON p.id = i.component_id
    WHERE p.company_id = ? AND p.kind = 'pendapatan'`, c.user.company_id)) {
    items.set(String(r.employee_id), [...items.get(String(r.employee_id)) ?? [], r])
  }
  const gpIsBase = Number((await first(c, "SELECT bpjs_base FROM pay_components WHERE company_id = ? AND code = 'GAJI_POKOK'", c.user.company_id))?.bpjs_base ?? 1) === 1
  const amount = (id: string, code: string) => (items.get(id) ?? []).filter((r) => r.code === code).reduce((t, r) => t + Number(r.amount), 0)
  const cost = (p: Row, raise: number, umk: number | null) => {
    const own = items.get(String(p.id)) ?? []
    const earnings = own.reduce((t, r) => t + Number(r.amount), 0) + raise
    const base = own.filter((r) => Number(r.bpjs_base) === 1).reduce((t, r) => t + Number(r.amount), 0) + (gpIsBase ? raise : 0)
    const employer = BPJS_TYPES.includes(String(p.employment_type)) ? companyTotal(bpjs({ base, jkkRate: Number(company.jkk_rate), jpCap, kesCap, umk })) : 0
    return earnings + employer
  }

  const notes: string[] = []
  const counts = inputs.map(() => 0)
  const rows = people.map((p) => {
    const id = String(p.id)
    let raise = 0
    let umk = company.umk === null ? null : Number(company.umk)
    inputs.forEach((input, i) => {
      if (input.scope !== 'all' && input.scope !== p.entity) return
      if (input.kind === 'kenaikan_gaji') {
        const add = Math.round((amount(id, 'GAJI_POKOK') + raise) * input.value / 100)
        if (add) { raise += add; counts[i]++ }
      } else if (input.kind === 'kenaikan_umk' && BPJS_TYPES.includes(String(p.employment_type))) {
        umk = input.value
        const wage = amount(id, 'GAJI_POKOK') + amount(id, 'TUNJ_TETAP') + raise
        if (wage > 0 && wage < input.value) { raise += input.value - wage; counts[i]++ }
      }
    })
    return { entity: String(p.entity), unit: String(p.unit), before: Math.round(cost(p, 0, company.umk === null ? null : Number(company.umk))), after: Math.round(cost(p, raise, umk)) }
  })

  const byEntity = new Map(entities.filter((e) => covered.has(String(e.id))).map((e) => [String(e.id), { name: String(e.name), before: 0, after: 0 }]))
  const byUnit = new Map<string, { name: string; before: number; after: number }>()
  for (const r of rows) {
    const e = byEntity.get(r.entity)!
    e.before += r.before; e.after += r.after
    const u = byUnit.get(r.unit) ?? { name: r.unit, before: 0, after: 0 }
    u.before += r.before; u.after += r.after
    byUnit.set(r.unit, u)
  }
  inputs.forEach((input, i) => {
    if (input.kind === 'kenaikan_gaji') notes.push(`Gaji pokok ${input.value}% untuk ${counts[i]} karyawan.`)
    if (input.kind === 'kenaikan_umk') notes.push(`${counts[i]} karyawan PKWTT/PKWT dinaikkan ke UMK ${rp(input.value)}; dasar minimum BPJS Kesehatan ikut UMK baru.`)
    if (input.kind !== 'tambah_karyawan') return
    const pool = rows.filter((r) => input.scope === 'all' || r.entity === input.scope)
    const average = pool.length ? Math.round(pool.reduce((t, r) => t + r.before, 0) / pool.length) : 0
    const added = average * input.value
    const target = input.scope === 'all' ? 'baru' : input.scope
    const line = byEntity.get(target) ?? { name: 'Karyawan baru (entitas belum ditentukan)', before: 0, after: 0 }
    line.after += added
    byEntity.set(target, line)
    const unit = byUnit.get('__baru') ?? { name: 'Karyawan baru', before: 0, after: 0 }
    unit.after += added
    byUnit.set('__baru', unit)
    notes.push(`${input.value} karyawan baru × rata-rata biaya ${rp(average)} per bulan${average ? '' : ' (belum ada data gaji untuk rata-rata)'}.`)
  })
  notes.push('Biaya = komponen pendapatan tetap + iuran BPJS bagian perusahaan. Belum termasuk THR, lembur, bonus, dan pajak yang ditanggung perusahaan.')
  const lines = (m: Map<string, { name: string; before: number; after: number }>) => [...m.values()]
  return {
    monthly_cost_before: lines(byEntity).reduce((t, l) => t + l.before, 0),
    monthly_cost_after: lines(byEntity).reduce((t, l) => t + l.after, 0),
    by_entity: lines(byEntity),
    by_unit: lines(byUnit).sort((a, b) => b.after - a.after),
    notes,
  }
}

const simulationRow = (r: Row) => ({ id: r.id, name: r.name, inputs: JSON.parse(String(r.inputs_json)), result: JSON.parse(String(r.result_json)), created_at: r.created_at })

export const enterpriseRoutes: Route[] = [
  {
    method: 'GET', path: '/entities', roles: ADMIN,
    handler: async (c) => list(c, (await entityRows(c)).map(entityRow)),
  },
  // Tambahan backend (belum ada layarnya): kelola entitas. Karyawan dipindah lewat PATCH /employees/:id { entity_id }.
  {
    method: 'POST', path: '/entities', roles: ADMIN,
    async handler(c) {
      const v = await validEntity(c, await body(c))
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO entities (id, company_id, name, npwp_enc, npwp_masked, parent_entity_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, v.name, v.npwp ? await encrypt(v.npwp, c.env.DATA_KEY) : null, v.npwp ? mask(v.npwp) : '', v.parent ?? c.user.company_id, now())
      return json(entityRow((await entityRows(c)).find((r) => r.id === id)!), 201)
    },
  },
  {
    method: 'PATCH', path: '/entities/:id', roles: ADMIN,
    async handler(c) {
      const current = await first(c, 'SELECT * FROM entities WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Entitas')
      const data = { name: current.name, parent_entity_id: current.parent_entity_id, ...await body(c) }
      if (current.id === c.user.company_id && data.parent_entity_id) fail(422, 'validasi', 'Entitas utama tidak punya induk.', { parent_entity_id: 'Kosongkan.' })
      const v = await validEntity(c, data, String(current.id))
      await run(c, 'UPDATE entities SET name = ?, parent_entity_id = ? WHERE id = ?', v.name, v.parent, current.id)
      if (v.npwp) await run(c, 'UPDATE entities SET npwp_enc = ?, npwp_masked = ? WHERE id = ?', await encrypt(v.npwp, c.env.DATA_KEY), mask(v.npwp), current.id)
      return entityRow((await entityRows(c)).find((r) => r.id === current.id)!)
    },
  },
  {
    method: 'GET', path: '/consolidated-summary', roles: ADMIN,
    async handler(c) {
      const scope = await scopeOf(c)
      const ids = (await entityRows(c)).map((r) => String(r.id)).filter((id) => scope === 'all' || id === scope)
      return {
        entities: await Promise.all(ids.map(async (id) => ({ entity_id: id, ...await metrics(c, id) }))),
        totals: await metrics(c, scope),
      }
    },
  },
  {
    method: 'GET', path: '/analytics/attrition', roles: ADMIN,
    async handler(c) {
      const f = entityFilter(await scopeOf(c))
      const today = jakartaDate()
      const people = await all(c, `SELECT e.id, e.join_date, e.org_unit_id, u.name unit FROM employees e LEFT JOIN org_units u ON u.id = e.org_unit_id
        WHERE e.company_id = ? AND ${ACTIVE}${f.sql}`, c.user.company_id, ...f.args)
      const ids = (sql: string, ...args: unknown[]) => all(c, sql, ...args).then((rows) => new Set(rows.map((r) => String(r.employee_id))))
      const [ending, overtime, late] = await Promise.all([
        ids(`SELECT k.employee_id FROM contracts k WHERE k.company_id = ? AND k.type = 'PKWT' AND k.end_date BETWEEN ? AND ?
          AND k.start_date = (SELECT MAX(start_date) FROM contracts WHERE employee_id = k.employee_id)`, c.user.company_id, today, addDays(today, 60)),
        ids(`SELECT employee_id FROM overtime_requests WHERE company_id = ? AND status = 'disetujui' AND date BETWEEN ? AND ?
          GROUP BY employee_id HAVING SUM(minutes) > 2400`, c.user.company_id, addDays(today, -27), today),
        ids(`SELECT employee_id FROM attendance WHERE company_id = ? AND late_minutes > 0 AND date BETWEEN ? AND ?
          GROUP BY employee_id HAVING COUNT(*) >= 4`, c.user.company_id, addDays(today, -29), today),
      ])
      const cycle = await first(c, 'SELECT id FROM review_cycles WHERE company_id = ? ORDER BY start_date DESC, created_at DESC LIMIT 1', c.user.company_id)
      const low = cycle ? await ids('SELECT employee_id FROM calibrations WHERE cycle_id = ? AND performance = 1', cycle.id) : new Set<string>()
      const rows = people.flatMap((p) => {
        const id = String(p.id)
        const hits = [
          ending.has(id) && ATTRITION_FACTORS.kontrak, String(p.join_date) > addDays(today, -365) && ATTRITION_FACTORS.masa,
          overtime.has(id) && ATTRITION_FACTORS.lembur, late.has(id) && ATTRITION_FACTORS.telat, low.has(id) && ATTRITION_FACTORS.kinerja,
        ].filter((x): x is { label: string; weight: number } => !!x)
        const score = Math.round(hits.reduce((t, h) => t + h.weight, 0) * 100) / 100
        return hits.length ? [{ employee_id: id, org_unit_id: p.org_unit_id, org_unit_name: p.unit ?? null, risk: riskLevel(score), score, factors: hits }] : []
      })
      return list(c, rows.sort((a, b) => b.score - a.score))
    },
  },
  {
    method: 'GET', path: '/simulations', roles: ADMIN,
    async handler(c) {
      const scope = await scopeOf(c)
      const rows = (await all(c, 'SELECT * FROM simulations WHERE company_id = ? AND saved = 1 ORDER BY created_at DESC', c.user.company_id)).map(simulationRow)
      return list(c, rows.filter((s) => (s.inputs as SimInput[]).some((i) => i.scope === scope)))
    },
  },
  {
    method: 'POST', path: '/simulations/preview', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const name = textField(data, 'name', 100)
      const inputs = await validInputs(c, data.inputs)
      const row = { id: crypto.randomUUID(), name, inputs, result: await simulate(c, inputs), created_at: now() }
      await run(c, "DELETE FROM simulations WHERE company_id = ? AND saved = 0 AND created_at < ?", c.user.company_id, addDays(jakartaDate(), -1))
      await run(c, 'INSERT INTO simulations (id, company_id, name, inputs_json, result_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        row.id, c.user.company_id, name, JSON.stringify(inputs), JSON.stringify(row.result), c.user.id, row.created_at)
      return row
    },
  },
  {
    method: 'POST', path: '/simulations', roles: ADMIN,
    async handler(c) {
      const row = await first(c, 'SELECT * FROM simulations WHERE id = ? AND company_id = ?', (await body(c)).preview_id, c.user.company_id) ?? notFound('Pratinjau simulasi')
      await run(c, 'UPDATE simulations SET saved = 1 WHERE id = ?', row.id)
      return json(simulationRow(row), 201)
    },
  },
]
