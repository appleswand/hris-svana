import { attendance, stamp, today } from '../mocks/data'
import type { AttendanceRecord } from '../types'
import { endpoint, list, params } from './client'

export const getAttendance = (filters: { from?: string; to?: string; employee_id?: string; status?: string; page?:number; per_page?:number } = {}) =>
  endpoint(`/attendance${params(filters)}`, () => list(attendance.filter((item) =>
    (!filters.from || item.date >= filters.from) && (!filters.to || item.date <= filters.to) &&
    (!filters.employee_id || item.employee_id === filters.employee_id) && (!filters.status || item.status === filters.status),
  ),filters.page,filters.per_page))

export function checkIn(employeeId: string, selfie: File, lat: number, lng: number, idempotencyKey?: string) {
  const body = new FormData()
  body.append('selfie', selfie)
  body.append('lat', String(lat))
  body.append('lng', String(lng))
  return endpoint('/attendance/check-in', () => {
    const existing = attendance.find((item) => item.employee_id === employeeId && item.date === today)
    if (existing?.check_in_at) throw new Error('Anda sudah mencatat jam masuk.')
    const record: AttendanceRecord = {
      id: existing?.id ?? crypto.randomUUID(), employee_id: employeeId, date: today, shift_id: existing?.shift_id ?? null,
      check_in_at: stamp, check_out_at: null, check_in_method: 'gps_selfie', check_in_lat: lat, check_in_lng: lng,
      in_geofence: null, face_match: 'belum', late_minutes: 0, status: 'hadir', correction_status: null,
    }
    if (existing) Object.assign(existing, record)
    else attendance.push(record)
    return record
  }, 'POST', body, idempotencyKey)
}

export const checkOut = (employeeId: string, idempotencyKey?: string) => endpoint('/attendance/check-out', () => {
  const record = attendance.find((item) => item.employee_id === employeeId && item.date === today)
  if (!record?.check_in_at || record.check_out_at) throw new Error('Jam pulang belum dapat dicatat.')
  record.check_out_at = '2026-12-04T17:05:00+07:00'
  return record
}, 'POST', undefined, idempotencyKey)

export const requestCorrection = (id: string, reason: string) => endpoint(`/attendance/${id}/corrections`, () => {
  const record = attendance.find((item) => item.id === id)
  if (!record) throw new Error('Catatan kehadiran tidak ditemukan.')
  record.correction_status = 'diajukan'
  return record
}, 'POST', { reason })

export const decideCorrection = (id: string, action: 'approve' | 'reject') =>
  endpoint(`/attendance/corrections/${id}/${action}`, () => {
    const record = attendance.find((item) => item.id === id)
    if (!record) throw new Error('Koreksi kehadiran tidak ditemukan.')
    record.correction_status = action === 'approve' ? 'disetujui' : 'ditolak'
    return record
  }, 'POST')
