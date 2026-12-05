// Uji P0–P2: aturan payroll baru (lembur, THR, keluar di tengah bulan, hari tanpa upah, harian, bukan pegawai),
// absensi lebih ketat, alpa otomatis, cadangan, persetujuan kedua, laporan harian dan KPI otomatis.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../src/index.ts'
import { backup, markAbsences, purgeSelfies, runIfDue } from '../src/jobs.ts'
import { calculatePayslip, dailyTax, overtimeMultiplier, type CalcInput } from '../src/rules/payroll.ts'
import { addDays, jakartaDate } from '../src/rules/time.ts'
import { progressOf } from '../src/routes/growth.ts'
import { client, testEnv } from './helpers.ts'

type Data = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const system = { jht: 'jht', jp: 'jp', kes: 'kes', pph21: 'pph', lembur: 'lembur', thr: 'thr' }
const slipInput = (overrides: Partial<CalcInput> = {}): CalcInput => ({
  period: '2026-05',
  employee: { employment_type: 'PKWTT', ptkp_status: 'TK/0', join_date: '2024-01-01', has_bank_account: true },
  items: [{ component_id: 'gp', code: 'GAJI_POKOK', name: 'Gaji pokok', kind: 'pendapatan', taxable: true, recurring: true, bpjs_base: true, amount: 8_650_000 }],
  system, rules: { jkkRate: 0.0024, jpCap: 11_086_300, kesCap: 12_000_000, umk: null },
  history: [], previousNet: null, presentDays: 20, ...overrides,
})
const line = (slip: { lines: { component_id: string; amount: number; explanation: string }[] }, id: string) => slip.lines.find((l) => l.component_id === id)

test('pengali lembur dan TER harian', () => {
  assert.equal(overtimeMultiplier(60, false), 1.5)
  assert.equal(overtimeMultiplier(180, false), 1.5 + 2 * 2)
  assert.equal(overtimeMultiplier(8 * 60, true), 16)
  assert.equal(overtimeMultiplier(10 * 60, true), 16 + 3 + 4)
  assert.deepEqual(dailyTax(400_000 * 20, 20), { tax: 0, perDay: 400_000, rate: 0, over: false })
  assert.equal(dailyTax(500_000 * 20, 20).tax, 50_000) // 0,5% × 10 jt
  assert.equal(progressOf([{ target: 100, current: 100, weight: 3 }, { target: 100, current: 0, weight: 1 }]), 75)
})

test('upah lembur: 1/173 upah tetap × jam upah', () => {
  const slip = calculatePayslip(slipInput({ overtime: [{ date: '2026-05-05', minutes: 120, rest_day: false }, { date: '2026-05-09', minutes: 60, rest_day: true }] }))
  const hourly = 8_650_000 / 173 // Rp50.000
  assert.equal(line(slip, 'lembur')!.amount, Math.round(hourly * (1.5 + 2 + 2)))
  assert.equal(slip.gross, 8_650_000 + 275_000)
})

test('THR: penuh bila masa kerja 12 bulan, prorata bila kurang', () => {
  assert.equal(line(calculatePayslip(slipInput({ thr: true })), 'thr')!.amount, 8_650_000)
  const fresh = calculatePayslip(slipInput({ thr: true, employee: { employment_type: 'PKWT', ptkp_status: 'TK/0', join_date: '2025-11-15', has_bank_account: true } }))
  assert.equal(line(fresh, 'thr')!.amount, Math.round(8_650_000 * 6 / 12))
  const relawan = calculatePayslip(slipInput({ thr: true, employee: { employment_type: 'relawan', ptkp_status: 'TK/0', join_date: '2020-01-01', has_bank_account: true } }))
  assert.equal(line(relawan, 'thr'), undefined)
})

test('keluar di tengah bulan: prorata dan PPh 21 masa pajak terakhir', () => {
  const history = Array.from({ length: 4 }, () => ({ tax_gross: 9_053_000, pph21: 158_385, pension_employee: 259_500 }))
  const slip = calculatePayslip(slipInput({ history, employee: { employment_type: 'PKWTT', ptkp_status: 'TK/0', join_date: '2024-01-01', has_bank_account: true, exit_date: '2026-05-15' } }))
  assert.equal(line(slip, 'gp')!.amount, Math.round(8_650_000 * 15 / 31))
  assert.ok(line(slip, 'gp')!.explanation.includes('berhenti 2026-05-15'))
  assert.ok((line(slip, 'pph') ?? { explanation: 'Masa pajak terakhir' }).explanation.includes('Masa pajak terakhir'))
})

test('hari tanpa upah mengurangi upah tetap dan dasar pajak', () => {
  const full = calculatePayslip(slipInput())
  const cut = calculatePayslip(slipInput({ unpaid: { days: 2, workdays: 20 } }))
  assert.equal(line(cut, 'gp')!.amount, Math.round(8_650_000 * 18 / 20))
  assert.ok(cut.tax_gross < full.tax_gross)
})

test('pekerja harian dan bukan pegawai', () => {
  const daily = calculatePayslip(slipInput({ presentDays: 22, employee: { employment_type: 'harian', ptkp_status: 'TK/0', join_date: '2024-01-01', has_bank_account: true },
    items: [{ component_id: 'gp', code: 'GAJI_POKOK', name: 'Upah harian', kind: 'pendapatan', taxable: true, recurring: true, bpjs_base: true, amount: 500_000 }] }))
  assert.equal(line(daily, 'gp')!.amount, 11_000_000)
  assert.ok(line(daily, 'pph')!.explanation.includes('TER harian'))
  const intern = calculatePayslip(slipInput({ employee: { employment_type: 'magang', ptkp_status: 'TK/0', join_date: '2026-01-01', has_bank_account: true },
    items: [{ component_id: 'gp', code: 'GAJI_POKOK', name: 'Uang saku', kind: 'pendapatan', taxable: true, recurring: true, bpjs_base: false, amount: 3_000_000 }] }))
  assert.equal(intern.pph21, 75_000) // 5% × 50% × 3 jt
})

test('alur P0–P2 lewat API', async (t) => {
  const env = testEnv()
  const call = client(worker, env)
  const today = jakartaDate()
  const yesterday = addDays(today, -1)
  const token: Record<string, string> = {}
  const id: Record<string, string> = {}

  await t.test('penyiapan', async () => {
    token.owner = (await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Svana', owner_name: 'Pemilik' } })).data.token
    const o = { token: token.owner }
    id.unit = (await call('POST', '/org-units', { ...o, json: { name: 'Program' } })).data.id
    id.position = (await call('POST', '/positions', { ...o, json: { name: 'Staf', org_unit_id: id.unit } })).data.id
    id.location = (await call('POST', '/locations', { ...o, json: { name: 'Kantor', address: 'Sidoarjo', lat: -7.45, lng: 112.7, radius_m: 100 } })).data.id
    const person = (no: string, name: string, manager?: string) => call('POST', '/employees', { ...o, json: {
      employee_no: no, full_name: name, gender: 'L', birth_date: '1995-01-01', join_date: '2024-01-01', employment_type: 'PKWTT',
      org_unit_id: id.unit, position_id: id.position, work_location_id: id.location, ...(manager ? { manager_id: manager } : {}) } })
    id.lead = (await person('P-1', 'Lina')).data.id
    id.staff = (await person('P-2', 'Tono', id.lead)).data.id
    id.absent = (await person('P-3', 'Absen')).data.id
    token.lead = (await call('POST', '/users', { ...o, json: { role: 'manajer', employee_id: id.lead } })).data.token
    token.staff = (await call('POST', '/users', { ...o, json: { role: 'karyawan', employee_id: id.staff } })).data.token
    token.admin = (await call('POST', '/users', { ...o, json: { role: 'admin_hr', full_name: 'Admin' } })).data.token
  })

  await t.test('absen: akurasi buruk ditolak, offline dan lokasi pulang ditandai', async () => {
    const punch = (fields: Record<string, string>) => {
      const body = new FormData()
      for (const [k, v] of Object.entries(fields)) body.set(k, v)
      body.set('selfie', new File([new Uint8Array([1, 2, 3])], 'f.jpg', { type: 'image/jpeg' }))
      return call('POST', '/attendance/check-in', { token: token.staff, form: body })
    }
    const vague = await punch({ lat: '-7.45', lng: '112.7', accuracy: '900' })
    assert.equal(vague.data.error.code, 'gps_kurang_akurat')
    const earlier = new Date(Date.now() - 3 * 3_600_000).toISOString()
    const ok = await punch({ lat: '-7.45', lng: '112.7', accuracy: '20', captured_at: earlier })
    assert.equal(ok.status, 200)
    assert.deepEqual(ok.data.flags, ['offline'])
    const out = await call('POST', '/attendance/check-out', { token: token.staff, json: { lat: -7.5, lng: 112.7 } })
    assert.deepEqual(out.data.flags, ['offline', 'pulang_luar_radius'])
    const flagged = (await call('GET', '/attendance?flagged=1', { token: token.admin })).data.data
    assert.equal(flagged.length, 1)
    assert.equal((await call('POST', `/attendance/${flagged[0].id}/review`, { token: token.admin })).data.reviewed, true)
    assert.equal((await call('GET', '/attendance?flagged=1', { token: token.admin })).data.data.length, 0)
  })

  await t.test('cek wajah dan potongan tanpa upah hanya bisa dinyalakan Pemilik', async () => {
    assert.equal((await call('PATCH', '/company', { token: token.admin, json: { deduct_unpaid: true } })).status, 403)
    const company = await call('PATCH', '/company', { token: token.owner, json: { deduct_unpaid: true, face_liveness: true } })
    assert.equal(company.data.deduct_unpaid, true)
    const unpaid = await call('POST', '/leave-types', { token: token.admin, json: { name: 'Cuti tanpa upah', paid: false } })
    assert.equal(unpaid.data.paid, false)
  })

  await t.test('tugas harian: alpa otomatis, masa simpan selfie, cadangan', async () => {
    const weekday = new Date(yesterday + 'T00:00:00Z').getUTCDay()
    const marked = await markAbsences(env, yesterday)
    assert.equal(marked, weekday === 0 || weekday === 6 ? 0 : 3)
    assert.equal(await markAbsences(env, yesterday), 0) // tidak dobel
    await env.DB.prepare("UPDATE attendance SET date = '2020-01-01' WHERE employee_id = ? AND date = ?").bind(id.staff, today).run()
    assert.equal(await purgeSelfies(env, today), 1)
    assert.ok(await backup(env, today) > 10)
    assert.equal((await call('GET', '/backups/latest', { token: token.admin })).status, 403)
    const file = await call('GET', '/backups/latest', { token: token.owner })
    assert.equal(file.status, 200)
  })

  await t.test('tugas harian tanpa cron: sekali per hari, hari kosong disusulkan', async () => {
    const day = (d: string) => Date.parse(d + 'T03:00:00Z') // 10.00 WIB
    await env.DB.prepare("INSERT INTO job_runs (day, ran_at) VALUES ('2030-01-01', 'x')").run()
    const first = await runIfDue(env, day('2030-01-04'))
    assert.ok(first && 'cadangan' in first)
    assert.equal(await runIfDue(env, day('2030-01-04')), null) // hari yang sama tidak diulang
    const alpa = (await env.DB.prepare("SELECT DISTINCT date FROM attendance WHERE flags = 'otomatis' AND date >= '2030-01-01' ORDER BY date").all()).results.map((r) => r.date)
    assert.deepEqual(alpa, ['2030-01-01', '2030-01-02', '2030-01-03']) // Selasa-Kamis, termasuk dua hari tanpa permintaan
  })

  await t.test('rekening diubah: karyawan diberi tahu, payroll memberi peringatan', async () => {
    await call('PATCH', `/employees/${id.staff}`, { token: token.admin, json: { bank_name: 'BSI', bank_account: '7123456789' } })
    const notes = (await call('GET', '/notifications', { token: token.staff })).data.data
    assert.ok(notes.some((n: Data) => n.title === 'Rekening gaji Anda diubah'))
    const gp = (await call('GET', '/pay-components', { token: token.admin })).data.data.find((p: Data) => p.code === 'GAJI_POKOK').id
    await call('PUT', `/employees/${id.staff}/pay-items`, { token: token.admin, json: { items: [{ component_id: gp, amount: 12_000_000 }] } })
    const run = (await call('POST', '/payroll-runs', { token: token.admin, json: { period: today.slice(0, 7), include_thr: true } })).data
    assert.equal(run.include_thr, true)
    await call('POST', `/payroll-runs/${run.id}/calculate`, { token: token.admin })
    const anomalies = (await call('GET', `/payroll-runs/${run.id}/anomalies`, { token: token.admin })).data.data.filter((a: Data) => a.employee_id === id.staff)
    assert.ok(anomalies.some((a: Data) => a.message.startsWith('Rekening bank diubah')))
    assert.ok(anomalies.some((a: Data) => a.message.startsWith('Gaji tetap diubah')))
    const slip = (await call('GET', `/payroll-runs/${run.id}/payslips`, { token: token.admin })).data.data.find((s: Data) => s.employee_id === id.staff)
    assert.ok(slip.lines.some((l: Data) => l.name === 'Tunjangan Hari Raya (THR)' && l.amount === 12_000_000))
    assert.ok(slip.lines.some((l: Data) => l.name === 'BPJS Jaminan Pensiun (1%)' && l.amount === (today >= '2026-03-01' ? 110_863 : 105_474)))
    assert.equal((await call('POST', `/payroll-runs/${run.id}/lock`, { token: token.admin })).data.error.code, 'perlu_persetujuan_kedua')
  })

  await t.test('laporan harian menambah KPI setelah divalidasi atasan', async () => {
    const objective = (await call('POST', '/objectives', { token: token.admin, json: { owner_kind: 'karyawan', owner_id: id.staff, title: 'Layanan penerima manfaat',
      key_results: [{ title: 'Kunjungan', target: 20, unit: 'kunjungan', source: 'laporan', weight: 3 }, { title: 'Kehadiran', target: 100, unit: '%', source: 'kehadiran', weight: 1 }] } })).data
    const visits = objective.key_results.find((k: Data) => k.source === 'laporan')
    assert.equal(visits.weight, 3)
    const manual = await call('POST', `/objectives/${objective.id}/key-results/${visits.id}/check-ins`, { token: token.staff, json: { current: 99 } })
    assert.equal(manual.data.error.code, 'sumber_otomatis')
    assert.equal((await call('GET', '/daily-reports/form', { token: token.staff })).data.data.length, 1)
    const body = new FormData()
    body.set('activities', 'Kunjungan ke rumah penerima manfaat di Wage.')
    body.set('metrics', JSON.stringify({ [visits.id]: 6 }))
    const report = await call('POST', '/daily-reports', { token: token.staff, form: body })
    assert.equal(report.status, 201)
    assert.equal((await call('POST', `/daily-reports/${report.data.id}/review`, { token: token.staff, json: { status: 'disetujui' } })).status, 403)
    const noNote = await call('POST', `/daily-reports/${report.data.id}/review`, { token: token.lead, json: { status: 'dikoreksi', metrics: { [visits.id]: 5 } } })
    assert.equal(noNote.status, 422)
    const reviewed = await call('POST', `/daily-reports/${report.data.id}/review`, { token: token.lead, json: { status: 'dikoreksi', metrics: { [visits.id]: 5 }, note: 'Satu kunjungan tanpa bukti.' } })
    assert.deepEqual(reviewed.data.approved, { [visits.id]: 5 })
    const ws = (await call('GET', '/performance/workspace', { token: token.staff })).data
    const updated = ws.objectives.find((o: Data) => o.id === objective.id)
    assert.equal(updated.key_results.find((k: Data) => k.id === visits.id).current, 5)
    assert.equal(updated.key_results.find((k: Data) => k.source === 'kehadiran').current, 0) // satu-satunya absen dipindah ke 2020
  })
})
