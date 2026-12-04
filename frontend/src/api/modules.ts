import { endpoint, list, params } from './client'
import { employees, components } from '../mocks/data'
import type { ID } from '../types'

// Modul per jenis organisasi: proyek/program, upah variabel (komisi, honor per jam, borongan), lisensi profesi, analitik Pemilik.
export type ProjectKind = 'proyek' | 'program' | 'outlet' | 'kelas'
export interface Project { id: ID; name: string; kind: ProjectKind; monthly_budget: number | null; active: boolean }
export interface VariablePay {
  id: ID; employee_id: ID; employee_name: string | null; period: string; component_id: ID; component_name: string | null
  description: string; quantity: number; rate: number; amount: number; project_id: ID | null
}
export interface Credential { id: ID; employee_id: ID; employee_name: string | null; name: string; number: string | null; expires_on: string | null }
export interface OwnerAnalytics {
  period: string; payroll_status: string | null; headcount: number; total_cost: number
  by_unit: { name: string; cost: number; people: number }[]
  by_project: { id: ID; name: string; kind: ProjectKind; cost: number; budget: number | null }[]
  overtime_hours: { period: string; hours: number }[]
  attendance_rate: number | null; late_rate: number | null; turnover_12m: number
}

const projects: Project[] = [{ id: 'proyek-1', name: 'Program kelas warga', kind: 'program', monthly_budget: 15_000_000, active: true }]
const variable: VariablePay[] = []
const credentials: Credential[] = [{ id: 'lisensi-1', employee_id: employees[1].id, employee_name: employees[1].full_name, name: 'Sertifikat pendamping', number: 'SP-01', expires_on: '2027-01-15' }]

export const getProjects = () => endpoint('/projects', () => list(projects))
export const createProject = (input: { name: string; kind: ProjectKind; monthly_budget: number | null }) => endpoint<Project>('/projects', () => {
  const row = { ...input, id: crypto.randomUUID(), active: true }
  projects.push(row)
  return row
}, 'POST', input)

export const getVariablePay = (period: string) => endpoint(`/variable-pay${params({ period })}`, () => list(variable.filter((v) => v.period === period)))
export const saveVariablePay = (rows: Omit<VariablePay, 'id' | 'employee_name' | 'component_name' | 'amount'>[]) => endpoint<{ saved: number }>('/variable-pay', () => {
  for (const r of rows) {
    if (!(r.quantity > 0)) throw new Error('Jumlah harus lebih dari 0.')
    variable.push({ ...r, id: crypto.randomUUID(), amount: Math.round(r.quantity * r.rate), employee_name: employees.find((e) => e.id === r.employee_id)?.full_name ?? null,
      component_name: components.find((c) => c.id === r.component_id)?.name ?? null })
  }
  return { saved: rows.length }
}, 'POST', { rows })
export const deleteVariablePay = (id: ID) => endpoint<void>(`/variable-pay/${id}`, () => { variable.splice(variable.findIndex((v) => v.id === id), 1) }, 'DELETE')

export const getCredentials = () => endpoint('/credentials', () => list(credentials))
export const createCredential = (input: { employee_id: ID; name: string; number?: string; expires_on?: string }) => endpoint<Credential>('/credentials', () => {
  const row = { ...input, id: crypto.randomUUID(), employee_name: employees.find((e) => e.id === input.employee_id)?.full_name ?? null, number: input.number ?? null, expires_on: input.expires_on ?? null }
  credentials.push(row)
  return row
}, 'POST', input)
export const deleteCredential = (id: ID) => endpoint<void>(`/credentials/${id}`, () => { credentials.splice(credentials.findIndex((c) => c.id === id), 1) }, 'DELETE')

export const getOwnerAnalytics = (period: string) => endpoint<OwnerAnalytics>(`/analytics/owner${params({ period })}`, () => ({
  period, payroll_status: 'dikunci', headcount: 25, total_cost: 143_350_000,
  by_unit: [{ name: 'Operasional', cost: 61_200_000, people: 11 }, { name: 'Program Sosial', cost: 48_900_000, people: 8 }, { name: 'Keuangan dan SDM', cost: 33_250_000, people: 6 }],
  by_project: projects.map((p) => ({ id: p.id, name: p.name, kind: p.kind, cost: 12_400_000, budget: p.monthly_budget })),
  overtime_hours: ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'].map((m, i) => ({ period: m, hours: [42, 38, 51, 47, 60, 33][i] })),
  attendance_rate: 96.4, late_rate: 7.8, turnover_12m: 8.3,
}))
