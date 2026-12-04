import { endpoint, list, params } from './client'
import { company } from '../mocks/data'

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
