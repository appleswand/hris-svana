import { endpoint, list, params } from './client'

export interface PolicyDoc { id: string; title: string; content?: string; created_at: string }
export interface ReportSummary { from: string; to: string; report_count: number; people: number; waiting: number; ai: boolean; summary: string | null; obstacles: string[] }

const docs: PolicyDoc[] = [{ id: 'pp-demo', title: 'Peraturan Perusahaan (contoh)', created_at: '2026-12-01T09:00:00+07:00',
  content: 'BAB V CUTI\n\nPasal 12. Cuti melahirkan diberikan sesuai ketentuan undang-undang.\n\nPasal 13. Cuti menikah tiga hari kerja.' }]

export const getPolicies = () => endpoint('/policies', () => list(docs.map(({ id, title, created_at }) => ({ id, title, created_at }))))
export const getPolicy = (id: string) => endpoint<PolicyDoc>(`/policies/${id}`, () => {
  const doc = docs.find((d) => d.id === id)
  if (!doc) throw new Error('Peraturan tidak ditemukan.')
  return doc
})
export const createPolicy = (input: { title: string; content: string }) => endpoint<{ id: string; chunks: number; vectors: boolean }>('/policies', () => {
  if (input.content.trim().length < 50) throw new Error('Isi teks peraturan minimal 50 karakter.')
  const id = crypto.randomUUID()
  docs.push({ id, ...input, created_at: new Date().toISOString() })
  return { id, chunks: 1, vectors: false }
}, 'POST', input)
export const deletePolicy = (id: string) => endpoint<void>(`/policies/${id}`, () => { docs.splice(docs.findIndex((d) => d.id === id), 1) }, 'DELETE')

export const getReportSummary = (from?: string, to?: string) => endpoint<ReportSummary>(`/daily-reports/summary${params({ from, to })}`, () => ({
  from: from ?? '', to: to ?? '', report_count: 0, people: 0, waiting: 0, ai: false, summary: null, obstacles: [],
}))
