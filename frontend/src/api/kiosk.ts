import { ApiError, endpoint, useMock } from './client'
import type { AttendanceRecord } from '../types'

/** Perangkat kiosk menyimpan kunci API berscope "kiosk" terpisah dari sesi login (bukan hris_token). */
export const KIOSK_STORAGE = 'hris_kiosk'
export interface KioskCode { code: string; location_name: string; expires_in: number }

export async function getKioskCode(key: string, locationId: string): Promise<KioskCode> {
  const window = Math.floor(Date.now() / 30_000)
  if (useMock) return { code: `${locationId}.${window}.demo${window % 1000}`, location_name: 'Kantor demo', expires_in: 30 - Math.floor(Date.now() / 1000) % 30 }
  const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
  const response = await fetch(`${base}/api/v1/kiosk/code?location_id=${encodeURIComponent(locationId)}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } })
  const data = await response.json().catch(() => undefined)
  if (!response.ok) throw new ApiError(data?.error ?? { code: String(response.status), message: 'Kode kiosk tidak bisa diambil.' })
  return data as KioskCode
}

/** Absen dengan kode QR kiosk: masuk bila belum absen hari ini, pulang bila sudah. */
export const attendWithQr = (code: string, place?: { lat: number; lng: number; accuracy: number }) =>
  endpoint<AttendanceRecord>('/attendance/qr', () => {
    if (!code.includes('.')) throw new Error('Kode QR tidak sah. Pindai ulang kode di layar kiosk.')
    return { id: crypto.randomUUID(), employee_id: '', date: new Date().toISOString().slice(0, 10), shift_id: null, check_in_at: new Date().toISOString(), check_out_at: null,
      check_in_method: 'kiosk', check_in_lat: null, check_in_lng: null, in_geofence: true, face_match: null, late_minutes: 0, status: 'hadir', correction_status: null, flags: [] }
  }, 'POST', { code, ...place })
