// Data bawaan saat perusahaan pertama kali disiapkan (POST /setup). Bisa diubah lewat API sesudahnya.

export const DEFAULT_COMPONENTS = [
  { code: 'GAJI_POKOK', name: 'Gaji pokok', kind: 'pendapatan', taxable: true, recurring: true, bpjs_base: true, system: false },
  { code: 'TUNJ_TETAP', name: 'Tunjangan tetap', kind: 'pendapatan', taxable: true, recurring: true, bpjs_base: true, system: false },
  { code: 'TUNJ_MAKAN', name: 'Tunjangan makan', kind: 'pendapatan', taxable: true, recurring: true, bpjs_base: false, system: false },
  { code: 'TUNJ_TRANSPORT', name: 'Tunjangan transport', kind: 'pendapatan', taxable: true, recurring: true, bpjs_base: false, system: false },
  { code: 'BONUS', name: 'Bonus', kind: 'pendapatan', taxable: true, recurring: false, bpjs_base: false, system: false },
  { code: 'KOMISI', name: 'Komisi/insentif', kind: 'pendapatan', taxable: true, recurring: false, bpjs_base: false, system: false },
  { code: 'HONOR_JAM', name: 'Honor per jam', kind: 'pendapatan', taxable: true, recurring: false, bpjs_base: false, system: false },
  { code: 'BORONGAN', name: 'Upah borongan', kind: 'pendapatan', taxable: true, recurring: false, bpjs_base: false, system: false },
  { code: 'SIMPANAN_KOP', name: 'Simpanan wajib koperasi', kind: 'potongan', taxable: false, recurring: true, bpjs_base: false, system: false },
  { code: 'REIMBURSE', name: 'Penggantian biaya (reimbursement)', kind: 'pendapatan', taxable: false, recurring: false, bpjs_base: false, system: true },
  { code: 'LEMBUR', name: 'Upah lembur', kind: 'pendapatan', taxable: true, recurring: false, bpjs_base: false, system: true },
  { code: 'THR', name: 'Tunjangan Hari Raya (THR)', kind: 'pendapatan', taxable: true, recurring: false, bpjs_base: false, system: true },
  { code: 'POT_KASBON', name: 'Potongan kasbon', kind: 'potongan', taxable: false, recurring: false, bpjs_base: false, system: true },
  { code: 'BPJS_JHT', name: 'BPJS JHT (2%)', kind: 'potongan', taxable: false, recurring: true, bpjs_base: false, system: true },
  { code: 'BPJS_JP', name: 'BPJS Jaminan Pensiun (1%)', kind: 'potongan', taxable: false, recurring: true, bpjs_base: false, system: true },
  { code: 'BPJS_KES', name: 'BPJS Kesehatan (1%)', kind: 'potongan', taxable: false, recurring: true, bpjs_base: false, system: true },
  { code: 'PPH21', name: 'PPh 21', kind: 'potongan', taxable: false, recurring: true, bpjs_base: false, system: true },
] as const

// Cuti tahunan 12 hari setelah 12 bulan bekerja terus-menerus. Sesuaikan dengan PP/PKB perusahaan.
export const DEFAULT_LEAVE_TYPES = [
  { name: 'Cuti tahunan', requires_attachment: false, annual_quota: 12, min_service_months: 12 },
  { name: 'Sakit dengan surat dokter', requires_attachment: true, annual_quota: null, min_service_months: 0 },
  { name: 'Izin', requires_attachment: false, annual_quota: null, min_service_months: 0 },
  { name: 'Cuti haid', requires_attachment: false, annual_quota: null, min_service_months: 0 },
  { name: 'Cuti melahirkan', requires_attachment: true, annual_quota: null, min_service_months: 0 },
  { name: 'Cuti menikah', requires_attachment: true, annual_quota: null, min_service_months: 0 },
] as const

// SKB 3 Menteri No. 1497/2025, 2/2025, 5/2025 (setneg.go.id).
export const HOLIDAYS_2026: [string, string, 'libur_nasional' | 'cuti_bersama'][] = [
  ['2026-01-01', 'Tahun Baru 2026 Masehi', 'libur_nasional'],
  ['2026-01-16', 'Isra Mikraj Nabi Muhammad saw.', 'libur_nasional'],
  ['2026-02-16', 'Cuti bersama Tahun Baru Imlek', 'cuti_bersama'],
  ['2026-02-17', 'Tahun Baru Imlek 2577 Kongzili', 'libur_nasional'],
  ['2026-03-18', 'Cuti bersama Hari Suci Nyepi', 'cuti_bersama'],
  ['2026-03-19', 'Hari Suci Nyepi (Tahun Baru Saka 1948)', 'libur_nasional'],
  ['2026-03-20', 'Cuti bersama Idulfitri 1447 H', 'cuti_bersama'],
  ['2026-03-21', 'Idulfitri 1447 H', 'libur_nasional'],
  ['2026-03-22', 'Idulfitri 1447 H', 'libur_nasional'],
  ['2026-03-23', 'Cuti bersama Idulfitri 1447 H', 'cuti_bersama'],
  ['2026-03-24', 'Cuti bersama Idulfitri 1447 H', 'cuti_bersama'],
  ['2026-04-03', 'Wafat Yesus Kristus', 'libur_nasional'],
  ['2026-04-05', 'Kebangkitan Yesus Kristus (Paskah)', 'libur_nasional'],
  ['2026-05-01', 'Hari Buruh Internasional', 'libur_nasional'],
  ['2026-05-14', 'Kenaikan Yesus Kristus', 'libur_nasional'],
  ['2026-05-15', 'Cuti bersama Kenaikan Yesus Kristus', 'cuti_bersama'],
  ['2026-05-27', 'Iduladha 1447 H', 'libur_nasional'],
  ['2026-05-28', 'Cuti bersama Iduladha 1447 H', 'cuti_bersama'],
  ['2026-05-31', 'Hari Raya Waisak 2570 BE', 'libur_nasional'],
  ['2026-06-01', 'Hari Lahir Pancasila', 'libur_nasional'],
  ['2026-06-16', '1 Muharam Tahun Baru Islam 1448 H', 'libur_nasional'],
  ['2026-08-17', 'Proklamasi Kemerdekaan', 'libur_nasional'],
  ['2026-08-25', 'Maulid Nabi Muhammad saw.', 'libur_nasional'],
  ['2026-12-24', 'Cuti bersama Kelahiran Yesus Kristus', 'cuti_bersama'],
  ['2026-12-25', 'Kelahiran Yesus Kristus', 'libur_nasional'],
]
