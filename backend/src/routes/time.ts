// Shift, jadwal, absensi, koreksi absensi, dan cuti.
import { ADMIN, all, body, bool, fail, first, form, isAdmin, json, list, notFound, query, required, run } from '../http.ts'
import {
  addDays, addMonths, countWorkdays, distanceMeters, eachDate, hhmmToMinutes, isDate, jakartaDate, jakartaStamp, minutesOfDay,
} from '../rules/time.ts'
import { assertApprover, employeeScope, idempotent, loadEmployee, notify, now, ownEmployeeId, signedUrl, storeUpload, usersOfEmployees } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'
import { hmac } from '../crypto.ts'
import { cancelApproval, checkDecision, decide, openApproval, pendingTask } from '../approvals.ts'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const shiftRow = (r: Row) => ({ id: r.id, name: r.name, start_time: r.start_time, end_time: r.end_time, break_minutes: r.break_minutes })

const attendanceRow = (r: Row) => ({
  id: r.id, employee_id: r.employee_id, date: r.date, shift_id: r.shift_id ?? null,
  check_in_at: r.check_in_at ?? null, check_out_at: r.check_out_at ?? null, check_in_method: r.check_in_method ?? null,
  check_in_lat: r.check_in_lat ?? null, check_in_lng: r.check_in_lng ?? null,
  in_geofence: r.in_geofence === null || r.in_geofence === undefined ? null : bool(r.in_geofence),
  face_match: r.face_match ?? null, late_minutes: Number(r.late_minutes ?? 0), status: r.status,
  correction_status: r.correction_status ?? null, correction_id: r.correction_id ?? null,
  flags: String(r.flags ?? '').split(',').filter(Boolean), gps_accuracy: r.gps_accuracy ?? null, received_at: r.received_at ?? null,
  liveness: r.liveness === null || r.liveness === undefined ? null : bool(r.liveness), reviewed: !!r.reviewed_by,
  check_out_lat: r.check_out_lat ?? null, check_out_lng: r.check_out_lng ?? null,
})
const addFlag = (flags: unknown, ...more: string[]) => [...new Set([...String(flags ?? '').split(','), ...more].filter(Boolean))].join(',')
// Akurasi GPS terburuk yang masih diterima. Titik dengan akurasi lebih buruk bisa meleset ratusan meter.
const MAX_ACCURACY_M = 150

const ATTENDANCE_SELECT = `SELECT a.*,
  (SELECT k.status FROM attendance_corrections k WHERE k.attendance_id = a.id ORDER BY k.created_at DESC LIMIT 1) correction_status,
  (SELECT k.id FROM attendance_corrections k WHERE k.attendance_id = a.id ORDER BY k.created_at DESC LIMIT 1) correction_id
  FROM attendance a JOIN employees e ON e.id = a.employee_id`

async function loadAttendance(c: Ctx, id: string) {
  const scope = employeeScope(c)
  return await first(c, `${ATTENDANCE_SELECT} WHERE a.id = ? AND a.company_id = ? AND ${scope.sql}`, id, c.user.company_id, ...scope.args)
    ?? notFound('Catatan kehadiran')
}

/** Waktu absen: sekarang, atau captured_at dari antrean offline (maks. 24 jam lalu). Jam dari HP bisa dipalsukan,
 *  jadi absen yang jamnya berbeda > 5 menit dari jam mesin ditandai "offline" untuk ditinjau admin. */
function punchTime(value: unknown) {
  const nowMs = Date.now()
  if (value === null || value === undefined || value === '') return nowMs
  const ms = Date.parse(String(value))
  if (Number.isNaN(ms) || ms > nowMs + 120_000 || ms < nowMs - 24 * 3_600_000) {
    fail(422, 'waktu_tidak_valid', 'Waktu absen offline tidak valid atau lebih dari 24 jam lalu.', { captured_at: 'Waktu tidak valid.' })
  }
  return ms
}

async function lateMinutes(c: Ctx, shiftId: unknown, checkIn: string) {
  if (!shiftId) return 0
  const shift = await first(c, 'SELECT start_time FROM shifts WHERE id = ?', shiftId)
  const company = await first(c, 'SELECT late_grace_minutes FROM companies WHERE id = ?', c.user.company_id)
  if (!shift) return 0
  return Math.max(0, minutesOfDay(checkIn) - hhmmToMinutes(String(shift.start_time)) - Number(company?.late_grace_minutes ?? 0))
}

// Absen QR: kiosk di kantor menampilkan kode yang berganti tiap 30 detik. Kode = lokasi.jendela.tanda tangan HMAC,
// jadi tidak bisa ditebak dan kedaluwarsa cepat; orang di rumah tidak bisa absen walau memakai fake GPS.
const QR_WINDOW_MS = 30_000
const qrSignature = async (c: Ctx, location: string, window: number) => (await hmac(`kiosk:${c.user.company_id}:${location}:${window}`, c.env.SIGNING_KEY)).slice(0, 16)

const serviceMonths = (joinDate: string, onDate: string) => {
  let months = 0
  while (months < 1200 && addMonths(joinDate, months + 1) <= onDate) months++
  return months
}

export async function balances(c: Ctx, employee: Row, year: number) {
  const today = jakartaDate()
  const types = await all(c, 'SELECT * FROM leave_types WHERE company_id = ? AND annual_quota IS NOT NULL', c.user.company_id)
  return Promise.all(types.map(async (t) => {
    const sum = async (status: string) => Number((await first(c, `SELECT COALESCE(SUM(days), 0) n FROM leave_requests
      WHERE employee_id = ? AND leave_type_id = ? AND status = ? AND substr(start_date, 1, 4) = ?`, employee.id, t.id, status, String(year)))?.n ?? 0)
    const entitled = serviceMonths(String(employee.join_date), today) >= Number(t.min_service_months) ? Number(t.annual_quota) : 0
    const used = await sum('disetujui')
    return { employee_id: employee.id, leave_type_id: t.id, year, entitled, used, remaining: entitled - used, pending: await sum('menunggu') }
  }))
}

async function leaveRow(c: Ctx, r: Row) {
  return {
    id: r.id, employee_id: r.employee_id, leave_type_id: r.leave_type_id, start_date: r.start_date, end_date: r.end_date,
    days: Number(r.days), reason: r.reason, attachment_url: await signedUrl(c, r.attachment_key, 3600), status: r.status,
    approver_id: r.approver_id ?? null, decided_at: r.decided_at ?? null, note: r.note ?? null,
  }
}

export const timeRoutes: Route[] = [
  { method: 'GET', path: '/shifts', handler: async (c) => list(c, (await all(c, 'SELECT * FROM shifts WHERE company_id = ? ORDER BY start_time', c.user.company_id)).map(shiftRow)) },
  {
    method: 'POST', path: '/shifts', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['name', 'start_time', 'end_time'])
      if (!HHMM.test(String(data.start_time)) || !HHMM.test(String(data.end_time))) fail(422, 'validasi', 'Format jam HH:MM.')
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO shifts (id, company_id, name, start_time, end_time, break_minutes) VALUES (?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, data.name, data.start_time, data.end_time, Number(data.break_minutes ?? 60))
      return json(shiftRow((await first(c, 'SELECT * FROM shifts WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'PATCH', path: '/shifts/:id', roles: ADMIN,
    async handler(c) {
      await first(c, 'SELECT id FROM shifts WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Shift')
      const data = await body(c)
      for (const key of ['name', 'start_time', 'end_time', 'break_minutes']) {
        if (data[key] === undefined) continue
        if (key.endsWith('_time') && !HHMM.test(String(data[key]))) fail(422, 'validasi', 'Format jam HH:MM.')
        await run(c, `UPDATE shifts SET ${key} = ? WHERE id = ?`, data[key], c.params.id)
      }
      return shiftRow((await first(c, 'SELECT * FROM shifts WHERE id = ?', c.params.id))!)
    },
  },
  {
    method: 'GET', path: '/schedules',
    async handler(c) {
      const scope = employeeScope(c)
      const rows = await all(c, `SELECT s.employee_id, s.date, s.shift_id, s.is_off FROM schedules s JOIN employees e ON e.id = s.employee_id
        WHERE s.company_id = ? AND ${scope.sql} AND (? IS NULL OR s.date >= ?) AND (? IS NULL OR s.date <= ?) AND (? IS NULL OR e.org_unit_id = ?)
        ORDER BY s.date`, c.user.company_id, ...scope.args, query(c, 'from') ?? null, query(c, 'from') ?? null,
        query(c, 'to') ?? null, query(c, 'to') ?? null, query(c, 'org_unit_id') ?? null, query(c, 'org_unit_id') ?? null)
      return list(c, rows.map((r) => ({ ...r, shift_id: r.shift_id ?? null, is_off: bool(r.is_off) })))
    },
  },
  {
    method: 'PUT', path: '/schedules', roles: ['manajer', 'admin_hr', 'owner'],
    async handler(c) {
      const data = await body(c)
      const entries = Array.isArray(data.entries) ? data.entries as Row[] : fail(422, 'validasi', 'Kirim { entries: ScheduleEntry[] }.')
      if (entries.length > 2000) fail(422, 'validasi', 'Maksimal 2000 baris per kiriman.')
      for (const e of entries) {
        await loadEmployee(c, String(e.employee_id))
        if (!isDate(e.date)) fail(422, 'validasi', 'Format tanggal YYYY-MM-DD.')
        if (e.shift_id && !await first(c, 'SELECT id FROM shifts WHERE id = ? AND company_id = ?', e.shift_id, c.user.company_id)) notFound('Shift')
        await run(c, `INSERT INTO schedules (company_id, employee_id, date, shift_id, is_off) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (employee_id, date) DO UPDATE SET shift_id = excluded.shift_id, is_off = excluded.is_off`,
          c.user.company_id, e.employee_id, e.date, bool(e.is_off) ? null : e.shift_id ?? null, bool(e.is_off) ? 1 : 0)
      }
      return { data: entries }
    },
  },
  {
    method: 'GET', path: '/attendance',
    async handler(c) {
      const scope = employeeScope(c)
      const rows = await all(c, `${ATTENDANCE_SELECT} WHERE a.company_id = ? AND ${scope.sql}
        AND (? IS NULL OR a.date >= ?) AND (? IS NULL OR a.date <= ?) AND (? IS NULL OR a.employee_id = ?) AND (? IS NULL OR a.status = ?)
        ${query(c, 'flagged') === '1' ? "AND a.flags != '' AND a.reviewed_by IS NULL" : ''}
        ORDER BY a.date DESC, e.full_name LIMIT 5000`, c.user.company_id, ...scope.args,
        query(c, 'from') ?? null, query(c, 'from') ?? null, query(c, 'to') ?? null, query(c, 'to') ?? null,
        query(c, 'employee_id') ?? null, query(c, 'employee_id') ?? null, query(c, 'status') ?? null, query(c, 'status') ?? null)
      return list(c, rows.map(attendanceRow))
    },
  },
  // Admin menandai absen bertanda (offline, lokasi pulang, dll.) sudah diperiksa.
  {
    method: 'POST', path: '/attendance/:id/review', roles: ADMIN,
    async handler(c) {
      const record = await loadAttendance(c, c.params.id)
      await run(c, 'UPDATE attendance SET reviewed_by = ? WHERE id = ?', c.user.id, record.id)
      return attendanceRow((await first(c, `${ATTENDANCE_SELECT} WHERE a.id = ?`, record.id))!)
    },
  },
  // Kode QR untuk layar kiosk. Bisa dibaca kunci API berscope "kiosk" (perangkat kantor tanpa login Admin HR).
  {
    method: 'GET', path: '/kiosk/code', roles: ADMIN,
    async handler(c) {
      const location = await first(c, 'SELECT id, name FROM work_locations WHERE id = ? AND company_id = ?', query(c, 'location_id') ?? '', c.user.company_id) ?? notFound('Lokasi kerja')
      const window = Math.floor(Date.now() / QR_WINDOW_MS)
      return { code: `${String(location.id)}.${window}.${await qrSignature(c, String(location.id), window)}`, location_name: location.name,
        expires_in: Math.ceil(((window + 1) * QR_WINDOW_MS - Date.now()) / 1000) }
    },
  },
  // Absen dengan memindai QR kiosk: { code, lat?, lng?, accuracy? }. Masuk bila belum absen hari ini, pulang bila sudah.
  {
    method: 'POST', path: '/attendance/qr',
    async handler(c) {
      const employeeId = ownEmployeeId(c)
      const data = await body(c)
      const [location, windowText, signature] = String(data.code ?? '').split('.')
      const window = Number(windowText)
      const current = Math.floor(Date.now() / QR_WINDOW_MS)
      // Jendela sekarang atau sebelumnya (maks. ~60 detik) agar pindai di detik terakhir tetap sah.
      if (!location || !Number.isInteger(window) || window < current - 1 || window > current || signature !== await qrSignature(c, location, window)) {
        fail(422, 'qr_tidak_sah', 'Kode QR sudah kedaluwarsa atau tidak sah. Pindai ulang kode di layar kiosk.', { code: 'Pindai ulang.' })
      }
      const place = await first(c, 'SELECT id, name, lat, lng, radius_m FROM work_locations WHERE id = ? AND company_id = ?', location, c.user.company_id) ?? notFound('Lokasi kerja')
      const employee = await first(c, 'SELECT status FROM employees WHERE id = ?', employeeId)
      if (!employee || !['aktif', 'cuti'].includes(String(employee.status))) fail(403, 'tidak_aktif', 'Status karyawan tidak aktif.')
      const stamp = jakartaStamp()
      const date = jakartaDate()
      const lat = data.lat === undefined || data.lat === null ? null : Number(data.lat)
      const lng = data.lng === undefined || data.lng === null ? null : Number(data.lng)
      const far = lat !== null && lng !== null && distanceMeters(lat, lng, Number(place.lat), Number(place.lng)) > Math.max(Number(place.radius_m), 300)
      const existing = await first(c, 'SELECT * FROM attendance WHERE employee_id = ? AND date = ?', employeeId, date)
      if (!existing?.check_in_at) {
        const schedule = await first(c, 'SELECT shift_id, is_off FROM schedules WHERE employee_id = ? AND date = ?', employeeId, date)
        const late = bool(schedule?.is_off) ? 0 : await lateMinutes(c, schedule?.shift_id, stamp)
        await run(c, `INSERT INTO attendance (id, company_id, employee_id, date, shift_id, check_in_at, check_in_method, check_in_lat, check_in_lng, in_geofence, late_minutes, status, received_at, gps_accuracy, flags)
          VALUES (?, ?, ?, ?, ?, ?, 'kiosk', ?, ?, 1, ?, ?, ?, ?, ?)
          ON CONFLICT (employee_id, date) DO UPDATE SET shift_id = excluded.shift_id, check_in_at = excluded.check_in_at, check_in_method = 'kiosk',
            check_in_lat = excluded.check_in_lat, check_in_lng = excluded.check_in_lng, in_geofence = 1, late_minutes = excluded.late_minutes,
            status = excluded.status, received_at = excluded.received_at, gps_accuracy = excluded.gps_accuracy, flags = excluded.flags, reviewed_by = NULL`,
          String(existing?.id ?? crypto.randomUUID()), c.user.company_id, employeeId, date, schedule?.shift_id ?? null, stamp, place.lat, place.lng,
          late, late > 0 ? 'terlambat' : 'hadir', stamp, data.accuracy ?? null, far ? 'qr_jauh_dari_kiosk' : '')
      } else {
        if (existing.check_out_at) fail(409, 'sudah_pulang', 'Jam masuk dan pulang hari ini sudah tercatat.')
        // Cegah pindai ganda tak sengaja langsung tercatat sebagai pulang.
        if (Date.parse(stamp) - Date.parse(String(existing.check_in_at)) < 10 * 60_000) fail(409, 'baru_absen', 'Jam masuk baru saja tercatat. Pindai lagi saat pulang.')
        await run(c, 'UPDATE attendance SET check_out_at = ?, check_out_lat = ?, check_out_lng = ?, flags = ?, reviewed_by = NULL WHERE id = ?',
          stamp, place.lat, place.lng, addFlag(existing.flags, far ? 'qr_jauh_dari_kiosk' : ''), existing.id)
      }
      return attendanceRow((await first(c, `${ATTENDANCE_SELECT} WHERE a.employee_id = ? AND a.date = ?`, employeeId, date))!)
    },
  },
  // Absen masuk: multipart selfie, lat, lng, captured_at (opsional, untuk antrean offline). Dukung header Idempotency-Key.
  {
    method: 'POST', path: '/attendance/check-in',
    handler: (c) => idempotent(c, async () => {
      const employeeId = ownEmployeeId(c)
      const data = await form(c)
      const lat = Number(data.get('lat')), lng = Number(data.get('lng'))
      if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || data.get('lat') === null) fail(422, 'validasi', 'Lokasi GPS tidak valid.', { lat: 'Wajib diisi.' })
      const ms = punchTime(data.get('captured_at'))
      const offline = Math.abs(Date.now() - ms) > 5 * 60_000
      const accuracy = data.get('accuracy') === null || data.get('accuracy') === '' ? null : Number(data.get('accuracy'))
      if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy > MAX_ACCURACY_M)) {
        fail(422, 'gps_kurang_akurat', `Sinyal GPS kurang akurat (±${Math.round(Number(accuracy))} m). Pindah ke tempat terbuka lalu coba lagi.`, { lat: `Akurasi maksimal ${MAX_ACCURACY_M} m.` })
      }
      const company = await first(c, 'SELECT face_liveness FROM companies WHERE id = ?', c.user.company_id)
      const liveness = data.get('liveness') === '1' ? 1 : null
      if (bool(company?.face_liveness) && !liveness && !offline) fail(422, 'perlu_cek_wajah', 'Perusahaan mewajibkan cek wajah. Ikuti petunjuk kamera (kedipkan mata) lalu ambil foto.', { selfie: 'Cek wajah belum lulus.' })
      const flags = [offline && 'offline', accuracy === null && 'tanpa_akurasi'].filter(Boolean) as string[]
      const stamp = jakartaStamp(ms)
      const date = jakartaDate(ms)
      const employee = await first(c, `SELECT e.status, l.name, l.lat, l.lng, l.radius_m FROM employees e JOIN work_locations l ON l.id = e.work_location_id WHERE e.id = ?`, employeeId)
      if (!employee || !['aktif', 'cuti'].includes(String(employee.status))) fail(403, 'tidak_aktif', 'Status karyawan tidak aktif.')
      const existing = await first(c, 'SELECT * FROM attendance WHERE employee_id = ? AND date = ?', employeeId, date)
      if (existing?.check_in_at) fail(409, 'sudah_absen', 'Anda sudah mencatat jam masuk hari ini.')
      const distance = distanceMeters(lat, lng, Number(employee!.lat), Number(employee!.lng))
      if (distance > Number(employee!.radius_m)) {
        fail(422, 'di_luar_radius', `Anda berada sekitar ${distance} m dari ${String(employee!.name)}. Batas absen ${String(employee!.radius_m)} m.`, { lat: 'Di luar radius lokasi kerja.' })
      }
      const selfie = await storeUpload(c, data.get('selfie'), `selfies/${date}`, { image: true })
      if (!selfie) fail(422, 'validasi', 'Foto selfie wajib diambil.', { selfie: 'Wajib diisi.' })
      const schedule = await first(c, 'SELECT shift_id, is_off FROM schedules WHERE employee_id = ? AND date = ?', employeeId, date)
      const late = bool(schedule?.is_off) ? 0 : await lateMinutes(c, schedule?.shift_id, stamp)
      const id = String(existing?.id ?? crypto.randomUUID())
      await run(c, `INSERT INTO attendance (id, company_id, employee_id, date, shift_id, check_in_at, check_in_method, check_in_lat, check_in_lng, in_geofence, face_match, late_minutes, status, selfie_key,
          received_at, gps_accuracy, flags, liveness)
        VALUES (?, ?, ?, ?, ?, ?, 'gps_selfie', ?, ?, 1, 'belum', ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (employee_id, date) DO UPDATE SET shift_id = excluded.shift_id, check_in_at = excluded.check_in_at, check_in_method = excluded.check_in_method,
          check_in_lat = excluded.check_in_lat, check_in_lng = excluded.check_in_lng, in_geofence = 1, face_match = 'belum',
          late_minutes = excluded.late_minutes, status = excluded.status, selfie_key = excluded.selfie_key,
          received_at = excluded.received_at, gps_accuracy = excluded.gps_accuracy, flags = excluded.flags, liveness = excluded.liveness, reviewed_by = NULL`,
        id, c.user.company_id, employeeId, date, schedule?.shift_id ?? null, stamp, lat, lng, late, late > 0 ? 'terlambat' : 'hadir', selfie,
        jakartaStamp(), accuracy, flags.join(','), liveness)
      return attendanceRow((await first(c, `${ATTENDANCE_SELECT} WHERE a.employee_id = ? AND a.date = ?`, employeeId, date))!)
    }),
  },
  {
    method: 'POST', path: '/attendance/check-out',
    handler: (c) => idempotent(c, async () => {
      const employeeId = ownEmployeeId(c)
      const data = await body(c)
      const ms = punchTime(data.captured_at)
      const date = jakartaDate(ms)
      // Lokasi pulang tidak menolak absen (dinas luar wajar), tetapi ditandai untuk ditinjau.
      const lat = data.lat === undefined || data.lat === null ? null : Number(data.lat)
      const lng = data.lng === undefined || data.lng === null ? null : Number(data.lng)
      const place = await first(c, 'SELECT l.lat, l.lng, l.radius_m FROM employees e JOIN work_locations l ON l.id = e.work_location_id WHERE e.id = ?', employeeId)
      const outside = lat !== null && lng !== null && place ? distanceMeters(lat, lng, Number(place.lat), Number(place.lng)) > Number(place.radius_m) : false
      const more = [lat === null || lng === null ? 'pulang_tanpa_lokasi' : '', outside ? 'pulang_luar_radius' : '', Math.abs(Date.now() - ms) > 5 * 60_000 ? 'offline' : ''].filter(Boolean)
      // Shift malam: catatan kemarin yang belum ditutup juga bisa ditutup.
      const open = await first(c, `SELECT id, flags FROM attendance WHERE employee_id = ? AND date IN (?, ?) AND check_in_at IS NOT NULL AND check_out_at IS NULL ORDER BY date DESC LIMIT 1`,
        employeeId, date, addDays(date, -1))
      if (!open) fail(409, 'belum_absen_masuk', 'Jam pulang belum dapat dicatat karena belum ada absen masuk.')
      await run(c, 'UPDATE attendance SET check_out_at = ?, check_out_lat = ?, check_out_lng = ?, flags = ?, reviewed_by = NULL WHERE id = ?',
        jakartaStamp(ms), lat, lng, addFlag(open!.flags, ...more), open!.id)
      return attendanceRow((await first(c, `${ATTENDANCE_SELECT} WHERE a.id = ?`, open!.id))!)
    }),
  },
  {
    method: 'GET', path: '/attendance/:id/selfie',
    async handler(c) {
      const record = await loadAttendance(c, c.params.id)
      if (!record.selfie_key) notFound('Foto selfie')
      return { url: await signedUrl(c, record.selfie_key, 600), expires_in: 600 }
    },
  },
  {
    method: 'POST', path: '/attendance/:id/corrections',
    async handler(c) {
      const record = await loadAttendance(c, c.params.id)
      if (!isAdmin(c) && record.employee_id !== c.user.employee_id) fail(403, 'dilarang', 'Anda hanya bisa mengoreksi absensi sendiri.')
      const data = await body(c)
      required(data, ['reason'])
      for (const key of ['check_in_at', 'check_out_at']) if (data[key] && Number.isNaN(Date.parse(String(data[key])))) fail(422, 'validasi', 'Format waktu ISO 8601.', { [key]: 'Waktu tidak valid.' })
      if (record.correction_status === 'diajukan') fail(409, 'sudah_diajukan', 'Koreksi untuk catatan ini masih menunggu keputusan.')
      await run(c, `INSERT INTO attendance_corrections (id, company_id, attendance_id, requested_by, reason, check_in_at, check_out_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, crypto.randomUUID(), c.user.company_id, record.id, c.user.id, data.reason,
        data.check_in_at ? jakartaStamp(Date.parse(String(data.check_in_at))) : null, data.check_out_at ? jakartaStamp(Date.parse(String(data.check_out_at))) : null, now())
      return attendanceRow(await loadAttendance(c, c.params.id))
    },
  },
  // :id boleh ID koreksi atau ID catatan absensi (koreksi terakhir yang masih diajukan).
  {
    method: 'POST', path: '/attendance/corrections/:id/:action', roles: ['manajer', 'admin_hr', 'owner'],
    async handler(c) {
      if (!['approve', 'reject'].includes(c.params.action)) notFound('Aksi')
      const correction = await first(c, `SELECT k.*, a.employee_id, a.shift_id, a.check_in_at old_in FROM attendance_corrections k JOIN attendance a ON a.id = k.attendance_id
        WHERE k.company_id = ? AND k.status = 'diajukan' AND (k.id = ? OR k.attendance_id = ?) ORDER BY k.created_at DESC LIMIT 1`,
        c.user.company_id, c.params.id, c.params.id) ?? notFound('Koreksi yang menunggu')
      await assertApprover(c, String(correction.employee_id))
      const approve = c.params.action === 'approve'
      await run(c, 'UPDATE attendance_corrections SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?', approve ? 'disetujui' : 'ditolak', c.user.id, now(), correction.id)
      if (approve && (correction.check_in_at || correction.check_out_at)) {
        const checkIn = String(correction.check_in_at ?? correction.old_in ?? '')
        const late = checkIn ? await lateMinutes(c, correction.shift_id, checkIn) : 0
        await run(c, `UPDATE attendance SET check_in_at = COALESCE(?, check_in_at), check_out_at = COALESCE(?, check_out_at),
          check_in_method = CASE WHEN ? IS NULL THEN check_in_method ELSE 'manual' END, late_minutes = ?, status = ? WHERE id = ?`,
          correction.check_in_at ?? null, correction.check_out_at ?? null, correction.check_in_at ?? null, late, late > 0 ? 'terlambat' : 'hadir', correction.attendance_id)
      }
      await notify(c, await usersOfEmployees(c, [String(correction.employee_id)]), approve ? 'Koreksi absensi disetujui' : 'Koreksi absensi ditolak', String(correction.reason), '/app/kehadiran')
      return attendanceRow(await loadAttendance(c, String(correction.attendance_id)))
    },
  },
  {
    method: 'GET', path: '/leave-types',
    handler: async (c) => list(c, (await all(c, 'SELECT * FROM leave_types WHERE company_id = ? ORDER BY name', c.user.company_id))
      .map((t) => ({ id: t.id, name: t.name, requires_attachment: bool(t.requires_attachment), annual_quota: t.annual_quota ?? null, paid: t.paid === undefined ? true : bool(t.paid) }))),
  },
  // Jenis cuti baru, mis. "Cuti tanpa upah" (paid: false) yang dipotong dari gaji bila Pemilik menyalakan potongan.
  {
    method: 'POST', path: '/leave-types', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['name'])
      const quota = data.annual_quota === undefined || data.annual_quota === null || data.annual_quota === '' ? null : Number(data.annual_quota)
      if (quota !== null && !(Number.isInteger(quota) && quota >= 0 && quota <= 365)) fail(422, 'validasi', 'Kuota 0–365 hari.', { annual_quota: 'Isi 0–365 atau kosongkan.' })
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO leave_types (id, company_id, name, requires_attachment, annual_quota, min_service_months, paid) VALUES (?, ?, ?, ?, ?, 0, ?)',
        id, c.user.company_id, String(data.name).trim(), bool(data.requires_attachment) ? 1 : 0, quota, data.paid === undefined || bool(data.paid) ? 1 : 0)
      return json({ id, name: String(data.name).trim(), requires_attachment: bool(data.requires_attachment), annual_quota: quota, paid: data.paid === undefined || bool(data.paid) }, 201)
    },
  },
  {
    method: 'GET', path: '/leave-balances',
    async handler(c) {
      const employee = await loadEmployee(c, query(c, 'employee_id') ?? ownEmployeeId(c))
      return list(c, await balances(c, employee, Number(query(c, 'year') ?? jakartaDate().slice(0, 4))))
    },
  },
  {
    method: 'GET', path: '/leave-requests',
    async handler(c) {
      const scope = employeeScope(c)
      const rows = await all(c, `SELECT l.* FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE l.company_id = ? AND ${scope.sql}
        AND (? IS NULL OR l.status = ?) AND (? IS NULL OR l.employee_id = ?) ORDER BY l.created_at DESC LIMIT 2000`,
        c.user.company_id, ...scope.args, query(c, 'status') ?? null, query(c, 'status') ?? null, query(c, 'employee_id') ?? null, query(c, 'employee_id') ?? null)
      return list(c, await Promise.all(rows.map((r) => leaveRow(c, r))))
    },
  },
  // Pengajuan cuti: multipart leave_type_id, start_date, end_date, reason, attachment (opsional).
  {
    method: 'POST', path: '/leave-requests',
    async handler(c) {
      const employee = await loadEmployee(c, ownEmployeeId(c))
      const data = await form(c)
      const input = Object.fromEntries(['leave_type_id', 'start_date', 'end_date', 'reason'].map((k) => [k, String(data.get(k) ?? '').trim()]))
      required(input, ['leave_type_id', 'start_date', 'end_date', 'reason'])
      if (!isDate(input.start_date) || !isDate(input.end_date) || input.end_date < input.start_date) fail(422, 'validasi', 'Tanggal tidak valid.', { end_date: 'Tanggal selesai harus sama atau setelah tanggal mulai.' })
      if (input.end_date > addDays(input.start_date, 180)) fail(422, 'validasi', 'Rentang cuti maksimal 180 hari per pengajuan.')
      const type = await first(c, 'SELECT * FROM leave_types WHERE id = ? AND company_id = ?', input.leave_type_id, c.user.company_id) ?? notFound('Jenis cuti')
      const overlap = await first(c, `SELECT id FROM leave_requests WHERE employee_id = ? AND status IN ('menunggu','disetujui') AND start_date <= ? AND end_date >= ?`,
        employee.id, input.end_date, input.start_date)
      if (overlap) fail(409, 'bentrok', 'Tanggal ini sudah ada pengajuan lain.')
      const dates = eachDate(input.start_date, input.end_date)
      const holidays = new Set((await all(c, 'SELECT date FROM holidays WHERE company_id = ? AND date BETWEEN ? AND ?', c.user.company_id, input.start_date, input.end_date)).map((h) => String(h.date)))
      const schedule = new Map((await all(c, 'SELECT date, is_off FROM schedules WHERE employee_id = ? AND date BETWEEN ? AND ?', employee.id, input.start_date, input.end_date))
        .map((s) => [String(s.date), bool(s.is_off)]))
      const days = countWorkdays(dates, holidays, schedule)
      if (days === 0) fail(422, 'bukan_hari_kerja', 'Rentang tanggal ini tidak berisi hari kerja.')
      if (type.annual_quota !== null) {
        const balance = (await balances(c, employee, Number(input.start_date.slice(0, 4)))).find((b) => b.leave_type_id === type.id)!
        if (balance.remaining - balance.pending < days) fail(422, 'saldo_kurang', `Saldo ${String(type.name)} tersisa ${balance.remaining - balance.pending} hari, pengajuan ${days} hari.`)
      }
      const attachment = await storeUpload(c, data.get('attachment'), 'leave')
      if (bool(type.requires_attachment) && !attachment) fail(422, 'validasi', 'Jenis cuti ini wajib melampirkan dokumen.', { attachment: 'Wajib diisi.' })
      const id = crypto.randomUUID()
      await run(c, `INSERT INTO leave_requests (id, company_id, employee_id, leave_type_id, start_date, end_date, days, reason, attachment_key, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, c.user.company_id, employee.id, type.id, input.start_date, input.end_date, days, input.reason, attachment, now())
      await openApproval(c, 'cuti', id, String(employee.id), `${String(employee.full_name)}: ${String(type.name)} ${days} hari mulai ${input.start_date}`, days)
      return json(await leaveRow(c, (await first(c, 'SELECT * FROM leave_requests WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'POST', path: '/leave-requests/:id/:action',
    async handler(c) {
      const decisions: Record<string, string> = { approve: 'disetujui', reject: 'ditolak', cancel: 'dibatalkan' }
      const status = decisions[c.params.action] ?? notFound('Aksi')
      const scope = employeeScope(c)
      const request = await first(c, `SELECT l.*, e.full_name FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE l.id = ? AND l.company_id = ? AND ${scope.sql}`,
        c.params.id, c.user.company_id, ...scope.args) ?? notFound('Pengajuan')
      const note = (await body(c)).note
      const noteText = typeof note === 'string' && note ? note : null
      if (c.params.action === 'cancel') {
        const own = request.employee_id === c.user.employee_id
        if (!own && !isAdmin(c)) fail(403, 'dilarang', 'Hanya pemohon atau Admin HR yang bisa membatalkan.')
        if (request.status === 'disetujui' && String(request.start_date) <= jakartaDate()) fail(409, 'sudah_berjalan', 'Cuti yang sudah dimulai tidak bisa dibatalkan.')
        if (!['menunggu', 'disetujui'].includes(String(request.status))) fail(409, 'sudah_diproses', 'Pengajuan sudah diproses.')
        await run(c, 'UPDATE leave_requests SET status = ?, approver_id = NULL, decided_at = ?, note = ? WHERE id = ?', status, now(), noteText, request.id)
        await cancelApproval(c, 'cuti', String(request.id))
      } else {
        // Pengajuan Fase 2 punya tugas persetujuan; keputusan lewat mesin alur (bisa bertingkat).
        const task = await pendingTask(c, 'cuti', String(request.id))
        if (task) {
          await checkDecision(c, task, status)
          await decide(c, task, status as 'disetujui' | 'ditolak', noteText)
        } else {
          await assertApprover(c, String(request.employee_id))
          if (request.status !== 'menunggu') fail(409, 'sudah_diproses', 'Pengajuan sudah diproses atau tidak ditemukan.')
          await run(c, 'UPDATE leave_requests SET status = ?, approver_id = ?, decided_at = ?, note = ? WHERE id = ?', status, c.user.id, now(), noteText, request.id)
          await notify(c, await usersOfEmployees(c, [String(request.employee_id)]), `Cuti ${status}`, `Pengajuan ${String(request.start_date)} s.d. ${String(request.end_date)} ${status}.`, '/app/cuti')
        }
      }
      return leaveRow(c, (await first(c, 'SELECT * FROM leave_requests WHERE id = ?', request.id))!)
    },
  },
]
