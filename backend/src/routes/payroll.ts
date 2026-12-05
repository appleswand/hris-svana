// Komponen gaji, periode payroll, slip, anomali, laporan, berkas transfer bank.
import { decrypt } from '../crypto.ts'
import { emit } from '../developer.ts'
import { ADMIN, all, body, bool, fail, first, isAdmin, json, list, notFound, query, run, stmt } from '../http.ts'
import { companyTotal, employeeTotal, type Bpjs } from '../rules/bpjs.ts'
import { calculatePayslip, type PayItem } from '../rules/payroll.ts'
import { countWorkdays, eachDate, isPeriod, jakartaDate, periodBounds } from '../rules/time.ts'
import { notify, now, ownEmployeeId, ruleValue, usersOfEmployees } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'

export const payrollRunRow = (r: Row) => ({
  id: r.id, period: r.period, status: r.status, employee_count: Number(r.employee_count), total_gross: Number(r.total_gross),
  total_net: Number(r.total_net), total_pph21: Number(r.total_pph21), total_bpjs_company: Number(r.total_bpjs_company),
  total_bpjs_employee: Number(r.total_bpjs_employee), anomalies_count: Number(r.anomalies_count ?? 0), created_at: r.created_at, locked_at: r.locked_at ?? null,
  include_thr: bool(r.include_thr), calculated_by: r.calculated_by ?? null, calculated_by_name: r.calculated_by_name ?? null, locked_by: r.locked_by ?? null,
})

const payslipRow = (r: Row) => ({
  id: r.id, run_id: r.run_id, employee_id: r.employee_id, period: r.period, gross: Number(r.gross), net: Number(r.net),
  pph21: Number(r.pph21), ter_category: r.ter_category ?? null, lines: JSON.parse(String(r.lines_json)), pdf_url: null,
})

const componentRow = (r: Row) => ({ id: r.id, name: r.name, kind: r.kind, taxable: bool(r.taxable), recurring: bool(r.recurring), code: r.code, bpjs_base: bool(r.bpjs_base), system: bool(r.system) })

const RUN_SELECT = `SELECT r.*, (SELECT COUNT(*) FROM payroll_anomalies a WHERE a.run_id = r.id AND a.resolved = 0) anomalies_count,
  (SELECT full_name FROM users u WHERE u.id = r.calculated_by) calculated_by_name FROM payroll_runs r`

async function loadRun(c: Ctx, id: string) {
  return await first(c, `${RUN_SELECT} WHERE r.id = ? AND r.company_id = ?`, id, c.user.company_id) ?? notFound('Periode penggajian')
}

/** Hitung ulang semua slip satu periode. Slip & anomali lama untuk periode ini diganti. */
async function calculate(c: Ctx, pr: Row) {
  const period = String(pr.period)
  const { start, end } = periodBounds(period)
  const company = (await first(c, 'SELECT * FROM companies WHERE id = ?', c.user.company_id))!
  const rules = {
    jkkRate: Number(company.jkk_rate), umk: company.umk === null ? null : Number(company.umk),
    jpCap: await ruleValue(c, 'jp_wage_cap', end), kesCap: await ruleValue(c, 'kes_wage_cap', end),
  }
  const components = await all(c, 'SELECT * FROM pay_components WHERE company_id = ?', c.user.company_id)
  const byCode = new Map(components.map((p) => [p.code, String(p.id)]))
  const system = { jht: byCode.get('BPJS_JHT')!, jp: byCode.get('BPJS_JP')!, kes: byCode.get('BPJS_KES')!, pph21: byCode.get('PPH21')!, lembur: byCode.get('LEMBUR'), thr: byCode.get('THR') }
  // Yang berhenti di periode ini tetap digaji untuk hari kerjanya, dan PPh 21-nya dihitung sebagai masa pajak terakhir.
  const exits = await all(c, `SELECT employee_id, MAX(last_day) last_day FROM resignations WHERE company_id = ? AND status IN ('disetujui','selesai') AND last_day <= ? GROUP BY employee_id`,
    c.user.company_id, end)
  const exitBy = new Map(exits.map((x) => [x.employee_id, String(x.last_day)]))
  const employees = (await all(c, `SELECT * FROM employees WHERE company_id = ? AND join_date <= ? AND (status IN ('aktif','cuti')
    OR id IN (SELECT employee_id FROM resignations WHERE company_id = ? AND status IN ('disetujui','selesai') AND last_day BETWEEN ? AND ?)) ORDER BY full_name`,
    c.user.company_id, end, c.user.company_id, start, end)).filter((e) => !exitBy.has(e.id) || exitBy.get(e.id)! >= start)
  const holidays = new Set((await all(c, 'SELECT date FROM holidays WHERE company_id = ? AND date BETWEEN ? AND ?', c.user.company_id, start, end)).map((h) => String(h.date)))
  const scheduleRows = await all(c, 'SELECT employee_id, date, is_off FROM schedules WHERE company_id = ? AND date BETWEEN ? AND ?', c.user.company_id, start, end)
  const scheduleOf = (employeeId: unknown) => new Map(scheduleRows.filter((r) => r.employee_id === employeeId).map((r) => [String(r.date), bool(r.is_off)]))
  const overtime = await all(c, "SELECT employee_id, date, minutes FROM overtime_requests WHERE company_id = ? AND status = 'disetujui' AND date BETWEEN ? AND ?", c.user.company_id, start, end)
  const absent = await all(c, "SELECT employee_id, COUNT(*) n FROM attendance WHERE company_id = ? AND status = 'alpa' AND date BETWEEN ? AND ? GROUP BY employee_id", c.user.company_id, start, end)
  const absentBy = new Map(absent.map((a) => [a.employee_id, Number(a.n)]))
  const unpaidLeave = bool(company.deduct_unpaid) ? await all(c, `SELECT r.employee_id, r.start_date, r.end_date FROM leave_requests r JOIN leave_types t ON t.id = r.leave_type_id
    WHERE r.company_id = ? AND r.status = 'disetujui' AND t.paid = 0 AND r.start_date <= ? AND r.end_date >= ?`, c.user.company_id, end, start) : []
  const variable = await all(c, `SELECT v.employee_id, v.component_id, v.description, v.quantity, v.rate, v.amount, p.code, p.name, p.taxable FROM variable_pay v
    JOIN pay_components p ON p.id = v.component_id WHERE v.company_id = ? AND v.period = ? ORDER BY v.created_at`, c.user.company_id, period)
  const changed = await all(c, `SELECT id, bank_changed_at, pay_changed_at FROM employees WHERE company_id = ? AND (bank_changed_at >= ? OR pay_changed_at >= ?)`,
    c.user.company_id, start, start)
  const items = await all(c, `SELECT i.employee_id, i.amount, p.id component_id, p.code, p.name, p.kind, p.taxable, p.recurring, p.bpjs_base
    FROM employee_pay_items i JOIN pay_components p ON p.id = i.component_id WHERE p.company_id = ? AND p.system = 0`, c.user.company_id)
  const history = await all(c, `SELECT s.employee_id, s.tax_gross, s.pph21, s.pension_employee FROM payslips s JOIN payroll_runs r ON r.id = s.run_id
    WHERE s.company_id = ? AND r.status != 'draf' AND s.period >= ? AND s.period < ?`, c.user.company_id, `${period.slice(0, 4)}-01`, period)
  const previous = await all(c, `SELECT s.employee_id, s.net FROM payslips s WHERE s.company_id = ? AND s.period = (
    SELECT MAX(period) FROM payroll_runs WHERE company_id = ? AND period < ? AND status != 'draf')`, c.user.company_id, c.user.company_id, period)
  const present = await all(c, `SELECT employee_id, COUNT(*) n FROM attendance WHERE company_id = ? AND date BETWEEN ? AND ? AND status IN ('hadir','terlambat') GROUP BY employee_id`,
    c.user.company_id, start, end)
  const presentBy = new Map(present.map((p) => [p.employee_id, Number(p.n)]))
  // Klaim yang disetujui dan cicilan kasbon jatuh tempo ikut dibayar/dipotong di periode ini.
  const claims = await all(c, `SELECT id, employee_id, category, amount FROM claims WHERE company_id = ? AND status = 'disetujui' AND paid = 0
    AND (payroll_run_id IS NULL OR payroll_run_id = ?)`, c.user.company_id, pr.id)
  const installments = await all(c, `SELECT i.loan_id, i.period, i.amount, l.employee_id FROM loan_installments i JOIN loans l ON l.id = i.loan_id
    WHERE l.company_id = ? AND l.status = 'disetujui' AND i.paid = 0 AND i.period <= ? AND (i.payroll_run_id IS NULL OR i.payroll_run_id = ?)`, c.user.company_id, period, pr.id)
  const extra = (code: string, name: string, kind: 'pendapatan' | 'potongan', amount: number, note: string): PayItem =>
    ({ component_id: byCode.get(code)!, code, name, kind, taxable: false, recurring: false, bpjs_base: false, amount, note })
  const prevBy = new Map(previous.map((p) => [p.employee_id, Number(p.net)]))

  const statements = [
    stmt(c, 'DELETE FROM payslips WHERE run_id = ?', pr.id),
    stmt(c, 'DELETE FROM payroll_anomalies WHERE run_id = ?', pr.id),
    stmt(c, 'UPDATE claims SET payroll_run_id = NULL WHERE payroll_run_id = ? AND paid = 0', pr.id),
    stmt(c, 'UPDATE loan_installments SET payroll_run_id = NULL WHERE payroll_run_id = ? AND paid = 0', pr.id),
  ]
  const totals = { gross: 0, net: 0, pph21: 0, company: 0, employee: 0 }
  for (const e of employees) {
    const slip = calculatePayslip({
      period,
      employee: { employment_type: String(e.employment_type), ptkp_status: String(e.ptkp_status), join_date: String(e.join_date), has_bank_account: !!e.bank_account_enc, exit_date: exitBy.get(e.id) ?? null },
      items: [
        ...items.filter((i) => i.employee_id === e.id).map((i) => ({ ...i, taxable: bool(i.taxable), recurring: bool(i.recurring), bpjs_base: bool(i.bpjs_base), amount: Number(i.amount) }) as unknown as PayItem),
        ...claims.filter((k) => k.employee_id === e.id).map((k) => extra('REIMBURSE', `Reimbursement ${String(k.category)}`, 'pendapatan', Number(k.amount), 'Klaim yang sudah disetujui; penggantian biaya, tidak dikenai PPh 21.')),
        ...installments.filter((i) => i.employee_id === e.id).map((i) => extra('POT_KASBON', 'Potongan kasbon', 'potongan', Number(i.amount), `Cicilan kasbon periode ${String(i.period)}.`)),
        // Upah variabel (komisi, honor per jam, borongan): jumlah × tarif yang dicatat untuk periode ini.
        ...variable.filter((v) => v.employee_id === e.id).map((v) => ({ component_id: String(v.component_id), code: String(v.code),
          name: v.description ? `${String(v.name)} · ${String(v.description)}` : String(v.name), kind: 'pendapatan', taxable: bool(v.taxable), recurring: false, bpjs_base: false,
          amount: Number(v.amount), note: `${Number(v.quantity).toLocaleString('id-ID')} × Rp${Number(v.rate).toLocaleString('id-ID')}.` }) as PayItem),
      ],
      system, rules,
      history: history.filter((h) => h.employee_id === e.id).map((h) => ({ tax_gross: Number(h.tax_gross), pph21: Number(h.pph21), pension_employee: Number(h.pension_employee) })),
      previousNet: prevBy.get(e.id) ?? null,
      presentDays: presentBy.get(e.id) ?? 0,
      overtime: overtime.filter((o) => o.employee_id === e.id).map((o) => {
        const date = String(o.date)
        const off = scheduleOf(e.id).get(date)
        const weekday = new Date(date + 'T00:00:00Z').getUTCDay()
        return { date, minutes: Number(o.minutes), rest_day: off ?? (weekday === 0 || weekday === 6 || holidays.has(date)) }
      }),
      unpaid: bool(company.deduct_unpaid) ? (() => {
        const schedule = scheduleOf(e.id)
        const leaveDays = unpaidLeave.filter((l) => l.employee_id === e.id)
          .reduce((sum, l) => sum + countWorkdays(eachDate(String(l.start_date) > start ? String(l.start_date) : start, String(l.end_date) < end ? String(l.end_date) : end), holidays, schedule), 0)
        return { days: (absentBy.get(e.id) ?? 0) + leaveDays, workdays: countWorkdays(eachDate(start, end), holidays, schedule) }
      })() : null,
      thr: bool(pr.include_thr),
    })
    const change = changed.find((x) => x.id === e.id)
    if (change?.bank_changed_at && String(change.bank_changed_at) >= start) slip.anomalies.push({ severity: 'peringatan', message: `Rekening bank diubah pada ${String(change.bank_changed_at).slice(0, 16).replace('T', ' ')}. Pastikan perubahan ini benar sebelum mengunci.` })
    if (change?.pay_changed_at && String(change.pay_changed_at) >= start) slip.anomalies.push({ severity: 'peringatan', message: `Gaji tetap diubah pada ${String(change.pay_changed_at).slice(0, 16).replace('T', ' ')}. Pastikan perubahan ini disetujui.` })
    statements.push(stmt(c, `INSERT INTO payslips (id, company_id, run_id, employee_id, period, gross, net, pph21, ter_category, tax_gross, pension_employee, bpjs_json, lines_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, crypto.randomUUID(), c.user.company_id, pr.id, e.id, period, slip.gross, slip.net, slip.pph21,
      slip.ter_category, slip.tax_gross, slip.pension_employee, JSON.stringify(slip.bpjs), JSON.stringify(slip.lines)))
    for (const a of slip.anomalies) {
      statements.push(stmt(c, 'INSERT INTO payroll_anomalies (id, company_id, run_id, employee_id, severity, message, resolved) VALUES (?, ?, ?, ?, ?, ?, 0)',
        crypto.randomUUID(), c.user.company_id, pr.id, e.id, a.severity, a.message))
    }
    totals.gross += slip.gross; totals.net += slip.net; totals.pph21 += slip.pph21
    totals.company += companyTotal(slip.bpjs); totals.employee += employeeTotal(slip.bpjs)
  }
  const included = new Set(employees.map((e) => e.id))
  for (const k of claims) if (included.has(k.employee_id)) statements.push(stmt(c, 'UPDATE claims SET payroll_run_id = ? WHERE id = ?', pr.id, k.id))
  for (const i of installments) if (included.has(i.employee_id)) statements.push(stmt(c, 'UPDATE loan_installments SET payroll_run_id = ? WHERE loan_id = ? AND period = ?', pr.id, i.loan_id, i.period))
  statements.push(stmt(c, `UPDATE payroll_runs SET status = 'dihitung', employee_count = ?, total_gross = ?, total_net = ?, total_pph21 = ?,
    total_bpjs_company = ?, total_bpjs_employee = ?, calculated_by = ? WHERE id = ?`, employees.length, totals.gross, totals.net, totals.pph21, totals.company, totals.employee, c.user.id, pr.id))
  await c.env.DB.batch(statements) // satu transaksi: semua tersimpan atau tidak sama sekali
}

export const csv = (rows: unknown[][], sep = ',') => rows.map((r) => r.map((v) => {
  const text = String(v ?? '')
  return text.includes(sep) || /["\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}).join(sep)).join('\r\n')

const BANK_LABELS: Record<string, string> = {
  no: 'No', nomor_karyawan: 'Nomor karyawan', nama: 'Nama', bank: 'Bank', rekening: 'Nomor rekening', jumlah: 'Jumlah',
  keterangan: 'Keterangan', rekening_sumber: 'Rekening sumber', tanggal: 'Tanggal', email: 'Email',
}
const DEFAULT_BANK_FORMAT = { columns: ['no', 'nomor_karyawan', 'nama', 'bank', 'rekening', 'jumlah', 'keterangan'], separator: ',', header: true, source_account: '' }
const companyJson = async (c: Ctx, column: 'bank_format' | 'journal_accounts') => {
  const row = await first(c, `SELECT ${column} AS v FROM companies WHERE id = ?`, c.user.company_id)
  return row?.v ? JSON.parse(String(row.v)) as Row : null
}

export const payrollRoutes: Route[] = [
  { method: 'GET', path: '/pay-components', roles: ADMIN, handler: async (c) => list(c, (await all(c, 'SELECT * FROM pay_components WHERE company_id = ? ORDER BY system, kind DESC, name', c.user.company_id)).map(componentRow)) },
  {
    method: 'POST', path: '/pay-components', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      if (!data.name || !['pendapatan', 'potongan'].includes(String(data.kind))) fail(422, 'validasi', 'Isi nama dan jenis (pendapatan/potongan).')
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO pay_components (id, company_id, code, name, kind, taxable, recurring, bpjs_base, system) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)',
        id, c.user.company_id, String(data.code ?? id), data.name, data.kind, bool(data.taxable ?? true) ? 1 : 0, bool(data.recurring ?? true) ? 1 : 0, bool(data.bpjs_base) ? 1 : 0)
      return json(componentRow((await first(c, 'SELECT * FROM pay_components WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'PATCH', path: '/pay-components/:id', roles: ADMIN,
    async handler(c) {
      const component = await first(c, 'SELECT * FROM pay_components WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Komponen gaji')
      if (bool(component.system)) fail(409, 'komponen_sistem', 'Komponen ini dihitung otomatis dan tidak bisa diubah.')
      const data = await body(c)
      for (const key of ['taxable', 'recurring', 'bpjs_base']) if (data[key] !== undefined) await run(c, `UPDATE pay_components SET ${key} = ? WHERE id = ?`, bool(data[key]) ? 1 : 0, c.params.id)
      if (typeof data.name === 'string' && data.name.trim()) await run(c, 'UPDATE pay_components SET name = ? WHERE id = ?', data.name.trim(), c.params.id)
      return componentRow((await first(c, 'SELECT * FROM pay_components WHERE id = ?', c.params.id))!)
    },
  },
  { method: 'GET', path: '/payroll-runs', roles: ADMIN, handler: async (c) => list(c, (await all(c, `${RUN_SELECT} WHERE r.company_id = ? ORDER BY r.period DESC`, c.user.company_id)).map(payrollRunRow)) },
  {
    method: 'POST', path: '/payroll-runs', roles: ADMIN,
    async handler(c) {
      const { period, include_thr: thr } = await body(c)
      if (!isPeriod(period)) fail(422, 'validasi', 'Periode harus berformat YYYY-MM.', { period: 'Contoh: 2026-12' })
      if (await first(c, 'SELECT id FROM payroll_runs WHERE company_id = ? AND period = ?', c.user.company_id, period)) fail(409, 'sudah_ada', 'Periode ini sudah tersedia.')
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO payroll_runs (id, company_id, period, include_thr, created_at) VALUES (?, ?, ?, ?, ?)', id, c.user.company_id, period, bool(thr) ? 1 : 0, now())
      return json(payrollRunRow(await loadRun(c, id)), 201)
    },
  },
  {
    method: 'POST', path: '/payroll-runs/:id/calculate', roles: ADMIN,
    async handler(c) {
      const pr = await loadRun(c, c.params.id)
      if (['dikunci', 'dibayar'].includes(String(pr.status))) fail(409, 'sudah_dikunci', 'Periode yang sudah dikunci tidak bisa dihitung ulang.')
      await calculate(c, pr)
      return payrollRunRow(await loadRun(c, c.params.id))
    },
  },
  {
    method: 'POST', path: '/payroll-runs/:id/lock', roles: ADMIN,
    async handler(c) {
      const pr = await loadRun(c, c.params.id)
      if (!['dihitung', 'ditinjau'].includes(String(pr.status))) fail(409, 'belum_dihitung', 'Hitung payroll sebelum mengunci.')
      // Pemisahan tugas: yang menghitung tidak boleh mengunci sendiri. Organisasi dengan satu Admin HR meminta Pemilik menyetujui.
      if (pr.calculated_by === c.user.id) fail(409, 'perlu_persetujuan_kedua', 'Payroll harus dikunci oleh orang lain (Pemilik atau Admin HR lain) dari yang menghitungnya.')
      const critical = await first(c, "SELECT COUNT(*) n FROM payroll_anomalies WHERE run_id = ? AND severity = 'kritis' AND resolved = 0", pr.id)
      if (Number(critical?.n) > 0) fail(409, 'ada_anomali_kritis', `Masih ada ${Number(critical!.n)} anomali kritis. Selesaikan dulu sebelum mengunci.`)
      await c.env.DB.batch([
        stmt(c, "UPDATE payroll_runs SET status = 'dikunci', locked_at = ?, locked_by = ? WHERE id = ?", now(), c.user.id, pr.id),
        stmt(c, 'UPDATE claims SET paid = 1 WHERE payroll_run_id = ?', pr.id),
        stmt(c, 'UPDATE loan_installments SET paid = 1 WHERE payroll_run_id = ?', pr.id),
      ])
      await emit(c, 'payroll.locked', { run_id: pr.id, period: pr.period })
      return payrollRunRow(await loadRun(c, c.params.id))
    },
  },
  {
    method: 'POST', path: '/payroll-runs/:id/send-payslips', roles: ADMIN,
    async handler(c) {
      const pr = await loadRun(c, c.params.id)
      if (!['dikunci', 'dibayar'].includes(String(pr.status))) fail(409, 'belum_dikunci', 'Kunci periode sebelum mengirim slip.')
      const employeeIds = (await all(c, 'SELECT employee_id FROM payslips WHERE run_id = ?', pr.id)).map((r) => String(r.employee_id))
      await notify(c, await usersOfEmployees(c, employeeIds), `Slip gaji ${String(pr.period)} sudah tersedia`, 'Buka menu Slip untuk melihat rinciannya.', '/app/slip-gaji')
      return payrollRunRow(pr)
    },
  },
  { method: 'GET', path: '/payroll-runs/:id/anomalies', roles: ADMIN, handler: async (c) => list(c, (await all(c, 'SELECT * FROM payroll_anomalies WHERE run_id = ? AND company_id = ? ORDER BY resolved, severity', c.params.id, c.user.company_id)).map((a) => ({ ...a, company_id: undefined, resolved: bool(a.resolved) }))) },
  {
    method: 'POST', path: '/payroll-anomalies/:id/resolve', roles: ADMIN,
    async handler(c) {
      const result = await run(c, 'UPDATE payroll_anomalies SET resolved = 1 WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id)
      if (!result.meta.changes) notFound('Anomali')
      return new Response(null, { status: 204 })
    },
  },
  { method: 'GET', path: '/payroll-runs/:id/payslips', roles: ADMIN, handler: async (c) => list(c, (await all(c, 'SELECT * FROM payslips WHERE run_id = ? AND company_id = ?', c.params.id, c.user.company_id)).map(payslipRow)) },
  {
    method: 'GET', path: '/payslips/me',
    handler: async (c) => list(c, (await all(c, `SELECT s.* FROM payslips s JOIN payroll_runs r ON r.id = s.run_id
      WHERE s.employee_id = ? AND r.status IN ('dikunci','dibayar') AND (? IS NULL OR s.period = ?) ORDER BY s.period DESC`,
      ownEmployeeId(c), query(c, 'period') ?? null, query(c, 'period') ?? null)).map(payslipRow)),
  },
  {
    method: 'GET', path: '/payslips/:id',
    async handler(c) {
      const slip = await first(c, `SELECT s.*, r.status run_status FROM payslips s JOIN payroll_runs r ON r.id = s.run_id WHERE s.id = ? AND s.company_id = ?`, c.params.id, c.user.company_id) ?? notFound('Slip gaji')
      const own = slip.employee_id === c.user.employee_id && ['dikunci', 'dibayar'].includes(String(slip.run_status))
      if (!isAdmin(c) && !own) notFound('Slip gaji')
      return payslipRow(slip)
    },
  },
  // Jurnal akuntansi satu periode terkunci (CSV): debit beban, kredit utang. Selalu seimbang.
  {
    method: 'GET', path: '/payroll-runs/:id/journal', roles: ADMIN,
    async handler(c) {
      const pr = await loadRun(c, c.params.id)
      if (!['dikunci', 'dibayar'].includes(String(pr.status))) fail(409, 'belum_dikunci', 'Kunci periode sebelum membuat jurnal.')
      const slips = await all(c, 'SELECT gross, net, pph21, bpjs_json, lines_json FROM payslips WHERE run_id = ?', pr.id)
      const sum = { gross: 0, net: 0, pph21: 0, reimburse: 0, kasbon: 0, other: 0, tkCompany: 0, tkEmployee: 0, kesCompany: 0, kesEmployee: 0 }
      for (const s of slips) {
        const b = JSON.parse(String(s.bpjs_json)) as Bpjs
        const lines = JSON.parse(String(s.lines_json)) as { name: string; kind: string; amount: number }[]
        sum.gross += Number(s.gross); sum.net += Number(s.net); sum.pph21 += Number(s.pph21)
        sum.tkCompany += b.jht_company + b.jkk + b.jkm + b.jp_company; sum.tkEmployee += b.jht_employee + b.jp_employee
        sum.kesCompany += b.kes_company; sum.kesEmployee += b.kes_employee
        for (const l of lines) {
          if (l.kind === 'pendapatan' && l.name.startsWith('Reimbursement')) sum.reimburse += l.amount
          if (l.kind === 'potongan' && l.name === 'Potongan kasbon') sum.kasbon += l.amount
          else if (l.kind === 'potongan' && !l.name.startsWith('BPJS') && l.name !== 'PPh 21') sum.other += l.amount
        }
      }
      const memo = `Payroll ${String(pr.period)}`
      const date = periodBounds(String(pr.period)).end
      const codes = (await companyJson(c, 'journal_accounts')) ?? {}
      // Kode akun mengikuti bagan akun di software akuntansi Anda (Pengaturan > Format keuangan).
      const entries: [string, string, number, number][] = [
        ['gaji', 'Beban gaji dan upah', sum.gross - sum.reimburse, 0],
        ['reimburse', 'Beban reimbursement karyawan', sum.reimburse, 0],
        ['bpjs_tk_beban', 'Beban BPJS Ketenagakerjaan (perusahaan)', sum.tkCompany, 0],
        ['bpjs_kes_beban', 'Beban BPJS Kesehatan (perusahaan)', sum.kesCompany, 0],
        ['pph21', 'Utang PPh 21', 0, sum.pph21],
        ['bpjs_tk_utang', 'Utang BPJS Ketenagakerjaan', 0, sum.tkCompany + sum.tkEmployee],
        ['bpjs_kes_utang', 'Utang BPJS Kesehatan', 0, sum.kesCompany + sum.kesEmployee],
        ['kasbon', 'Piutang karyawan (kasbon)', 0, sum.kasbon],
        ['potongan_lain', 'Potongan lain', 0, sum.other],
        ['utang_gaji', 'Utang gaji (transfer ke karyawan)', 0, sum.net]]
      const body: unknown[][] = [['Tanggal', 'Kode akun', 'Akun', 'Debit', 'Kredit', 'Keterangan'],
        ...entries.filter(([, , d, k]) => d !== 0 || k !== 0).map(([key, name, d, k]) => [date, codes[key] ?? '', name, d, k, memo])]
      return new Response('\ufeff' + csv(body), {
        headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="jurnal-payroll-${String(pr.period)}.csv"`, 'Cache-Control': 'no-store' },
      })
    },
  },
  {
    method: 'GET', path: '/payroll-runs/:id/bank-file', roles: ADMIN,
    async handler(c) {
      const pr = await loadRun(c, c.params.id)
      if (!['dikunci', 'dibayar'].includes(String(pr.status))) fail(409, 'belum_dikunci', 'Kunci periode sebelum mengunduh berkas.')
      const rows = await all(c, `SELECT e.employee_no, e.full_name, e.email, e.bank_name, e.bank_account_enc, s.net FROM payslips s JOIN employees e ON e.id = s.employee_id
        WHERE s.run_id = ? AND s.net > 0 ORDER BY e.full_name`, pr.id)
      const format = { ...DEFAULT_BANK_FORMAT, ...(await companyJson(c, 'bank_format')) } as typeof DEFAULT_BANK_FORMAT
      const date = jakartaDate()
      const lines: unknown[][] = format.header ? [format.columns.map((k) => BANK_LABELS[k])] : []
      for (const [i, r] of rows.entries()) {
        const account = r.bank_account_enc ? await decrypt(String(r.bank_account_enc), c.env.DATA_KEY) : ''
        const value: Record<string, unknown> = {
          no: i + 1, nomor_karyawan: r.employee_no, nama: r.full_name, bank: r.bank_name ?? '', rekening: account, jumlah: r.net,
          keterangan: `Gaji ${String(pr.period)}`, rekening_sumber: format.source_account, tanggal: date, email: r.email ?? '',
        }
        lines.push(format.columns.map((k) => value[k]))
      }
      const sep = format.separator === 'tab' ? '\t' : format.separator
      return new Response('﻿' + csv(lines, sep), {
        headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="transfer-bank-${String(pr.period)}.csv"`, 'Cache-Control': 'no-store' },
      })
    },
  },
  {
    method: 'GET', path: '/reports/:kind', roles: ADMIN,
    async handler(c) {
      const period = query(c, 'period')
      if (!isPeriod(period)) fail(422, 'validasi', 'Periode harus berformat YYYY-MM.')
      const slips = await all(c, `SELECT s.*, e.full_name, e.employee_no FROM payslips s JOIN payroll_runs r ON r.id = s.run_id JOIN employees e ON e.id = s.employee_id
        WHERE s.company_id = ? AND s.period = ? AND r.status != 'draf' ORDER BY e.full_name`, c.user.company_id, period)
      if (c.params.kind === 'pph21') {
        const rows = slips.map((s) => ({ name: `${String(s.full_name)} (${String(s.employee_no)})`, amount: Number(s.pph21) }))
        return list(c, rows.length ? [...rows, { name: 'Total PPh 21', amount: rows.reduce((t, r) => t + r.amount, 0) }] : [])
      }
      if (c.params.kind !== 'bpjs') notFound('Laporan')
      const sum = (key: keyof Bpjs) => slips.reduce((t, s) => t + Number((JSON.parse(String(s.bpjs_json)) as Bpjs)[key]), 0)
      const rows = [
        { name: 'JHT perusahaan (3,7%)', amount: sum('jht_company') }, { name: 'JHT karyawan (2%)', amount: sum('jht_employee') },
        { name: 'JKK', amount: sum('jkk') }, { name: 'JKM (0,3%)', amount: sum('jkm') },
        { name: 'JP perusahaan (2%)', amount: sum('jp_company') }, { name: 'JP karyawan (1%)', amount: sum('jp_employee') },
        { name: 'BPJS Kesehatan perusahaan (4%)', amount: sum('kes_company') }, { name: 'BPJS Kesehatan karyawan (1%)', amount: sum('kes_employee') },
      ]
      return list(c, slips.length ? [...rows, { name: 'Total iuran', amount: rows.reduce((t, r) => t + r.amount, 0) }] : [])
    },
  },
]

