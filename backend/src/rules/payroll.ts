// Hitung satu slip gaji. Fungsi murni: semua data masuk lewat argumen, mudah diuji.
import { NO_BPJS, bpjs, employeeTotal, type Bpjs } from './bpjs.ts'
import { annualTax, pasal17, terCategory, terRate, terTax, type TerCategory } from './tax.ts'
import { periodBounds } from './time.ts'

export interface PayItem {
  component_id: string; code: string; name: string
  kind: 'pendapatan' | 'potongan'; taxable: boolean; recurring: boolean; bpjs_base: boolean; amount: number
  note?: string // penjelasan khusus, mis. klaim atau cicilan kasbon
}

export interface SystemComponents { jht: string; jp: string; kes: string; pph21: string; lembur?: string; thr?: string }

export interface CalcInput {
  period: string // 'YYYY-MM'
  employee: {
    employment_type: string; ptkp_status: string; join_date: string; has_bank_account: boolean
    /** Hari kerja terakhir bila berhenti di periode ini (resign/PHK disetujui). */
    exit_date?: string | null
  }
  items: PayItem[]
  system: SystemComponents
  rules: { jkkRate: number; jpCap: number; kesCap: number; umk: number | null }
  /** Slip bulan-bulan sebelumnya di tahun yang sama (untuk perhitungan masa pajak terakhir). */
  history: { tax_gross: number; pph21: number; pension_employee: number }[]
  previousNet: number | null
  presentDays: number
  /** Lembur yang disetujui di periode ini. rest_day = hari istirahat mingguan atau libur resmi. */
  overtime?: { date: string; minutes: number; rest_day: boolean }[]
  /** Hari kerja periode ini dan hari tanpa upah (alpa + cuti tanpa upah). null = potongan tidak dipakai. */
  unpaid?: { days: number; workdays: number } | null
  /** Bayar THR di periode ini. */
  thr?: boolean
}

export interface Line { component_id: string; name: string; kind: 'pendapatan' | 'potongan'; amount: number; explanation: string }
export interface Anomaly { severity: 'info' | 'peringatan' | 'kritis'; message: string }

export interface Payslip {
  gross: number; net: number; pph21: number; ter_category: TerCategory | null
  tax_gross: number; pension_employee: number; bpjs: Bpjs; lines: Line[]; anomalies: Anomaly[]
}

const rp = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID')
const pctText = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 }) + '%'
const TAX_EMPLOYEE = new Set(['PKWTT', 'PKWT'])
const NON_EMPLOYEE = new Set(['magang', 'relawan']) // PPh 21 bukan pegawai: Pasal 17 × 50% bruto kumulatif setahun
const OVERTIME_PAID = new Set(['PKWTT', 'PKWT', 'harian'])
const HOURS_PER_MONTH = 173 // upah sejam = 1/173 upah sebulan
const DAYS_PER_MONTH = 21   // upah sebulan pekerja harian = upah sehari × 21 (5 hari kerja seminggu)

/** Pengali upah lembur (5 hari kerja seminggu): hari kerja 1,5× jam pertama lalu 2×; hari istirahat/libur 2× s.d. jam ke-8, 3× jam ke-9, 4× jam ke-10–12. */
export function overtimeMultiplier(minutes: number, restDay: boolean) {
  const hours = minutes / 60
  if (!restDay) return Math.min(hours, 1) * 1.5 + Math.max(hours - 1, 0) * 2
  return Math.min(hours, 8) * 2 + Math.min(Math.max(hours - 8, 0), 1) * 3 + Math.max(hours - 9, 0) * 4
}

/** PPh 21 pegawai tidak tetap (TER harian): ≤ Rp450.000/hari 0%, ≤ Rp2.500.000/hari 0,5%. */
export function dailyTax(taxable: number, days: number) {
  if (days <= 0 || taxable <= 0) return { tax: 0, perDay: 0, rate: 0, over: false }
  const perDay = taxable / days
  if (perDay <= 450_000) return { tax: 0, perDay, rate: 0, over: false }
  if (perDay <= 2_500_000) return { tax: Math.floor(taxable * 0.005), perDay, rate: 0.5, over: false }
  return { tax: pasal17(Math.floor(taxable * 0.5)), perDay, rate: 0, over: true }
}

const monthsBetween = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) - (Number(to.slice(8, 10)) < Number(from.slice(8, 10)) ? 1 : 0)
const NO_BPJS_TYPES = new Set(['magang', 'relawan'])

export function calculatePayslip(input: CalcInput): Payslip {
  const { period, employee, system, rules } = input
  const lines: Line[] = []
  const anomalies: Anomaly[] = []
  const { start, end } = periodBounds(period)

  // Masuk atau keluar di tengah bulan: komponen tetap dibayar sebanding hari kalender yang dijalani.
  const daysInMonth = Number(end.slice(8, 10))
  const exit = employee.exit_date && employee.exit_date >= start && employee.exit_date <= end ? employee.exit_date : null
  const from = employee.join_date > start && employee.join_date <= end ? employee.join_date : start
  const to = exit ?? end
  const daily = employee.employment_type === 'harian'
  const calendarFactor = (Number(to.slice(8, 10)) - Number(from.slice(8, 10)) + 1) / daysInMonth
  const unpaid = !daily && input.unpaid && input.unpaid.days > 0 && input.unpaid.workdays > 0 ? Math.min(input.unpaid.days, input.unpaid.workdays) : 0
  const factor = calendarFactor * (unpaid ? 1 - unpaid / input.unpaid!.workdays : 1)
  // Upah tetap (komponen dasar BPJS: gaji pokok + tunjangan tetap) untuk lembur dan THR, sebelum prorata.
  const fixedWage = input.items.filter((i) => i.kind === 'pendapatan' && i.recurring && i.bpjs_base).reduce((sum, i) => sum + i.amount, 0)
  const monthlyWage = daily ? fixedWage * DAYS_PER_MONTH : fixedWage

  let gross = 0, taxable = 0, base = 0, deductions = 0
  const add = (line: Line, isTaxable: boolean, isBase: boolean) => {
    lines.push(line)
    if (line.kind === 'pendapatan') {
      gross += line.amount
      if (isTaxable) taxable += line.amount
      if (isBase) base += line.amount
    } else deductions += line.amount
  }
  for (const item of input.items) {
    const scaled = item.kind === 'pendapatan' && item.recurring
    let amount = item.amount
    let note = item.note ?? 'Nilai tetap dari data gaji karyawan.'
    if (scaled && daily) {
      amount = item.amount * input.presentDays
      note = `${rp(item.amount)} per hari × ${input.presentDays} hari hadir.`
    } else if (scaled && factor !== 1) {
      amount = Math.round(item.amount * factor)
      const parts = []
      if (calendarFactor !== 1) parts.push(`${Number(to.slice(8, 10)) - Number(from.slice(8, 10)) + 1}/${daysInMonth} hari kalender (${from > start ? `mulai ${from}` : ''}${from > start && exit ? ', ' : ''}${exit ? `berhenti ${exit}` : ''})`)
      if (unpaid) parts.push(`dikurangi ${unpaid} dari ${input.unpaid!.workdays} hari kerja tanpa upah (alpa/cuti tanpa upah)`)
      note = `${rp(item.amount)} × ${parts.join(', ')}.`
    }
    if (amount === 0) continue
    add({ component_id: item.component_id, name: item.name, kind: item.kind, amount, explanation: note }, item.kind === 'pendapatan' && item.taxable, item.kind === 'pendapatan' && item.bpjs_base)
  }

  if (OVERTIME_PAID.has(employee.employment_type) && input.overtime?.length) {
    if (!fixedWage) anomalies.push({ severity: 'peringatan', message: 'Ada lembur disetujui, tetapi upah tetap (komponen dasar BPJS) kosong, jadi upah lembur Rp0.' })
    const hourly = monthlyWage / HOURS_PER_MONTH
    const units = input.overtime.reduce((sum, o) => sum + overtimeMultiplier(o.minutes, o.rest_day), 0)
    const hours = input.overtime.reduce((sum, o) => sum + o.minutes, 0) / 60
    const amount = Math.round(hourly * units)
    if (amount > 0) add({ component_id: input.system.lembur ?? 'LEMBUR', name: 'Upah lembur', kind: 'pendapatan', amount,
      explanation: `${input.overtime.length} kali lembur, ${hours.toLocaleString('id-ID', { maximumFractionDigits: 2 })} jam, dihitung ${units.toLocaleString('id-ID', { maximumFractionDigits: 2 })} jam upah × upah sejam ${rp(hourly)} (1/173 × upah tetap ${rp(monthlyWage)}). Hari kerja: 1,5× jam pertama, 2× berikutnya; hari istirahat/libur: 2×, 3×, 4×.` }, true, false)
  }

  if (input.thr && !NON_EMPLOYEE.has(employee.employment_type)) {
    const months = monthsBetween(employee.join_date, end)
    const amount = months >= 12 ? monthlyWage : months >= 1 ? Math.round(monthlyWage * months / 12) : 0
    if (amount > 0) add({ component_id: input.system.thr ?? 'THR', name: 'Tunjangan Hari Raya (THR)', kind: 'pendapatan', amount,
      explanation: months >= 12 ? `Masa kerja ${months} bulan: THR 1 bulan upah tetap ${rp(monthlyWage)}.` : `Masa kerja ${months} bulan: ${months}/12 × upah tetap ${rp(monthlyWage)}.` }, true, false)
    else anomalies.push({ severity: 'info', message: 'Masa kerja kurang dari 1 bulan, belum berhak THR.' })
  }
  if (gross === 0 && !(daily && input.presentDays === 0)) anomalies.push({ severity: 'kritis', message: 'Belum ada data gaji (komponen pendapatan) untuk karyawan ini.' })

  const contrib = NO_BPJS_TYPES.has(employee.employment_type) ? NO_BPJS : bpjs({ base, ...rules })
  if (contrib.jht_employee) lines.push({ component_id: system.jht, name: 'BPJS JHT (2%)', kind: 'potongan', amount: contrib.jht_employee, explanation: `2% × upah dasar BPJS ${rp(base)}. Perusahaan menambah 3,7% (${rp(contrib.jht_company)}).` })
  if (contrib.jp_employee) lines.push({ component_id: system.jp, name: 'BPJS Jaminan Pensiun (1%)', kind: 'potongan', amount: contrib.jp_employee, explanation: `1% × ${rp(contrib.jp_base)}${contrib.jp_base < base ? ` (batas upah JP ${rp(rules.jpCap)})` : ''}. Perusahaan menambah 2%.` })
  if (contrib.kes_employee) lines.push({ component_id: system.kes, name: 'BPJS Kesehatan (1%)', kind: 'potongan', amount: contrib.kes_employee, explanation: `1% × ${rp(contrib.kes_base)}${contrib.kes_base !== base ? ' (setelah batas bawah UMK/batas atas Rp12 juta)' : ''}. Perusahaan menambah 4%.` })

  // Bruto pajak = pendapatan kena pajak + premi yang dibayar perusahaan (JKK, JKM, BPJS Kesehatan).
  const premiums = contrib.jkk + contrib.jkm + contrib.kes_company
  const tax_gross = taxable + premiums
  const pension_employee = contrib.jht_employee + contrib.jp_employee
  const category = terCategory(employee.ptkp_status)
  let pph21 = 0
  let explanation = ''

  if (daily) {
    const result = dailyTax(tax_gross, input.presentDays)
    pph21 = result.tax
    explanation = result.over
      ? `Upah ${rp(result.perDay)} per hari melebihi Rp2.500.000: Pasal 17 × 50% bruto ${rp(tax_gross)}.`
      : `TER harian ${pctText(result.rate)} (upah ${rp(result.perDay)} per hari; 0% s.d. Rp450.000, 0,5% s.d. Rp2.500.000) × bruto ${rp(tax_gross)}.`
    if (result.over) anomalies.push({ severity: 'peringatan', message: 'Upah harian di atas Rp2.500.000. Periksa PPh 21 dengan konsultan pajak.' })
  } else if (NON_EMPLOYEE.has(employee.employment_type)) {
    // Bukan pegawai yang menerima penghasilan berkesinambungan: Pasal 17 atas 50% bruto kumulatif tahun berjalan.
    const before = input.history.reduce((sum, h) => sum + h.tax_gross, 0)
    pph21 = pasal17(Math.floor((before + tax_gross) * 0.5)) - pasal17(Math.floor(before * 0.5))
    explanation = `Bukan pegawai: tarif Pasal 17 × 50% bruto kumulatif tahun ini (${rp(before + tax_gross)}), dikurangi yang sudah dipotong.`
    anomalies.push({ severity: 'info', message: `Jenis kerja "${employee.employment_type}" dihitung sebagai bukan pegawai. Pastikan klasifikasi ini sesuai dengan konsultan pajak Anda.` })
  } else if (!TAX_EMPLOYEE.has(employee.employment_type)) {
    anomalies.push({ severity: 'info', message: `PPh 21 untuk jenis kerja "${employee.employment_type}" belum dihitung otomatis. Hitung manual bila ada.` })
  } else if (!category) {
    anomalies.push({ severity: 'kritis', message: `Status PTKP "${employee.ptkp_status}" tidak dikenal. Gunakan format TK/0 sampai K/3.` })
  } else if (period.endsWith('-12') || exit) {
    // Masa pajak terakhir: Desember, atau bulan karyawan berhenti bekerja.
    const prior = input.history
    const result = annualTax({
      grossYear: prior.reduce((s, h) => s + h.tax_gross, 0) + tax_gross,
      months: prior.length + 1,
      pensionYear: prior.reduce((s, h) => s + h.pension_employee, 0) + pension_employee,
      ptkpStatus: employee.ptkp_status,
    })
    const withheld = prior.reduce((s, h) => s + h.pph21, 0)
    pph21 = result.tax - withheld
    explanation = `Masa pajak terakhir: bruto setahun dikurangi biaya jabatan ${rp(result.jobCost)}, iuran JHT+JP ${rp(prior.reduce((s, h) => s + h.pension_employee, 0) + pension_employee)}, dan PTKP ${rp(result.ptkp)} = PKP ${rp(result.pkp)}. PPh setahun (tarif Pasal 17) ${rp(result.tax)} dikurangi yang sudah dipotong ${rp(withheld)}.`
    if (pph21 < 0) anomalies.push({ severity: 'info', message: `Kelebihan potong PPh 21 setahun ${rp(-pph21)} dikembalikan di slip ${exit ? 'terakhir' : 'Desember'}.` })
  } else {
    pph21 = terTax(category, tax_gross)
    explanation = `TER kategori ${category} ${pctText(terRate(category, tax_gross))} × bruto ${rp(tax_gross)} (pendapatan kena pajak ${rp(taxable)} + premi JKK, JKM, dan BPJS Kesehatan dari perusahaan ${rp(premiums)}).`
  }
  if (pph21 > 0) lines.push({ component_id: system.pph21, name: 'PPh 21', kind: 'potongan', amount: pph21, explanation })
  if (pph21 < 0) lines.push({ component_id: system.pph21, name: 'Pengembalian kelebihan PPh 21', kind: 'pendapatan', amount: -pph21, explanation })

  const net = gross - deductions - employeeTotal(contrib) - pph21
  if (gross > 0 && net <= 0) anomalies.push({ severity: 'kritis', message: `Gaji bersih ${rp(net)}. Periksa potongan.` })
  if (!employee.has_bank_account) anomalies.push({ severity: 'kritis', message: 'Rekening bank belum diisi, gaji tidak bisa ditransfer.' })
  if (input.previousNet && input.previousNet > 0 && Math.abs(net - input.previousNet) / input.previousNet > 0.3) {
    anomalies.push({ severity: 'peringatan', message: `Gaji bersih berubah ${Math.round((net - input.previousNet) / input.previousNet * 100)}% dari bulan lalu (${rp(input.previousNet)} menjadi ${rp(net)}).` })
  }
  if (input.presentDays === 0 && gross > 0) anomalies.push({ severity: 'peringatan', message: 'Tidak ada catatan hadir di periode ini, tetapi tetap digaji.' })
  if (rules.umk && base > 0 && base < rules.umk) anomalies.push({ severity: 'peringatan', message: `Upah dasar ${rp(base)} di bawah UMK ${rp(rules.umk)}.` })

  return { gross, net, pph21, ter_category: TAX_EMPLOYEE.has(employee.employment_type) ? category : null, tax_gross, pension_employee, bpjs: contrib, lines, anomalies }
}
