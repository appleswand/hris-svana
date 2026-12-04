import { endpoint, list, params } from './client'
import { performance } from '../mocks/phase3'
import { employees } from '../mocks/data'
import type { DailyReport, ReportableKr } from '../types/draft/phase3'

// Laporan harian: angka per KPI bersumber "laporan" baru menambah capaian setelah divalidasi atasan.
const reports: DailyReport[] = []
const demoKrs = (): ReportableKr[] => performance.objectives.flatMap((o) => o.key_results.filter((k) => k.source === 'laporan')
  .map((k) => ({ key_result_id: k.id, title: k.title, unit: k.unit, target: k.target, objective_title: o.title })))

export const getReportForm = () => endpoint('/daily-reports/form', () => list(demoKrs()))

export const getDailyReports = (filters: { scope?: 'me'; status?: string; from?: string; to?: string } = {}) =>
  endpoint(`/daily-reports${params(filters)}`, () => list(reports.filter((r) => !filters.status || r.status === filters.status)))

export function submitDailyReport(input: { date?: string; activities: string; obstacles?: string; metrics: Record<string, number>; attachment?: File | null }) {
  const body = new FormData()
  if (input.date) body.append('date', input.date)
  body.append('activities', input.activities)
  if (input.obstacles) body.append('obstacles', input.obstacles)
  body.append('metrics', JSON.stringify(input.metrics))
  if (input.attachment) body.append('attachment', input.attachment)
  return endpoint<DailyReport>('/daily-reports', () => {
    if (input.activities.trim().length < 10) throw new Error('Tulis aktivitas hari ini (minimal 10 karakter).')
    const row: DailyReport = { id: crypto.randomUUID(), employee_id: employees[0].id, employee_name: employees[0].full_name, date: input.date ?? new Date().toISOString().slice(0, 10),
      activities: input.activities, obstacles: input.obstacles ?? null, metrics: input.metrics, approved: null, attachment_url: null, status: 'diajukan', review_note: null, reviewed_at: null }
    reports.unshift(row)
    return row
  }, 'POST', body)
}

export const reviewDailyReport = (id: string, input: { status: 'disetujui' | 'dikoreksi' | 'ditolak'; metrics?: Record<string, number>; note?: string }) =>
  endpoint<DailyReport>(`/daily-reports/${id}/review`, () => {
    const row = reports.find((r) => r.id === id)
    if (!row) throw new Error('Laporan tidak ditemukan.')
    if (input.status !== 'disetujui' && !input.note) throw new Error('Tulis alasan koreksi atau penolakan.')
    Object.assign(row, { status: input.status, approved: input.status === 'ditolak' ? {} : input.metrics ?? row.metrics, review_note: input.note ?? null })
    return row
  }, 'POST', input)
