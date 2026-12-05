// Tugas harian (Cron Trigger, 00.15 WIB): tandai alpa kemarin, hapus selfie lewat masa simpan, cadangkan database ke R2.
import { addDays, jakartaDate, jakartaStamp } from './rules/time.ts'
import type { Env } from './types.ts'

const BACKUP_KEEP_DAYS = 30
const ABSENCE_TYPES = new Set(['PKWTT', 'PKWT', 'magang']) // tanpa jadwal: Senin–Jumat dianggap hari kerja

/** Karyawan aktif yang wajib masuk pada `date` tetapi tidak absen dan tidak cuti dicatat "alpa" (tanda: otomatis). */
export async function markAbsences(env: Env, date: string) {
  const db = env.DB
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay()
  let marked = 0
  for (const { id: company } of (await db.prepare('SELECT id FROM companies').all<{ id: string }>()).results) {
    const holiday = !!await db.prepare('SELECT 1 x FROM holidays WHERE company_id = ? AND date = ?').bind(company, date).first()
    const rows = (await db.prepare(`SELECT e.id, e.employment_type, s.is_off FROM employees e
      LEFT JOIN schedules s ON s.employee_id = e.id AND s.date = ?
      WHERE e.company_id = ? AND e.status = 'aktif' AND e.join_date <= ?
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.employee_id = e.id AND a.date = ?)
        AND NOT EXISTS (SELECT 1 FROM leave_requests l WHERE l.employee_id = e.id AND l.status = 'disetujui' AND l.start_date <= ? AND l.end_date >= ?)`)
      .bind(date, company, date, date, date, date).all<{ id: string; employment_type: string; is_off: number | null }>()).results
    const due = rows.filter((r) => r.is_off === null || r.is_off === undefined
      ? ABSENCE_TYPES.has(r.employment_type) && weekday !== 0 && weekday !== 6 && !holiday
      : !Number(r.is_off))
    if (due.length) await db.batch(due.map((r) => db.prepare(`INSERT INTO attendance (id, company_id, employee_id, date, late_minutes, status, flags, received_at)
      VALUES (?, ?, ?, ?, 0, 'alpa', 'otomatis', ?)`).bind(crypto.randomUUID(), company, r.id, date, jakartaStamp())))
    marked += due.length
  }
  return marked
}

/** Hapus foto selfie absensi yang melewati masa simpan (Pusat privasi, bawaan 1 tahun). */
export async function purgeSelfies(env: Env, today: string) {
  let removed = 0
  for (const { id: company } of (await env.DB.prepare('SELECT id FROM companies').all<{ id: string }>()).results) {
    const rule = await env.DB.prepare("SELECT keep_years FROM retention_rules WHERE company_id = ? AND data_category = 'Foto selfie absensi'").bind(company).first<{ keep_years: number }>()
    const cutoff = addDays(today, -365 * Number(rule?.keep_years ?? 1))
    const rows = (await env.DB.prepare('SELECT id, selfie_key FROM attendance WHERE company_id = ? AND date < ? AND selfie_key IS NOT NULL LIMIT 500')
      .bind(company, cutoff).all<{ id: string; selfie_key: string }>()).results
    for (const r of rows) await env.FILES.delete(r.selfie_key)
    if (rows.length) await env.DB.batch(rows.map((r) => env.DB.prepare('UPDATE attendance SET selfie_key = NULL WHERE id = ?').bind(r.id)))
    removed += rows.length
  }
  return removed
}

/** Salinan seluruh tabel ke R2 (backups/YYYY-MM-DD.json), disimpan 30 hari. Kolom terenkripsi tetap terenkripsi. */
export async function backup(env: Env, today: string) {
  const tables = (await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name != 'd1_migrations'")
    .all<{ name: string }>()).results.map((t) => t.name)
  const dump: Record<string, unknown[]> = {}
  for (const table of tables) dump[table] = (await env.DB.prepare(`SELECT * FROM "${table}"`).all()).results
  const body = new TextEncoder().encode(JSON.stringify({ created_at: jakartaStamp(), tables: dump }))
  await env.FILES.put(`backups/${today}.json`, body.buffer as ArrayBuffer, { httpMetadata: { contentType: 'application/json' } })
  await env.FILES.delete(`backups/${addDays(today, -BACKUP_KEEP_DAYS)}.json`)
  return tables.length
}

export async function runDaily(env: Env, now = Date.now()) {
  const today = jakartaDate(now)
  // Berurutan (cadangan terakhir agar memuat tanda alpa); satu tugas gagal tidak menghentikan yang lain.
  const results: Record<string, unknown> = {}
  for (const [name, job] of [['alpa', () => markAbsences(env, addDays(today, -1))], ['selfie', () => purgeSelfies(env, today)], ['cadangan', () => backup(env, today)]] as const) {
    try { results[name] = await job() } catch (error) { console.error(`tugas harian ${name} gagal`, error); results[name] = 'gagal' }
  }
  return results
}

let checked = '' // per isolat: database dicek paling banyak sekali sehari
/** Tugas harian jalan pada permintaan pertama tiap hari WIB, jadi tidak butuh cron. Hari tanpa permintaan disusulkan (maks. 7 hari). */
export async function runIfDue(env: Env, now = Date.now()) {
  const today = jakartaDate(now)
  if (checked === today) return null
  checked = today
  const last = await env.DB.prepare('SELECT MAX(day) AS day FROM job_runs').first() as { day: string | null } | null
  const claim = await env.DB.prepare('INSERT OR IGNORE INTO job_runs (day, ran_at) VALUES (?, ?)').bind(today, jakartaStamp(now)).run()
  if (!claim.meta.changes) return null // sudah dijalankan isolat lain
  const week = addDays(today, -7)
  for (let d = last?.day && last.day > week ? last.day : addDays(today, -1); d < addDays(today, -1); d = addDays(d, 1)) {
    await markAbsences(env, d).catch((error) => console.error('alpa susulan gagal', d, error))
  }
  return runDaily(env, now)
}
