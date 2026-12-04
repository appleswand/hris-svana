import type {
  AttendanceRecord, Company, Contract, Employee, LeaveBalance, LeaveRequest, LeaveType,
  Notification, OrgUnit, PayComponent, PayrollAnomaly, PayrollRun, Payslip, Position, ScheduleEntry,
  Shift, WorkLocation,
} from '../types'

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const today = '2026-12-04'
export const stamp = '2026-12-04T08:05:00+07:00'
export const company: Company = {
  id: uuid(1), name: 'Yayasan Sava Vana Nawa', npwp_masked: '3515********0001',
  logo_url: null, timezone: 'Asia/Jakarta', payroll_cutoff_day: 25,
}
export const units: OrgUnit[] = ['Operasional', 'Program Sosial', 'Keuangan dan SDM'].map((name, i) => ({
  id: uuid(10 + i), name, parent_id: null, head_employee_id: uuid(101 + i),
}))
export const positions: Position[] = ['Staf Operasional', 'Koordinator Program', 'Staf Administrasi'].map((name, i) => ({
  id: uuid(20 + i), name, org_unit_id: units[i].id, grade: null,
}))
export const locations: WorkLocation[] = [
  { id: uuid(31), name: 'Kantor Sidoarjo', address: 'Sidoarjo, Jawa Timur', lat: -7.446, lng: 112.718, radius_m: 100 },
  { id: uuid(32), name: 'Kantor Surabaya', address: 'Surabaya, Jawa Timur', lat: -7.257, lng: 112.752, radius_m: 100 },
]
const names = [
  'Nadia Prameswari', 'Raka Wicaksana', 'Dewi Maheswari', 'Bagas Wiratama', 'Ayu Kinasih',
  'Arif Pradana', 'Intan Pertiwi', 'Dimas Anggara', 'Putri Larasati', 'Fajar Wibisana',
  'Maya Kartikasari', 'Galih Ramadhan', 'Rani Nirmala', 'Hendra Saputra', 'Sari Kusumadewi',
  'Ilham Prakoso', 'Nisa Rahmani', 'Joko Harjanto', 'Tiara Sekarini', 'Yusuf Adinata',
  'Ratih Puspaningrum', 'Bima Wardhana', 'Nanda Pusparini', 'Wahyu Pamungkas', 'Citra Nuraini',
]
export const employees: Employee[] = names.map((full_name, i) => ({
  id: uuid(101 + i), employee_no: `SV-${String(i + 1).padStart(3, '0')}`, full_name,
  photo_url: null, email: `pegawai${i + 1}@example.test`, phone_wa: '',
  nik_masked: '3515********0001', npwp_masked: null, gender: i % 2 ? 'L' : 'P',
  birth_date: '1997-03-14', join_date: '2025-01-06', status: i === 5 ? 'cuti' : 'aktif',
  employment_type: i % 4 ? 'PKWTT' : 'PKWT', org_unit_id: units[i % 3].id,
  position_id: positions[i % 3].id, manager_id: i > 2 ? uuid(102) : null,
  work_location_id: locations[i % 2].id, ptkp_status: 'TK/0', bank_name: 'Bank Demo',
  bank_account_masked: '1234********0001',
}))
export const contracts: Contract[] = [
  { id: uuid(201), employee_id: employees[0].id, type: 'PKWT', start_date: '2025-01-06', end_date: '2026-12-31', extension_no: 0, days_to_end: 27, warning: 'Kontrak segera berakhir' },
  { id: uuid(202), employee_id: employees[4].id, type: 'PKWT', start_date: '2025-01-06', end_date: '2027-01-15', extension_no: 0, days_to_end: 42, warning: 'Kontrak segera berakhir' },
]
export const shifts: Shift[] = [
  { id: uuid(301), name: 'Reguler', start_time: '08:00', end_time: '17:00', break_minutes: 60 },
  { id: uuid(302), name: 'Siang', start_time: '12:00', end_time: '20:00', break_minutes: 60 },
]
export const schedules: ScheduleEntry[] = employees.map(({ id }) => ({ employee_id: id, date: today, shift_id: shifts[0].id, is_off: false }))
export const attendance: AttendanceRecord[] = employees.slice(0, 24).map(({ id, status }, i) => ({
  id: uuid(401 + i), employee_id: id, date: today, shift_id: shifts[0].id,
  check_in_at: status === 'cuti' ? null : i === 0 ? '2026-12-04T07:55:00+07:00' : stamp,
  check_out_at: null, check_in_method: status === 'cuti' ? null : 'gps_selfie',
  check_in_lat: status === 'cuti' ? null : locations[i % 2].lat,
  check_in_lng: status === 'cuti' ? null : locations[i % 2].lng,
  in_geofence: status === 'cuti' ? null : true, face_match: status === 'cuti' ? null : 'lulus',
  flags: i === 3 ? ['offline'] : i === 5 ? ['pulang_luar_radius'] : [], gps_accuracy: status === 'cuti' ? null : 12, reviewed: false,
  late_minutes: i === 1 ? 5 : 0, status: status === 'cuti' ? 'cuti' : i === 1 ? 'terlambat' : 'hadir',
  correction_status: i === 1 ? 'diajukan' : null,
}))
export const leaveTypes: LeaveType[] = [
  { id: uuid(501), name: 'Cuti tahunan', requires_attachment: false },
  { id: uuid(502), name: 'Sakit', requires_attachment: true },
  { id: uuid(503), name: 'Izin pribadi', requires_attachment: false },
]
export const leaveBalances: LeaveBalance[] = employees.map(({ id }) => ({
  employee_id: id, leave_type_id: leaveTypes[0].id, year: 2026, entitled: 12, used: 4, remaining: 8,
}))
export const leaves: LeaveRequest[] = [
  { id: uuid(511), employee_id: uuid(101), leave_type_id: uuid(501), start_date: '2026-12-14', end_date: '2026-12-15', days: 2, reason: 'Acara keluarga', attachment_url: null, status: 'menunggu', approver_id: null, decided_at: null, note: null },
  { id: uuid(512), employee_id: uuid(106), leave_type_id: uuid(501), start_date: today, end_date: today, days: 1, reason: 'Keperluan keluarga', attachment_url: null, status: 'disetujui', approver_id: uuid(102), decided_at: stamp, note: null },
]
export const components: PayComponent[] = [
  { id: uuid(601), name: 'Gaji pokok', kind: 'pendapatan', taxable: true, recurring: true },
  { id: uuid(602), name: 'PPh 21', kind: 'potongan', taxable: false, recurring: true, system: true },
]
export const payroll: PayrollRun[] = [
  { id: uuid(611), period: '2026-12', status: 'draf', employee_count: 25, total_gross: 0, total_net: 0, total_pph21: 0, total_bpjs_company: 0, total_bpjs_employee: 0, anomalies_count: 1, created_at: stamp, locked_at: null },
  { id: uuid(612), period: '2026-11', status: 'dibayar', employee_count: 25, total_gross: 137500000, total_net: 133750000, total_pph21: 1875000, total_bpjs_company: 5850000, total_bpjs_employee: 1875000, anomalies_count: 0, created_at: '2026-11-25T09:00:00+07:00', locked_at: '2026-11-26T09:00:00+07:00' },
]
export const anomalies: PayrollAnomaly[] = [
  { id: uuid(621), run_id: uuid(611), employee_id: uuid(105), severity: 'peringatan', message: 'Data rekening perlu ditinjau.', resolved: false },
]
export const payslips: Payslip[] = employees.map(({ id }, i) => ({
  id: uuid(700 + i), run_id: uuid(612), employee_id: id, period: '2026-11',
  gross: 5500000, net: 5350000, pph21: 75000, ter_category: 'A',
  lines: [
    { component_id: uuid(601), name: 'Gaji pokok', kind: 'pendapatan', amount: 5500000, explanation: 'Pendapatan tetap' },
    { component_id: uuid(602), name: 'PPh 21', kind: 'potongan', amount: 75000, explanation: 'Potongan pajak periode ini' },
  ], pdf_url: '/demo-slip.pdf',
}))
export const notifications: Notification[] = [
  { id: uuid(801), title: 'Slip gaji November tersedia', body: 'Anda dapat melihat slip gaji di menu Slip gaji.', link: '/app/slip-gaji', read: false, created_at: stamp },
  { id: uuid(802), title: 'Jadwal kerja Desember tersedia', body: 'Periksa jadwal kerja terbaru Anda.', link: '/app/jadwal', read: true, created_at: stamp },
]
