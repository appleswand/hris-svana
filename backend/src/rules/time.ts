// Semua tanggal bisnis memakai zona Asia/Jakarta (UTC+7, tanpa musim panas).
const OFFSET_MS = 7 * 3_600_000
const DAY_MS = 86_400_000

export const jakartaDate = (ms = Date.now()) => new Date(ms + OFFSET_MS).toISOString().slice(0, 10)
export const jakartaStamp = (ms = Date.now()) => new Date(ms + OFFSET_MS).toISOString().slice(0, 19) + '+07:00'
export const minutesOfDay = (jakartaIso: string) => Number(jakartaIso.slice(11, 13)) * 60 + Number(jakartaIso.slice(14, 16))
export const hhmmToMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10)

export function addMonths(date: string, months: number) {
  const d = new Date(date + 'T00:00:00Z')
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay))
  return target.toISOString().slice(0, 10)
}

export function eachDate(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d)
  return out
}

export function periodBounds(period: string) {
  const start = `${period}-01`
  return { start, end: addDays(addMonths(start, 1), -1) }
}

export const isPeriod = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
export const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))

/** Hari kerja cuti: jadwal (bila ada) menang; tanpa jadwal, Senin–Jumat selain hari libur. */
export function countWorkdays(dates: string[], holidays: Set<string>, schedule: Map<string, boolean>) {
  return dates.filter((date) => {
    const off = schedule.get(date)
    if (off !== undefined) return !off
    const weekday = new Date(date + 'T00:00:00Z').getUTCDay()
    return weekday !== 0 && weekday !== 6 && !holidays.has(date)
  }).length
}

/** Jarak dua titik GPS dalam meter (haversine). */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = Math.PI / 180
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lng2 - lng1) * rad / 2) ** 2
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(a)))
}

/** Peringatan kontrak PKWT berdasarkan UU 27/2026: kontrak awal maks. 2 tahun, perpanjangan maks. 2 kali @ 1 tahun. */
export function contractWarning(c: { type: string; start_date: string; end_date: string | null; extension_no: number }, today: string) {
  if (c.type !== 'PKWT') return null
  if (!c.end_date) return 'PKWT wajib memiliki tanggal berakhir.'
  const notes: string[] = []
  const days = daysBetween(today, c.end_date)
  if (days < 0) notes.push(`Kontrak sudah berakhir ${-days} hari lalu. Perpanjang, angkat menjadi PKWTT, atau selesaikan hubungan kerja.`)
  else if (days <= 30) notes.push(`Kontrak berakhir dalam ${days} hari.`)
  const limitMonths = c.extension_no === 0 ? 24 : 12
  if (c.end_date >= addMonths(c.start_date, limitMonths)) {
    notes.push(c.extension_no === 0 ? 'Kontrak awal melebihi 2 tahun (UU 27/2026).' : 'Perpanjangan melebihi 1 tahun (UU 27/2026).')
  }
  if (c.extension_no > 2) notes.push('Perpanjangan lebih dari 2 kali melanggar UU 27/2026.')
  else if (c.extension_no === 2) notes.push('Batas 2 kali perpanjangan sudah tercapai; kontrak ini tidak bisa diperpanjang lagi sebagai PKWT.')
  return notes.length ? notes.join(' ') : null
}
