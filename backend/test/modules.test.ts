// Jenis organisasi, proyek, upah variabel di payroll, lisensi profesi di radar, pinjaman dicicil.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../src/index.ts'
import { jakartaDate } from '../src/rules/time.ts'
import { client, testEnv } from './helpers.ts'

type Data = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

test('modul per jenis organisasi', async () => {
  const env = testEnv()
  const call = client(worker, env)
  const period = jakartaDate().slice(0, 7)
  const bad = await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Klinik', owner_name: 'Pemilik', org_type: 'pabrik' } })
  assert.equal(bad.status, 422)
  const owner = (await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Klinik Sehat', owner_name: 'Pemilik', org_type: 'klinik' } })).data.token
  const o = { token: owner }
  assert.equal((await call('GET', '/me', o)).data.company.org_type, 'klinik')
  const unit = (await call('POST', '/org-units', { ...o, json: { name: 'Layanan' } })).data.id
  const position = (await call('POST', '/positions', { ...o, json: { name: 'Perawat', org_unit_id: unit } })).data.id
  const location = (await call('POST', '/locations', { ...o, json: { name: 'Klinik', address: 'Sidoarjo', lat: -7.4, lng: 112.7, radius_m: 80 } })).data.id
  const project = await call('POST', '/projects', { ...o, json: { name: 'Posyandu Wage', kind: 'program', monthly_budget: 20_000_000 } })
  assert.equal(project.status, 201)
  const nurse = (await call('POST', '/employees', { ...o, json: { employee_no: 'N-1', full_name: 'Perawat Satu', gender: 'P', birth_date: '1995-01-01', join_date: '2024-01-01',
    employment_type: 'PKWTT', org_unit_id: unit, position_id: position, work_location_id: location, project_id: project.data.id, bank_name: 'BSI', bank_account: '7000000001' } })).data
  assert.equal((await call('PATCH', `/employees/${nurse.id}`, { ...o, json: { project_id: 'tidak-ada' } })).status, 422)
  const staff = (await call('POST', '/users', { ...o, json: { role: 'karyawan', employee_id: nurse.id } })).data.token

  const components = (await call('GET', '/pay-components', o)).data.data
  const code = (c: string) => components.find((p: Data) => p.code === c).id
  await call('PUT', `/employees/${nurse.id}/pay-items`, { ...o, json: { items: [{ component_id: code('GAJI_POKOK'), amount: 5_000_000 }, { component_id: code('SIMPANAN_KOP'), amount: 50_000 }] } })
  assert.equal((await call('POST', '/variable-pay', { ...o, json: { rows: [{ employee_id: nurse.id, period, component_id: code('PPH21'), quantity: 1, rate: 1 }] } })).status, 422)
  const saved = await call('POST', '/variable-pay', { ...o, json: { rows: [
    { employee_id: nurse.id, period, component_id: code('HONOR_JAM'), quantity: 12, rate: 75_000, description: 'Jaga malam', project_id: project.data.id },
    { employee_id: nurse.id, period, component_id: code('KOMISI'), quantity: 1, rate: 250_000 },
  ] } })
  assert.equal(saved.data.saved, 2)
  assert.equal((await call('GET', `/variable-pay?period=${period}`, o)).data.data[0].amount, 900_000)

  // Pinjaman koperasi 3 bulan: dicicil rata setelah disetujui.
  const loanForm = new FormData()
  loanForm.set('principal', '1500000'); loanForm.set('reason', 'Pinjaman koperasi'); loanForm.set('tenor', '3')
  const loan = await call('POST', '/draft/loans', { token: staff, form: loanForm })
  assert.equal(loan.data.kind, 'pinjaman')
  const task = (await call('GET', '/draft/tasks?scope=admin', o)).data.data.find((t: Data) => t.request_id === loan.data.id)
  await call('POST', '/draft/tasks/decide', { ...o, json: { ids: [task.id], status: 'disetujui' } })
  const loans = (await call('GET', '/draft/loans?scope=me', { token: staff })).data.data
  assert.deepEqual(loans[0].installments.map((i: Data) => i.amount), [500_000, 500_000, 500_000])

  const run = (await call('POST', '/payroll-runs', { ...o, json: { period } })).data.id
  await call('POST', `/payroll-runs/${run}/calculate`, o)
  const slip = (await call('GET', `/payroll-runs/${run}/payslips`, o)).data.data[0]
  const names = slip.lines.map((l: Data) => `${l.name}:${l.amount}`)
  assert.ok(names.includes('Honor per jam · Jaga malam:900000'))
  assert.ok(names.includes('Komisi/insentif:250000'))
  assert.ok(names.includes('Simpanan wajib koperasi:50000'))
  assert.ok(names.includes('Potongan kasbon:500000'))
  assert.equal(slip.gross, 5_000_000 + 900_000 + 250_000)

  const analytics = (await call('GET', `/analytics/owner?period=${period}`, o)).data
  assert.equal(analytics.headcount, 1)
  assert.equal(analytics.by_unit[0].name, 'Layanan')
  assert.ok(analytics.total_cost > slip.gross) // termasuk BPJS bagian perusahaan
  assert.equal(analytics.by_project[0].cost, analytics.total_cost)
  assert.equal(analytics.by_project[0].budget, 20_000_000)
  assert.equal(analytics.overtime_hours.length, 6)
  const credential = await call('POST', '/credentials', { ...o, json: { employee_id: nurse.id, name: 'STR', number: 'STR-123', expires_on: jakartaDate() } })
  assert.equal(credential.status, 201)
  const radar = (await call('GET', '/compliance/items', o)).data.data
  assert.ok(radar.some((i: Data) => i.id === 'lisensi-berakhir' && i.affected_count === 1))
})

test('yayasan menyalakan modul nirlaba saat penyiapan', async () => {
  const env = testEnv()
  const call = client(worker, env)
  const owner = (await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Yayasan', owner_name: 'Ketua', org_type: 'yayasan' } })).data.token
  assert.equal((await call('GET', '/features', { token: owner })).data.nonprofit_mode, true)
})
