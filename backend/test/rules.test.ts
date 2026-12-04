import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bpjs } from '../src/rules/bpjs.ts'
import { calculatePayslip, type CalcInput } from '../src/rules/payroll.ts'
import { annualTax, pasal17, ptkpAmount, terCategory, terRate, terTax } from '../src/rules/tax.ts'
import { addMonths, contractWarning, countWorkdays, distanceMeters, eachDate } from '../src/rules/time.ts'

test('kategori TER dan PTKP mengikuti PP 58/2023', () => {
  assert.equal(terCategory('TK/0'), 'A')
  assert.equal(terCategory('K/0'), 'A')
  assert.equal(terCategory('TK/2'), 'B')
  assert.equal(terCategory('K/2'), 'B')
  assert.equal(terCategory('K/3'), 'C')
  assert.equal(terCategory('X/9'), null)
  assert.equal(ptkpAmount('TK/0'), 54_000_000)
  assert.equal(ptkpAmount('K/3'), 72_000_000)
})

test('batas lapisan TER inklusif di batas atas', () => {
  assert.equal(terRate('A', 5_400_000), 0)
  assert.equal(terRate('A', 5_400_001), 0.25)
  assert.equal(terRate('A', 10_000_000), 2)
  assert.equal(terRate('B', 9_200_000), 1)
  assert.equal(terRate('C', 11_200_000), 1.75)
  assert.equal(terRate('A', 2_000_000_000), 34)
  assert.equal(terTax('A', 10_000_000), 200_000)
})

test('tarif Pasal 17 progresif', () => {
  assert.equal(pasal17(0), 0)
  assert.equal(pasal17(60_000_000), 3_000_000)
  assert.equal(pasal17(61_848_000), 3_277_200)
  assert.equal(pasal17(500_000_000), 3_000_000 + 28_500_000 + 62_500_000)
})

test('PKP dibulatkan ke bawah ribuan dan biaya jabatan maks. Rp500 ribu per bulan', () => {
  const r = annualTax({ grossYear: 125_448_000, months: 12, pensionYear: 3_600_000, ptkpStatus: 'TK/0' })
  assert.equal(r.jobCost, 6_000_000)
  assert.equal(r.pkp, 61_848_000)
  assert.equal(r.tax, 3_277_200)
})

test('BPJS memakai batas upah JP dan Kesehatan', () => {
  const b = bpjs({ base: 20_000_000, jkkRate: 0.0024, jpCap: 10_547_400, kesCap: 12_000_000, umk: null })
  assert.equal(b.jht_employee, 400_000)
  assert.equal(b.jp_employee, 105_474)
  assert.equal(b.kes_employee, 120_000)
  assert.equal(b.kes_company, 480_000)
  const low = bpjs({ base: 3_000_000, jkkRate: 0.0024, jpCap: 10_547_400, kesCap: 12_000_000, umk: 4_900_000 })
  assert.equal(low.kes_base, 4_900_000)
})

const system = { jht: 'jht', jp: 'jp', kes: 'kes', pph21: 'pph' }
const base = (overrides: Partial<CalcInput> = {}): CalcInput => ({
  period: '2026-05',
  employee: { employment_type: 'PKWTT', ptkp_status: 'TK/0', join_date: '2024-01-01', has_bank_account: true },
  items: [{ component_id: 'gp', code: 'GAJI_POKOK', name: 'Gaji pokok', kind: 'pendapatan', taxable: true, recurring: true, bpjs_base: true, amount: 10_000_000 }],
  system, rules: { jkkRate: 0.0024, jpCap: 10_547_400, kesCap: 12_000_000, umk: null },
  history: [], previousNet: null, presentDays: 20, ...overrides,
})

test('slip bulanan: TER atas bruto termasuk premi perusahaan', () => {
  const slip = calculatePayslip(base())
  assert.equal(slip.tax_gross, 10_454_000) // 10 jt + JKK 24.000 + JKM 30.000 + BPJS Kes 400.000
  assert.equal(slip.pph21, 261_350)        // 2,5% (lapisan 10,35–10,7 jt)
  assert.equal(slip.net, 10_000_000 - 200_000 - 100_000 - 100_000 - 261_350)
  assert.deepEqual(slip.anomalies, [])
  assert.ok(slip.lines.find((l) => l.component_id === 'pph')!.explanation.includes('TER kategori A'))
})

test('slip Desember: rekonsiliasi tarif Pasal 17 terhadap 11 bulan sebelumnya', () => {
  const history = Array.from({ length: 11 }, () => ({ tax_gross: 10_454_000, pph21: 261_350, pension_employee: 300_000 }))
  const slip = calculatePayslip(base({ period: '2026-12', history }))
  assert.equal(slip.pph21, 3_277_200 - 261_350 * 11)
})

test('karyawan baru diprorata dan anomali terdeteksi', () => {
  const slip = calculatePayslip(base({
    employee: { employment_type: 'PKWT', ptkp_status: 'TK/0', join_date: '2026-05-17', has_bank_account: false },
    previousNet: null, presentDays: 0,
  }))
  assert.equal(slip.gross, Math.round(10_000_000 * 15 / 31))
  const messages = slip.anomalies.map((a) => a.severity)
  assert.ok(messages.includes('kritis'))     // rekening kosong
  assert.ok(messages.includes('peringatan')) // tidak ada hadir
})

test('PKWT: peringatan batas UU 27/2026', () => {
  assert.equal(contractWarning({ type: 'PKWTT', start_date: '2025-01-01', end_date: null, extension_no: 0 }, '2026-12-04'), null)
  assert.match(contractWarning({ type: 'PKWT', start_date: '2026-01-01', end_date: '2026-12-20', extension_no: 0 }, '2026-12-04')!, /16 hari/)
  assert.match(contractWarning({ type: 'PKWT', start_date: '2026-01-01', end_date: '2028-06-30', extension_no: 0 }, '2026-12-04')!, /melebihi 2 tahun/)
  assert.equal(contractWarning({ type: 'PKWT', start_date: '2026-01-01', end_date: '2027-12-31', extension_no: 0 }, '2026-12-04'), null)
  assert.match(contractWarning({ type: 'PKWT', start_date: '2027-01-01', end_date: '2027-12-31', extension_no: 2 }, '2026-12-04')!, /Batas 2 kali/)
})

test('hari kerja cuti melewati akhir pekan dan libur; jadwal menang', () => {
  const dates = eachDate('2026-12-21', '2026-12-27') // Senin s.d. Minggu, 24 & 25 libur
  assert.equal(countWorkdays(dates, new Set(['2026-12-24', '2026-12-25']), new Map()), 3)
  assert.equal(countWorkdays(dates, new Set(['2026-12-24', '2026-12-25']), new Map([['2026-12-26', false]])), 4)
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28')
})

test('jarak GPS', () => {
  assert.equal(distanceMeters(-7.45, 112.7, -7.45, 112.7), 0)
  const d = distanceMeters(-7.4478, 112.7183, -7.4488, 112.7183)
  assert.ok(d > 100 && d < 120)
})

import { bookValue, kasbonPeriod, overtimeCheck, overtimeMinutes, severance, weekStart } from '../src/rules/labor.ts'

test('lembur: lewat tengah malam, minggu ISO, batas 4 jam/hari dan 18 jam/minggu', () => {
  assert.equal(overtimeMinutes('22:00', '01:00'), 180)
  assert.equal(weekStart('2026-12-06'), '2026-11-30') // Minggu -> Senin sebelumnya
  assert.equal(weekStart('2026-11-30'), '2026-11-30')
  assert.ok(overtimeCheck(60, 200, 200).error)
  assert.ok(overtimeCheck(120, 0, 17 * 60).error)
  assert.match(overtimeCheck(60, 0, 15 * 60).warning!, /mendekati/)
  assert.equal(overtimeCheck(60, 0, 0).warning, null)
})

test('pesangon PHK memakai tabel masa kerja, pengali 1×', () => {
  const phk = severance({ reason: 'phk', joinDate: '2016-01-01', endDate: '2026-12-31', monthlyWage: 5_000_000, unusedLeaveDays: 3 })
  assert.equal(phk.years_of_service, 10) // 10 tahun 11 bulan
  assert.equal(phk.lines[0].amount, 9 * 5_000_000) // >= 8 tahun: 9 bulan
  assert.equal(phk.lines[1].amount, 4 * 5_000_000) // 9 - <12 tahun: 4 bulan
  assert.equal(phk.lines[2].amount, 3 * Math.round(5_000_000 / 21))
  const resign = severance({ reason: 'resign', joinDate: '2024-01-01', endDate: '2026-12-31', monthlyWage: 5_000_000, unusedLeaveDays: 0 })
  assert.equal(resign.total, 0)
})

test('nilai buku aset dan periode kasbon', () => {
  assert.equal(bookValue(12_000_000, '2024-01-01', 48, '2026-01-01'), 6_000_000)
  assert.equal(bookValue(12_000_000, '2020-01-01', 48, '2026-01-01'), 0)
  assert.equal(kasbonPeriod('2026-12-04', new Set(['2026-12'])), '2027-01')
})
