// Uji alur lengkap Fase 1 lewat Worker sungguhan, dengan D1 (SQLite) dan R2 tiruan.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../src/index.ts'
import { addDays, jakartaDate } from '../src/rules/time.ts'
import { makeXlsx, testEnv } from './helpers.ts'

const env = testEnv()
const BASE = 'https://api.test/api/v1'
type Data = Record<string, any>

async function call(method: string, path: string, opts: { token?: string; json?: unknown; form?: FormData; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...opts.headers }
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`
  if (opts.json !== undefined) headers['Content-Type'] = 'application/json'
  const res = await worker.fetch(new Request(BASE + path, {
    method, headers, body: opts.form ?? (opts.json !== undefined ? JSON.stringify(opts.json) : undefined),
  }), env)
  const text = await res.text()
  let data: Data = {}
  try { data = JSON.parse(text) } catch { data = { text } }
  return { status: res.status, data, res }
}

const selfie = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'selfie.jpg', { type: 'image/jpeg' })
const OFFICE = { lat: -7.4478, lng: 112.7183 }

test('alur Fase 1 dari penyiapan sampai slip gaji', async (t) => {
  const today = jakartaDate()
  const period = today.slice(0, 7)
  let owner = '', budiToken = '', andiToken = ''
  const id: Record<string, string> = {}

  await t.test('penyiapan sekali pakai', async () => {
    assert.equal((await call('POST', '/setup', { headers: { Authorization: 'Bearer salah' }, json: {} })).status, 401)
    const res = await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Yayasan Sava Vana Nawa', owner_name: 'Pemilik' } })
    assert.equal(res.status, 201)
    owner = res.data.token
    assert.equal((await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'X', owner_name: 'Y' } })).status, 409)
    const me = await call('GET', '/me', { token: owner })
    assert.equal(me.data.role, 'owner')
    assert.equal(me.data.company.timezone, 'Asia/Jakarta')
    assert.equal((await call('GET', '/me')).status, 401)
  })

  await t.test('organisasi dan lokasi', async () => {
    id.unit = (await call('POST', '/org-units', { token: owner, json: { name: 'Operasional' } })).data.id
    id.position = (await call('POST', '/positions', { token: owner, json: { name: 'Staf', org_unit_id: id.unit } })).data.id
    const loc = await call('POST', '/locations', { token: owner, json: { name: 'Kantor Sidoarjo', ...OFFICE, radius_m: 100 } })
    assert.equal(loc.status, 201)
    id.location = loc.data.id
    const holidays = await call('GET', '/holidays?year=2026', { token: owner })
    assert.equal(holidays.data.data.length, 25)
  })

  await t.test('karyawan: validasi, enkripsi, tersamar', async () => {
    const invalid = await call('POST', '/employees', { token: owner, json: { full_name: 'Tanpa Nomor', gender: 'X' } })
    assert.equal(invalid.status, 422)
    assert.equal(invalid.data.error.fields.gender, 'Isi L atau P.')
    const common = { gender: 'L', birth_date: '1990-01-01', join_date: '2024-01-15', employment_type: 'PKWTT', org_unit_id: id.unit, position_id: id.position, work_location_id: id.location, ptkp_status: 'TK/0' }
    id.andi = (await call('POST', '/employees', { token: owner, json: { ...common, employee_no: 'K001', full_name: 'Andi Pratama', bank_name: 'BCA', bank_account: '9988776655' } })).data.id
    const budi = await call('POST', '/employees', { token: owner, json: { ...common, employee_no: 'K002', full_name: 'Budi Santoso', employment_type: 'PKWT', manager_id: id.andi, nik: '3515010101900001', bank_name: 'BSI', bank_account: '1234567890' } })
    assert.equal(budi.status, 201)
    id.budi = budi.data.id
    assert.equal(budi.data.nik_masked, '3515********0001')
    assert.equal(budi.data.bank_account_masked, '1234**7890')
    assert.ok(!JSON.stringify(budi.data).includes('3515010101900001'))
    id.citra = (await call('POST', '/employees', { token: owner, json: { ...common, employee_no: 'K003', full_name: 'Citra Lestari', gender: 'P' } })).data.id
    const dup = await call('POST', '/employees', { token: owner, json: { ...common, employee_no: 'K003', full_name: 'Duplikat' } })
    assert.equal(dup.data.error.fields.employee_no, 'Nomor karyawan sudah dipakai.')
    const contract = await call('POST', '/contracts', { token: owner, json: { employee_id: id.budi, type: 'PKWT', start_date: '2026-01-01', end_date: addDays(today, 20) } })
    assert.equal(contract.status, 201)
    assert.match(contract.data.warning, /berakhir dalam 20 hari/)
  })

  await t.test('akun dan hak akses per peran', async () => {
    budiToken = (await call('POST', '/users', { token: owner, json: { role: 'karyawan', employee_id: id.budi } })).data.token
    andiToken = (await call('POST', '/users', { token: owner, json: { role: 'manajer', employee_id: id.andi } })).data.token
    assert.ok(budiToken.startsWith('hris_'))
    assert.equal((await call('GET', '/employees', { token: budiToken })).data.data.length, 1)
    assert.equal((await call('GET', '/employees', { token: andiToken })).data.data.length, 2)
    assert.equal((await call('GET', `/employees/${id.citra}`, { token: budiToken })).status, 404)
    assert.equal((await call('GET', '/payroll-runs', { token: budiToken })).status, 403)
    assert.equal((await call('POST', '/users', { token: andiToken, json: { role: 'owner', full_name: 'X' } })).status, 403)
  })

  await t.test('jadwal dan absensi dengan geofence, selfie, idempotensi', async () => {
    const shift = await call('POST', '/shifts', { token: owner, json: { name: 'Pagi', start_time: '23:59', end_time: '23:59', break_minutes: 0 } })
    assert.equal(shift.status, 201)
    const put = await call('PUT', '/schedules', { token: owner, json: { entries: [{ employee_id: id.budi, date: today, shift_id: shift.data.id, is_off: false }] } })
    assert.equal(put.status, 200)
    const far = new FormData()
    far.append('selfie', selfie()); far.append('lat', '-7.46'); far.append('lng', String(OFFICE.lng))
    const rejected = await call('POST', '/attendance/check-in', { token: budiToken, form: far })
    assert.equal(rejected.status, 422)
    assert.equal(rejected.data.error.code, 'di_luar_radius')

    const near = () => { const f = new FormData(); f.append('selfie', selfie()); f.append('lat', String(OFFICE.lat)); f.append('lng', String(OFFICE.lng)); return f }
    const first = await call('POST', '/attendance/check-in', { token: budiToken, form: near(), headers: { 'Idempotency-Key': 'antrean-1' } })
    assert.equal(first.status, 200)
    assert.equal(first.data.status, 'hadir')
    assert.equal(first.data.in_geofence, true)
    assert.equal(first.data.face_match, 'belum')
    const replay = await call('POST', '/attendance/check-in', { token: budiToken, form: near(), headers: { 'Idempotency-Key': 'antrean-1' } })
    assert.deepEqual(replay.data, first.data)
    assert.equal((await call('POST', '/attendance/check-in', { token: budiToken, form: near() })).status, 409)
    id.attendance = first.data.id

    const link = await call('GET', `/attendance/${id.attendance}/selfie`, { token: andiToken })
    const file = await worker.fetch(new Request(link.data.url), env)
    assert.equal(file.status, 200)
    assert.equal(file.headers.get('Content-Type'), 'image/jpeg')
    assert.equal((await worker.fetch(new Request(link.data.url.replace(/sig=[^&]+/, 'sig=palsu')), env)).status, 403)

    const out = await call('POST', '/attendance/check-out', { token: budiToken })
    assert.ok(out.data.check_out_at)
  })

  await t.test('koreksi absensi disetujui atasan', async () => {
    const asked = await call('POST', `/attendance/${id.attendance}/corrections`, { token: budiToken, json: { reason: 'Lupa absen pulang tepat waktu' } })
    assert.equal(asked.data.correction_status, 'diajukan')
    assert.equal((await call('POST', `/attendance/corrections/${id.attendance}/approve`, { token: budiToken })).status, 403)
    const approved = await call('POST', `/attendance/corrections/${id.attendance}/approve`, { token: andiToken })
    assert.equal(approved.data.correction_status, 'disetujui')
  })

  await t.test('cuti: hari kerja, saldo, persetujuan atasan', async () => {
    const types = (await call('GET', '/leave-types', { token: budiToken })).data.data
    const annual = types.find((x: Data) => x.name === 'Cuti tahunan')
    const form = new FormData()
    form.append('leave_type_id', annual.id); form.append('start_date', '2027-02-01'); form.append('end_date', '2027-02-07'); form.append('reason', 'Acara keluarga')
    const created = await call('POST', '/leave-requests', { token: budiToken, form })
    assert.equal(created.status, 201)
    assert.equal(created.data.days, 5) // Senin–Jumat, Sabtu–Minggu tidak dihitung
    assert.equal((await call('POST', `/leave-requests/${created.data.id}/approve`, { token: budiToken })).status, 403)
    const approved = await call('POST', `/leave-requests/${created.data.id}/approve`, { token: andiToken, json: { note: 'Silakan' } })
    assert.equal(approved.data.status, 'disetujui')
    assert.equal(approved.data.note, 'Silakan')
    const balance = (await call('GET', '/leave-balances?year=2027', { token: budiToken })).data.data[0]
    assert.equal(balance.used, 5)
    assert.equal(balance.remaining, 7)
    const notes = (await call('GET', '/notifications', { token: budiToken })).data.data
    assert.ok(notes.some((n: Data) => n.title === 'Cuti disetujui'))
  })

  await t.test('impor Excel: semua atau tidak sama sekali', async () => {
    const header = ['employee_no', 'full_name', 'email', 'phone_wa', 'gender', 'birth_date', 'join_date', 'status', 'employment_type', 'org_unit_id', 'position_id', 'work_location_id', 'ptkp_status']
    const row = (no: string, name: string, gender = 'L') => [no, name, '', '0812', gender, '1995-03-04', '45000', 'aktif', 'PKWTT', id.unit, id.position, id.location, 'K/1']
    const send = async (rows: string[][]) => {
      const f = new FormData()
      f.append('file', new File([await makeXlsx([header, ...rows])], 'karyawan.xlsx'))
      return call('POST', '/employees/import', { token: owner, form: f })
    }
    const bad = await send([row('K010', 'Dewi'), row('K011', 'Eko', 'Z')])
    assert.equal(bad.status, 422)
    assert.ok(bad.data.error.fields['baris 3'])
    const good = await send([row('K010', 'Dewi', 'P'), row('K011', 'Eko')])
    assert.deepEqual(good.data, { imported: 2 })
    const imported = (await call('GET', '/employees?search=dewi', { token: owner })).data.data[0]
    assert.equal(imported.join_date, '2023-03-15') // angka seri Excel 45000
  })

  await t.test('payroll: hitung, anomali, kunci, berkas bank, slip karyawan', async () => {
    const components = (await call('GET', '/pay-components', { token: owner })).data.data
    const gp = components.find((p: Data) => p.code === 'GAJI_POKOK').id
    assert.equal((await call('PATCH', `/pay-components/${components.find((p: Data) => p.code === 'PPH21').id}`, { token: owner, json: { taxable: true } })).status, 409)
    for (const [employee, amount] of [[id.andi, 15_000_000], [id.budi, 10_000_000], [id.citra, 6_000_000]] as const) {
      assert.equal((await call('PUT', `/employees/${employee}/pay-items`, { token: owner, json: { items: [{ component_id: gp, amount }] } })).status, 200)
    }
    const created = await call('POST', '/payroll-runs', { token: owner, json: { period } })
    assert.equal(created.status, 201)
    assert.equal((await call('POST', '/payroll-runs', { token: owner, json: { period } })).status, 409)
    const runId = created.data.id
    const calc = await call('POST', `/payroll-runs/${runId}/calculate`, { token: owner })
    assert.equal(calc.data.status, 'dihitung')
    assert.equal(calc.data.employee_count, 5)
    assert.ok(calc.data.anomalies_count > 0)

    const slips = (await call('GET', `/payroll-runs/${runId}/payslips`, { token: owner })).data.data
    const budiSlip = slips.find((s: Data) => s.employee_id === id.budi)
    assert.equal(budiSlip.gross, 10_000_000)
    assert.ok(budiSlip.lines.every((l: Data) => typeof l.explanation === 'string' && l.explanation.length > 10))

    // Pemisahan tugas: yang menghitung (Pemilik) tidak boleh mengunci sendiri; Admin HR lain yang mengunci.
    assert.equal((await call('POST', `/payroll-runs/${runId}/lock`, { token: owner })).data.error.code, 'perlu_persetujuan_kedua')
    const checker = (await call('POST', '/users', { token: owner, json: { role: 'admin_hr', full_name: 'Pemeriksa Payroll' } })).data.token
    assert.equal((await call('POST', `/payroll-runs/${runId}/lock`, { token: checker })).data.error.code, 'ada_anomali_kritis')
    const anomalies = (await call('GET', `/payroll-runs/${runId}/anomalies`, { token: owner })).data.data
    for (const a of anomalies.filter((x: Data) => x.severity === 'kritis')) {
      assert.equal((await call('POST', `/payroll-anomalies/${a.id}/resolve`, { token: owner })).status, 204)
    }
    assert.equal((await call('GET', '/payslips/me', { token: budiToken })).data.data.length, 0) // belum dikunci
    const locked = await call('POST', `/payroll-runs/${runId}/lock`, { token: checker })
    assert.equal(locked.data.status, 'dikunci')
    const journal = (await call('GET', `/payroll-runs/${runId}/journal`, { token: owner })).data.text.replace(/^\ufeff/, '').split('\r\n').slice(1)
      .map((row: string) => row.split(','))
    const debit = journal.reduce((t: number, r: string[]) => t + Number(r[3]), 0)
    assert.ok(debit > 0)
    assert.equal(debit, journal.reduce((t: number, r: string[]) => t + Number(r[4]), 0)) // jurnal seimbang
    assert.equal((await call('POST', `/payroll-runs/${runId}/calculate`, { token: owner })).status, 409)

    const bank = await call('GET', `/payroll-runs/${runId}/bank-file`, { token: owner })
    assert.match(bank.res.headers.get('Content-Type')!, /text\/csv/)
    assert.ok(bank.data.text.includes('1234567890'))
    // Format bank dan kode akun mengikuti pengaturan perusahaan.
    assert.equal((await call('PATCH', '/company', { token: owner, json: { bank_format: { columns: ['jumlah'] } } })).status, 422)
    assert.equal((await call('PATCH', '/company', { token: owner, json: { journal_accounts: { bukan: '1' } } })).status, 422)
    assert.equal((await call('PATCH', '/company', { token: owner, json: {
      bank_format: { columns: ['rekening_sumber', 'rekening', 'nama', 'jumlah'], separator: ';', header: false, source_account: '999-888' },
      journal_accounts: { gaji: '6101', utang_gaji: '2101' },
    } })).status, 200)
    const custom = (await call('GET', `/payroll-runs/${runId}/bank-file`, { token: owner })).data.text.replace(/^\ufeff/, '').split('\r\n')
    assert.ok(custom.every((l: string) => /^999888;\d*;[^;]+;\d+$/.test(l)) && custom.some((l: string) => l.includes(";1234567890;")))
    const coded = (await call('GET', `/payroll-runs/${runId}/journal`, { token: owner })).data.text
    assert.match(coded, /,6101,Beban gaji dan upah,/)
    assert.match(coded, /,2101,Utang gaji/)

    await call('POST', `/payroll-runs/${runId}/send-payslips`, { token: owner })
    const mine = (await call('GET', '/payslips/me', { token: budiToken })).data.data
    assert.equal(mine.length, 1)
    assert.equal(mine[0].net, budiSlip.net)
    assert.equal((await call('GET', `/payslips/${slips.find((s: Data) => s.employee_id === id.andi).id}`, { token: budiToken })).status, 404)

    const pph = (await call('GET', `/reports/pph21?period=${period}`, { token: owner })).data.data
    assert.equal(pph.at(-1).name, 'Total PPh 21')
    assert.equal(pph.at(-1).amount, slips.reduce((s: number, x: Data) => s + x.pph21, 0))
    const bpjsReport = (await call('GET', `/reports/bpjs?period=${period}`, { token: owner })).data.data
    assert.equal(bpjsReport.at(-1).amount, locked.data.total_bpjs_company + locked.data.total_bpjs_employee)
  })

  await t.test('dashboard dan CORS', async () => {
    const summary = await call('GET', '/dashboard/summary', { token: owner })
    assert.equal(summary.data.headcount, 5)
    assert.equal(summary.data.present_today, 1)
    assert.equal(summary.data.contracts_expiring_60d, 1)
    assert.equal(summary.data.current_payroll.status, 'dikunci')
    const trend = (await call('GET', '/dashboard/attendance-trend', { token: owner })).data
    assert.equal(trend.length, 30)
    assert.equal(trend.at(-1).present, 1)
    const preflight = await worker.fetch(new Request(BASE + '/me', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } }), env)
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5173')
    const stranger = await worker.fetch(new Request(BASE + '/health', { headers: { Origin: 'https://jahat.example' } }), env)
    assert.equal(stranger.headers.get('Access-Control-Allow-Origin'), null)
  })
})
