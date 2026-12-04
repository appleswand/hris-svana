import { endpoint } from './client'
import { performance } from '../mocks/phase3'
import type { Review, ReviewCycle, OneOnOne, CalibrationEntry, Objective, KrSource } from '../types/draft/phase3'
const demoCalibrationCycle = performance.cycles[0].id
export const getPerformance = (cycle_id?: string) =>
  endpoint('/performance/workspace' + (cycle_id ? '?cycle_id=' + encodeURIComponent(cycle_id) : ''), () => {
    const selected = cycle_id ?? performance.cycles[0]?.id
    return structuredClone({
      ...performance,
      calibration: selected === demoCalibrationCycle ? performance.calibration : [],
    })
  })
export const saveCycle = (input: Omit<ReviewCycle, 'id'>, id?: string) =>
  endpoint(
    '/performance/cycles' + (id ? '/' + id : ''),
    () => {
      if (input.end_date < input.start_date) throw new Error('Tanggal akhir harus setelah tanggal mulai.')
      const row = { ...input, id: id ?? crypto.randomUUID() }
      const existing = performance.cycles.findIndex((c) => c.id === id)
      if (existing >= 0) performance.cycles[existing] = row
      else performance.cycles.unshift(row)
      return row
    },
    id ? 'PATCH' : 'POST',
    input,
  )
export const checkInKr = (objective: string, kr: string, current: number) =>
  endpoint(
    '/objectives/' + objective + '/key-results/' + kr + '/check-ins',
    () => {
      const target = performance.objectives.find((o) => o.id === objective)
      const row = target?.key_results.find((k) => k.id === kr)
      if (!row || !target) throw new Error('Key result tidak tersedia.')
      row.current = current
      const ratios = target.key_results.filter((k) => k.target > 0).map((k) => Math.min(1, k.current / k.target))
      if (ratios.length) target.progress = Math.round(100 * ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length)
    },
    'POST',
    { current },
  )
export const submitReview = (input: Omit<Review, 'id' | 'status'>) =>
  endpoint(
    '/reviews',
    () => {
      const row = { ...input, id: crypto.randomUUID(), status: 'terkirim' }
      performance.reviews.unshift(row)
      return row
    },
    'POST',
    input,
  )
export const saveMeeting = (input: Omit<OneOnOne, 'id'>) =>
  endpoint(
    '/one-on-ones',
    () => {
      const row = { ...input, id: crypto.randomUUID() }
      performance.notes.unshift(row)
      return row
    },
    'POST',
    input,
  )
export const saveCalibration = (cycle_id: string, entry: CalibrationEntry) =>
  endpoint(
    '/review-cycles/' + cycle_id + '/calibration/' + entry.employee_id,
    () => {
      if (cycle_id !== demoCalibrationCycle)
        throw new Error('Entri kalibrasi tidak tersedia pada siklus ini.')
      const row = performance.calibration.find((r) => r.employee_id === entry.employee_id)
      if (!row) throw new Error('Karyawan belum tersedia pada kalibrasi.')
      Object.assign(row, entry)
    },
    'PATCH',
    entry,
  )

export interface ObjectiveInput {
  owner_kind: Objective['owner_kind']; owner_id?: string; title: string; parent_id?: string
  key_results: { title: string; target: number; unit: string; source: KrSource; weight: number }[]
}
/** Tujuan + target (KPI). Target bersumber laporan/kehadiran dihitung otomatis oleh mesin. */
export const createObjective = (input: ObjectiveInput) => endpoint<Objective>('/objectives', () => {
  const row: Objective = {
    id: crypto.randomUUID(), owner_kind: input.owner_kind, owner_id: input.owner_id ?? '', title: input.title, parent_id: input.parent_id ?? null, progress: 0,
    key_results: input.key_results.map((k) => ({ ...k, id: crypto.randomUUID(), current: 0 })),
  }
  performance.objectives.push(row)
  return row
}, 'POST', input)
