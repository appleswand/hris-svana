import { download, endpoint, list, params, useMock } from './client'
import { company } from '../mocks/data'
import type { BankFormat, OrgType } from '../types'

// TODO kontrak
export interface Holiday {
  date: string
  name: string
  kind: 'libur_nasional' | 'cuti_bersama'
}

export const getHolidays = (year: string) => endpoint(`/holidays${params({ year })}`, () => list<Holiday>(year === '2026' ? [
  { date: '2026-01-01', name: 'Tahun Baru Masehi', kind: 'libur_nasional' },
  { date: '2026-08-17', name: 'Hari Kemerdekaan Republik Indonesia', kind: 'libur_nasional' },
  { date: '2026-12-24', name: 'Contoh cuti bersama', kind: 'cuti_bersama' },
] : []))

// TODO kontrak
export const saveCompany = (input: { name: string; payroll_cutoff_day: number }) =>
  endpoint('/company', () => Object.assign(company, input), 'PATCH', input)

/** Pilihan khusus Pemilik: potongan hari tanpa upah dan wajib cek wajah hidup saat absen. */
export const saveOwnerPolicy = (input: { deduct_unpaid?: boolean; face_liveness?: boolean; org_type?: OrgType; wa_enabled?: boolean; ai_enabled?: boolean }) =>
  endpoint('/company', () => Object.assign(company, input), 'PATCH', input)

/** Format file bank dan kode akun jurnal untuk impor ke software akuntansi. */
export const saveFinanceFormat = (input: { bank_format?: BankFormat | null; journal_accounts?: Record<string, string> }) =>
  endpoint('/company', () => Object.assign(company, input), 'PATCH', input)

/** Unduh cadangan database terbaru (dibuat otomatis setiap malam). Khusus Pemilik. */
export async function downloadBackup() {
  if (useMock) throw new Error('Cadangan tidak tersedia di mode demo.')
  return download('/backups/latest', 'cadangan-hris.json')
}
