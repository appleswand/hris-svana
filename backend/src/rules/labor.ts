// Aturan ketenagakerjaan Fase 2: batas lembur, pesangon, nilai buku aset, cicilan kasbon.
import { addDays, addMonths } from './time.ts'

export const OVERTIME_DAY_LIMIT = 4 * 60   // UU 27/2026: maks. 4 jam sehari
export const OVERTIME_WEEK_LIMIT = 18 * 60 // dan 18 jam seminggu

/** Durasi lembur dalam menit; jam selesai <= jam mulai berarti melewati tengah malam. */
export function overtimeMinutes(start: string, end: string) {
  const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
  const diff = toMin(end) - toMin(start)
  return diff > 0 ? diff : diff + 24 * 60
}

/** Senin pada minggu ISO yang memuat tanggal itu. */
export function weekStart(date: string) {
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay() // 0 = Minggu
  return addDays(date, -((weekday + 6) % 7))
}

export const hours = (minutes: number) => Math.round(minutes / 60 * 100) / 100

/** Tolak bila melewati batas UU, beri peringatan bila sisa jatah minggu ini 2 jam atau kurang. */
export function overtimeCheck(minutes: number, sameDayMinutes: number, sameWeekMinutes: number) {
  const day = sameDayMinutes + minutes
  const week = sameWeekMinutes + minutes
  if (day > OVERTIME_DAY_LIMIT) return { error: `Total lembur hari itu menjadi ${hours(day)} jam. Batas UU 27/2026 adalah 4 jam sehari.` }
  if (week > OVERTIME_WEEK_LIMIT) return { error: `Total lembur minggu itu menjadi ${hours(week)} jam. Batas UU 27/2026 adalah 18 jam seminggu.` }
  return { warning: week >= OVERTIME_WEEK_LIMIT - 120 ? `Total lembur minggu ini ${hours(week)} jam, mendekati batas 18 jam.` : null }
}

/** Nilai buku garis lurus; habis setelah masa manfaat (bawaan 48 bulan). */
export function bookValue(purchaseValue: number, purchaseDate: string, lifeMonths: number, today: string) {
  let months = 0
  while (months < lifeMonths && addMonths(purchaseDate, months + 1) <= today) months++
  return Math.max(0, Math.round(purchaseValue * (1 - months / lifeMonths)))
}

/** Kasbon dipotong sekali penuh pada periode payroll berikutnya yang belum dikunci. */
export const kasbonPeriod = (today: string, lockedPeriods: Set<string>) => {
  let period = today.slice(0, 7)
  while (lockedPeriods.has(period)) period = addMonths(period + '-01', 1).slice(0, 7)
  return period
}

const rp = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID')

// Tabel masa kerja UU 13/2003 Pasal 156 ayat (2) dan (3). UU 27/2026 menghapus pengali 0,5 (minimal 1×);
// tabel ini dipakai sampai aturan pelaksana UU 27/2026 terbit.
const PESANGON = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [Infinity, 9]] as const
const UPMK = [[3, 0], [6, 2], [9, 3], [12, 4], [15, 5], [18, 6], [21, 7], [24, 8], [Infinity, 10]] as const
const months = (table: readonly (readonly [number, number])[], years: number) => table.find(([upper]) => years < upper)![1]

export interface SeveranceInput {
  reason: 'resign' | 'phk'
  joinDate: string
  endDate: string
  monthlyWage: number       // gaji pokok + tunjangan tetap
  unusedLeaveDays: number   // sisa cuti tahunan yang belum diambil
}

export function severance({ reason, joinDate, endDate, monthlyWage, unusedLeaveDays }: SeveranceInput) {
  let totalMonths = 0
  while (totalMonths < 1200 && addMonths(joinDate, totalMonths + 1) <= endDate) totalMonths++
  const years = Math.floor(totalMonths / 12)
  const pesangonMonths = reason === 'phk' ? months(PESANGON, totalMonths / 12) : 0
  const upmkMonths = reason === 'phk' ? months(UPMK, totalMonths / 12) : 0
  const daily = Math.round(monthlyWage / 21)
  const lines = [
    {
      name: 'Uang pesangon', amount: pesangonMonths * monthlyWage,
      explanation: reason === 'resign' ? 'Tidak berhak karena mengundurkan diri atas kemauan sendiri.' : `${pesangonMonths} × upah ${rp(monthlyWage)} untuk masa kerja ${years} tahun (pengali 1×).`,
    },
    {
      name: 'Uang penghargaan masa kerja', amount: upmkMonths * monthlyWage,
      explanation: reason === 'resign' ? 'Tidak berhak karena mengundurkan diri atas kemauan sendiri.' : upmkMonths ? `${upmkMonths} × upah untuk masa kerja ${years} tahun.` : 'Masa kerja di bawah 3 tahun.',
    },
    {
      name: 'Uang penggantian hak: sisa cuti tahunan', amount: unusedLeaveDays * daily,
      explanation: `${unusedLeaveDays} hari × upah harian ${rp(daily)} (upah sebulan ÷ 21 hari kerja).`,
    },
  ]
  if (reason === 'resign') lines.push({ name: 'Uang pisah', amount: 0, explanation: 'Besarnya mengikuti Peraturan Perusahaan atau PKB. Isi manual bila ada.' })
  return {
    reason_code: reason === 'resign' ? 'Mengundurkan diri' : 'PHK',
    years_of_service: years,
    lines,
    total: lines.reduce((sum, line) => sum + line.amount, 0),
    legal_basis: 'UU 27/2026 tentang Pelindungan Ketenagakerjaan (pengali pesangon minimal 1×); tabel masa kerja mengikuti UU 13/2003 Pasal 156 sampai aturan pelaksana terbit. Wajib dicek konsultan hukum sebelum dibayarkan.',
  }
}
