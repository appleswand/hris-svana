// Hitung satu slip gaji. Fungsi murni: semua data masuk lewat argumen, mudah diuji.
import { NO_BPJS, bpjs, employeeTotal, type Bpjs } from './bpjs.ts'
import { annualTax, terCategory, terRate, terTax, type TerCategory } from './tax.ts'
import { periodBounds } from './time.ts'

export interface PayItem {
  component_id: string; code: string; name: string
  kind: 'pendapatan' | 'potongan'; taxable: boolean; recurring: boolean; bpjs_base: boolean; amount: number
  note?: string // penjelasan khusus, mis. klaim atau cicilan kasbon
}

export interface SystemComponents { jht: string; jp: string; kes: string; pph21: string }

export interface CalcInput {
  period: string // 'YYYY-MM'
  employee: { employment_type: string; ptkp_status: string; join_date: string; has_bank_account: boolean }
  items: PayItem[]
  system: SystemComponents
  rules: { jkkRate: number; jpCap: number; kesCap: number; umk: number | null }
  /** Slip bulan-bulan sebelumnya di tahun yang sama (untuk perhitungan masa pajak terakhir). */
  history: { tax_gross: number; pph21: number; pension_employee: number }[]
  previousNet: number | null
  presentDays: number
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
const NO_BPJS_TYPES = new Set(['magang', 'relawan'])

export function calculatePayslip(input: CalcInput): Payslip {
  const { period, employee, system, rules } = input
  const lines: Line[] = []
  const anomalies: Anomaly[] = []
  const { start, end } = periodBounds(period)

  // Karyawan baru di tengah bulan: komponen tetap dibayar sebanding hari kalender.
  const daysInMonth = Number(end.slice(8, 10))
  const prorate = employee.join_date > start && employee.join_date <= end
  const factor = prorate ? (daysInMonth - Number(employee.join_date.slice(8, 10)) + 1) / daysInMonth : 1

  let gross = 0, taxable = 0, base = 0, deductions = 0
  for (const item of input.items) {
    const amount = item.kind === 'pendapatan' && item.recurring && prorate ? Math.round(item.amount * factor) : item.amount
    if (amount === 0) continue
    const note = item.kind === 'pendapatan' && item.recurring && prorate
      ? `${rp(item.amount)} × ${Math.round(factor * daysInMonth)}/${daysInMonth} hari karena mulai bekerja ${employee.join_date}.`
      : item.note ?? 'Nilai tetap dari data gaji karyawan.'
    lines.push({ component_id: item.component_id, name: item.name, kind: item.kind, amount, explanation: note })
    if (item.kind === 'pendapatan') {
      gross += amount
      if (item.taxable) taxable += amount
      if (item.bpjs_base) base += amount
    } else deductions += amount
  }
  if (gross === 0) anomalies.push({ severity: 'kritis', message: 'Belum ada data gaji (komponen pendapatan) untuk karyawan ini.' })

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

  if (!TAX_EMPLOYEE.has(employee.employment_type)) {
    anomalies.push({ severity: 'info', message: `PPh 21 untuk jenis kerja "${employee.employment_type}" belum dihitung otomatis di Fase 1. Hitung manual bila ada.` })
  } else if (!category) {
    anomalies.push({ severity: 'kritis', message: `Status PTKP "${employee.ptkp_status}" tidak dikenal. Gunakan format TK/0 sampai K/3.` })
  } else if (period.endsWith('-12')) {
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
    if (pph21 < 0) anomalies.push({ severity: 'info', message: `Kelebihan potong PPh 21 setahun ${rp(-pph21)} dikembalikan di slip Desember.` })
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
