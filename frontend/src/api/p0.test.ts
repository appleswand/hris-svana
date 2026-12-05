import { expect, it } from 'vitest'
import { getDailyReports, getReportForm, reviewDailyReport, submitDailyReport } from './daily'
import { createObjective, getPerformance } from './performance'
import { getAttendance, reviewAttendance } from './attendance'
import { createLeaveType, getLeaveTypes } from './leave'
import { saveOwnerPolicy } from './company'
import { createPayroll } from './payroll'

it('laporan harian versi demo: kirim lalu validasi', async () => {
  const krs = (await getReportForm()).data
  expect(krs.length).toBeGreaterThan(0)
  const report = await submitDailyReport({ activities: 'Mendampingi kelas warga di Wage.', metrics: { [krs[0].key_result_id]: 2 } })
  expect(report.status).toBe('diajukan')
  await expect(reviewDailyReport(report.id, { status: 'dikoreksi', metrics: { [krs[0].key_result_id]: 1 } })).rejects.toThrow()
  const done = await reviewDailyReport(report.id, { status: 'dikoreksi', metrics: { [krs[0].key_result_id]: 1 }, note: 'Satu kelas tanpa bukti.' })
  expect(done.approved).toEqual({ [krs[0].key_result_id]: 1 })
  expect((await getDailyReports({ status: 'dikoreksi' })).data).toHaveLength(1)
})

it('membuat tujuan dengan target berbobot dan sumber otomatis', async () => {
  const objective = await createObjective({ owner_kind: 'perusahaan', title: 'Layanan tepat waktu',
    key_results: [{ title: 'Kehadiran', target: 95, unit: '%', source: 'kehadiran', weight: 2 }] })
  expect(objective.key_results[0].source).toBe('kehadiran')
  expect((await getPerformance()).objectives.some((o) => o.id === objective.id)).toBe(true)
})

it('absen bertanda, cuti tanpa upah, kebijakan Pemilik, THR', async () => {
  const flagged = (await getAttendance({ flagged: '1' })).data
  expect(flagged.length).toBeGreaterThan(0)
  expect((await reviewAttendance(flagged[0].id)).reviewed).toBe(true)
  await createLeaveType({ name: 'Cuti tanpa upah', paid: false })
  expect((await getLeaveTypes()).data.some((t) => t.paid === false)).toBe(true)
  expect((await saveOwnerPolicy({ deduct_unpaid: true })).deduct_unpaid).toBe(true)
  expect((await createPayroll({ period: '2027-03', include_thr: true })).include_thr).toBe(true)
})

it('kode kiosk dan absen QR versi demo', async () => {
  const { getKioskCode, attendWithQr } = await import('./kiosk')
  const code = await getKioskCode('sv_demo', 'lokasi-1')
  expect(code.code.startsWith('lokasi-1.')).toBe(true)
  expect((await attendWithQr(code.code)).check_in_method).toBe('kiosk')
  await expect(attendWithQr('salah')).rejects.toThrow()
})

it('modul organisasi versi demo: proyek, upah variabel, lisensi, analitik', async () => {
  const m = await import('./modules')
  const project = await m.createProject({ name: 'Outlet Wage', kind: 'outlet', monthly_budget: 10_000_000 })
  expect((await m.getProjects()).data.some((p) => p.id === project.id)).toBe(true)
  await m.saveVariablePay([{ employee_id: 'e1', period: '2026-12', component_id: 'c1', quantity: 12, rate: 75_000, description: 'Jaga', project_id: project.id }])
  expect((await m.getVariablePay('2026-12')).data[0].amount).toBe(900_000)
  const cred = await m.createCredential({ employee_id: 'e1', name: 'STR', expires_on: '2027-01-01' })
  expect(cred.number).toBeNull()
  expect((await m.getOwnerAnalytics('2026-12')).overtime_hours).toHaveLength(6)
})

it('kunci push kosong di mode demo dan pendaftaran ditolak', async () => {
  const { getPushKey, enablePush } = await import('./push')
  expect((await getPushKey()).public_key).toBeNull()
  await expect(enablePush('x')).rejects.toThrow('mode demo')
})

it('peraturan dan ringkasan laporan versi demo', async () => {
  const p = await import('./policy')
  const doc = await p.createPolicy({ title: 'SOP Absen', content: 'Absen dilakukan paling lambat pukul 08.00 dengan memindai QR di kantor atau GPS.' })
  expect((await p.getPolicies()).data.some((d) => d.id === doc.id)).toBe(true)
  expect((await p.getPolicy(doc.id)).title).toBe('SOP Absen')
  expect((await p.getReportSummary()).ai).toBe(false)
})

it('pendaftaran mandiri dan format keuangan versi demo', async () => {
  const { signupCompany } = await import('./account')
  expect((await signupCompany({ company_name: 'Koperasi Maju', owner_name: 'Bu Sari', org_type: 'koperasi', owner_login: 'sari@contoh.id', owner_password: 'SandiKuat#2026' })).token).toBe('demo:owner')
  const { saveFinanceFormat } = await import('./company')
  const saved = await saveFinanceFormat({ bank_format: { columns: ['rekening', 'nama', 'jumlah'], separator: ';', header: false, source_account: '123' }, journal_accounts: { gaji: '6101' } })
  expect(saved.journal_accounts?.gaji).toBe('6101')
})
