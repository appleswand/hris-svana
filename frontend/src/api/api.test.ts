import { beforeEach, describe, expect, it, vi } from 'vitest'
import { uuid } from '../mocks/data'
import { ApiError, download, endpoint, list, params, request } from './client'
import { getMe } from './session'
import { getAttendanceTrend, getDashboard } from './dashboard'
import { getNotifications, readNotification } from './notifications'
import { getContracts, getEmployee, getEmployees, getPositions, getUnits, saveEmployee, updateProfilePhoto } from './employees'
import { createShift, getLocations, getSchedules, getShifts, saveLocation, saveSchedule } from './schedule'
import { checkIn, checkOut, decideCorrection, getAttendance, requestCorrection } from './attendance'
import { createLeave, decideLeave, getBalances, getLeaves, getLeaveTypes } from './leave'
import { createPayroll, getAnomalies, getBankFile, getComponents, getMyPayslips, getPayroll, getPayslip, getReport, getRunPayslips, processPayroll, resolveAnomaly, updatePayComponent } from './payroll'
import { getHolidays, saveCompany } from './company'
import { importColumns, importEmployees, previewEmployeeImport, validateImportRows } from './employee-import'

beforeEach(() => localStorage.clear())

describe('klien API', () => {
  it('membungkus daftar, mengodekan query, dan menjalankan fixture', async () => {
    expect(list(['a','b'], 2, 1)).toEqual({ data: ['b'], meta: { page: 2, per_page: 1, total: 2 } })
    expect(params({ search: 'Dewi M', page: 1, status: '' })).toBe('?search=Dewi+M&page=1')
    await expect(endpoint('/contoh', () => 3)).resolves.toBe(3)
  })

  it('mengirim bearer token dan mempertahankan kesalahan field', async () => {
    localStorage.setItem('hris_token', 'demo:admin_hr')
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ ok: true })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'validasi', message: 'Data salah', fields: { name: 'Wajib diisi' } } }), { status: 422 }))
    try {
      await expect(request('/contoh', 'POST', { name: 'Nama' }, 'contoh')).resolves.toEqual({ ok: true })
      const headers = fetcher.mock.calls[0][1]?.headers as Headers
      expect(headers.get('Authorization')).toBe('Bearer demo:admin_hr')
      expect(headers.get('Idempotency-Key')).toBe('contoh')
      await expect(request('/contoh')).rejects.toMatchObject({ details: { fields: { name: 'Wajib diisi' } } })
      expect(ApiError.prototype).toBeInstanceOf(Error)
    } finally { fetcher.mockRestore() }
  })

  it('melaporkan berkas yang gagal diambil', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }))
    try { await expect(download('/bank', 'bank.csv')).rejects.toThrow('Berkas belum tersedia') }
    finally { fetcher.mockRestore() }
  })
})

describe('API demo', () => {
  it('membaca profil per peran dan ringkasan 30 hari', async () => {
    await expect(getMe()).rejects.toThrow('Silakan masuk')
    localStorage.setItem('hris_token', 'demo:karyawan')
    expect(await getMe()).toMatchObject({ role: 'karyawan', company: { timezone: 'Asia/Jakarta' } })
    expect((await getDashboard()).headcount).toBe(25)
    expect(await getAttendanceTrend()).toHaveLength(30)
  })

  it('menandai notifikasi sebagai sudah dibaca', async () => {
    const item = (await getNotifications()).data[0]
    await readNotification(item.id)
    expect((await getNotifications()).data.find(({ id }) => id === item.id)?.read).toBe(true)
  })

  it('memfilter direktori dan menyimpan data karyawan', async () => {
    expect((await getEmployees({ search: 'Nadia', status: 'aktif' })).meta.total).toBe(1)
    expect((await getUnits()).data).toHaveLength(3)
    expect((await getPositions()).data).toHaveLength(3)
    expect((await getContracts(uuid(101), 60)).data[0].days_to_end).toBe(27)
    const existing = await getEmployee(uuid(101))
    const created = await saveEmployee({ ...existing, employee_no: 'SV-TES-01' })
    expect(created.id).not.toBe(existing.id)
    await saveEmployee({ ...created, phone_wa: '081000000000' }, created.id)
    expect((await getEmployee(created.id)).phone_wa).toBe('081000000000')
  })

  it('memvalidasi dan memperbarui foto profil demo', async () => {
    await expect(updateProfilePhoto(uuid(101), new File(['tes'], 'data.txt', { type: 'text/plain' }))).rejects.toThrow('Pilih gambar')
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:foto-demo')
    try {
      const profile = await updateProfilePhoto(uuid(101), new File(['foto demo'], 'foto.png', { type: 'image/png' }))
      expect(profile.photo_url).toBe('blob:foto-demo')
    } finally { create.mockRestore() }
  })

  it('memvalidasi baris Excel dan mengimpor data contoh', async () => {
    const existing = await getEmployee(uuid(101))
    const source = { ...existing, employee_no: 'SV-IMPOR-01' } as Record<string, unknown>
    const rows = await validateImportRows([importColumns, importColumns.map((key) => source[key]), importColumns.map((key) => source[key])])
    expect(rows[0].issues).toEqual([])
    expect(rows[1].issues).toContain('Nomor karyawan sudah ada')
    await expect(previewEmployeeImport(new File(['a'], 'x.csv'))).rejects.toThrow('.xlsx')
    await importEmployees(new File(['contoh'], 'contoh.xlsx'), [rows[0].input!])
    expect((await getEmployees({ search: 'SV-IMPOR-01' })).meta.total).toBe(1)
  })

  it('menyimpan lokasi, sif, dan jadwal libur', async () => {
    expect((await getLocations()).data.map((item) => item.name)).toContain('Kantor Surabaya')
    const location = await saveLocation({ name: 'Lokasi tes', address: ' alamat', lat: -7, lng: 112, radius_m: 120 })
    expect((await saveLocation({ ...location, radius_m: 150 }, location.id)).radius_m).toBe(150)
    const shift = await createShift({ name: 'Tes', start_time: '08:00', end_time: '16:00', break_minutes: 60 })
    expect((await getShifts()).data.some(({ id }) => id === shift.id)).toBe(true)
    await saveSchedule({ date: '2026-12-05', employee_id: uuid(101), shift_id: null, is_off: true })
    expect((await getSchedules({ from: '2026-12-05', to: '2026-12-05' })).data[0].is_off).toBe(true)
  })

  it('mencatat absensi, koreksi, dan keputusan', async () => {
    const employee = uuid(125)
    const selfie = new File(['data tes'], 'contoh.jpg', { type: 'image/jpeg' })
    const record = await checkIn(employee, selfie, -7, 112)
    await expect(checkIn(employee, selfie, -7, 112)).rejects.toThrow('sudah')
    expect((await checkOut(employee)).check_out_at).toBeTruthy()
    expect((await requestCorrection(record.id, 'Jam masuk perlu ditinjau')).correction_status).toBe('diajukan')
    await decideCorrection(record.id, 'approve')
    expect((await getAttendance({ employee_id: employee })).data[0].correction_status).toBe('disetujui')
  })

  it('mengajukan cuti, memuat saldo, dan menyimpan catatan keputusan', async () => {
    const employee = uuid(101)
    expect((await getBalances(employee)).data[0].remaining).toBe(8)
    const type = (await getLeaveTypes()).data[0]
    const leave = await createLeave({ leave_type_id: type.id, start_date: '2026-12-24', end_date: '2026-12-24', reason: 'Tes' }, employee)
    expect((await getLeaves({ status: 'menunggu', employee_id: employee })).data.some(({ id }) => id === leave.id)).toBe(true)
    expect(await decideLeave(leave.id, 'reject', uuid(902), 'Catatan demo')).toMatchObject({ status: 'ditolak', note: 'Catatan demo' })
  })

  it('memuat contoh hari libur dan memperbarui pengaturan organisasi', async () => {
    expect((await getHolidays('2026')).data.some((holiday) => holiday.kind === 'cuti_bersama')).toBe(true)
    expect(await saveCompany({ name: 'Yayasan Demo', payroll_cutoff_day: 24 })).toMatchObject({ payroll_cutoff_day: 24 })
    await saveCompany({ name: 'Yayasan Sava Vana Nawa', payroll_cutoff_day: 25 })
    const component = (await getComponents()).data[0]
    expect(await updatePayComponent(component.id, { taxable: true, recurring: false })).toMatchObject({ recurring: false })
  })

  it('menjalankan alur penggajian dengan hasil yang sudah menjadi fixture', async () => {
    expect((await getComponents()).data[0].name).toBe('Gaji pokok')
    const run = await createPayroll({ period: '2026-10' })
    expect((await getPayroll()).data[0].id).toBe(run.id)
    await expect(getBankFile(run.id)).rejects.toThrow('Kunci')
    expect((await processPayroll(run.id, 'calculate')).total_net).toBe(133750000)
    expect((await getRunPayslips(run.id)).data).toHaveLength(25)
    expect((await processPayroll(run.id, 'lock')).status).toBe('dikunci')
    const anomaly = (await getAnomalies(uuid(611))).data[0]
    await resolveAnomaly(anomaly.id)
    expect((await getAnomalies(uuid(611))).data[0].resolved).toBe(true)
    const slip = (await getMyPayslips(uuid(101), '2026-11')).data[0]
    expect((await getPayslip(slip.id)).lines[0].explanation).toBeTruthy()
    expect((await getReport('pph21', '2026-11')).data[0].amount).toBe(1875000)
  })
})
