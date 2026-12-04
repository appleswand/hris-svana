// Fase 3 · Kinerja (siklus, OKR, penilaian 360, 1-on-1, ringkasan bukti, kalibrasi 9-box) dan Belajar (kursus, kuis, sertifikat).
import { ADMIN, all, body, bool, fail, first, isAdmin, json, list, notFound, query, run, textField } from '../http.ts'
import { isDate, jakartaDate } from '../rules/time.ts'
import { employeeScope, now, ownEmployeeId, signedUrl, storeHtml } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'

export const STAGES = ['perencanaan', 'evaluasi', 'kalibrasi', 'rilis', 'analisis']
const OWNER_KINDS = ['perusahaan', 'unit', 'karyawan']
const REVIEW_KINDS = ['diri', 'atasan', 'rekan', 'bawahan']
const COURSE_KINDS = ['video', 'scorm', 'dokumen', 'kuis']
const RELEASED = ['rilis', 'analisis']
const ACTIVE = "status IN ('aktif', 'cuti')"

const cycleRow = (r: Row) => ({ id: r.id, name: r.name, stage: r.stage, start_date: r.start_date, end_date: r.end_date })
const krRow = (r: Row) => ({ id: r.id, title: r.title, target: Number(r.target), current: Number(r.current), unit: r.unit,
  source: String(r.source ?? 'manual'), weight: Number(r.weight ?? 1) })
/** Sumber angka KPI: manual (check-in), laporan (laporan harian yang disetujui atasan), kehadiran & tepat_waktu (% dari absensi). */
export const KR_SOURCES = ['manual', 'laporan', 'kehadiran', 'tepat_waktu']
const noteRow = (r: Row) => ({ id: r.id, employee_id: r.employee_id, cycle_id: r.cycle_id, note: r.note, date: r.date })

/** Progres tujuan = rata-rata berbobot capaian key result (current ÷ target, maks. 100%). Bobot bawaan 1. */
export function progressOf(krs: { target: number; current: number; weight?: number }[]) {
  const valid = krs.filter((k) => k.target > 0 && (k.weight ?? 1) > 0)
  const total = valid.reduce((t, k) => t + (k.weight ?? 1), 0)
  return total ? Math.round(100 * valid.reduce((t, k) => t + (k.weight ?? 1) * Math.min(1, Math.max(0, k.current / k.target)), 0) / total) : 0
}

/** Persentase kehadiran dan ketepatan waktu dari absensi, untuk KPI bersumber kehadiran/tepat_waktu.
 *  Rentang: siklus penilaian terbaru, atau bulan berjalan bila belum ada siklus. */
async function attendanceRates(c: Ctx, employeeIds: string[]) {
  if (!employeeIds.length) return { kehadiran: 0, tepat_waktu: 0 }
  const today = jakartaDate()
  const cycle = await first(c, 'SELECT start_date, end_date FROM review_cycles WHERE company_id = ? AND start_date <= ? ORDER BY start_date DESC LIMIT 1', c.user.company_id, today)
  const from = String(cycle?.start_date ?? today.slice(0, 8) + '01')
  const to = cycle && String(cycle.end_date) < today ? String(cycle.end_date) : today
  const marks = employeeIds.map(() => '?').join(',')
  const row = await first(c, `SELECT SUM(status = 'hadir') ontime, SUM(status = 'terlambat') late, SUM(status = 'alpa') absent
    FROM attendance WHERE employee_id IN (${marks}) AND date BETWEEN ? AND ?`, ...employeeIds, from, to)
  const ontime = Number(row?.ontime ?? 0), late = Number(row?.late ?? 0), absent = Number(row?.absent ?? 0)
  return {
    kehadiran: ontime + late + absent ? Math.round(1000 * (ontime + late) / (ontime + late + absent)) / 10 : 0,
    tepat_waktu: ontime + late ? Math.round(1000 * ontime / (ontime + late)) / 10 : 0,
  }
}

/** Skor rata-rata penilaian (1–5) → sumbu kinerja 9-box (1–3). Tanpa penilaian: 2 (tengah). */
export const performanceBox = (average: number | null) => average === null ? 2 : average >= 4 ? 3 : average >= 2.5 ? 2 : 1

const scores = (answersJson: unknown) => (JSON.parse(String(answersJson)) as { score: number | null }[]).map((a) => a.score).filter((s): s is number => typeof s === 'number')
const mean = (values: number[]) => values.length ? Math.round(10 * values.reduce((t, v) => t + v, 0) / values.length) / 10 : null

async function objectives(c: Ctx, id?: string) {
  const rows = await all(c, `SELECT * FROM objectives WHERE company_id = ? ${id ? 'AND id = ?' : ''} ORDER BY created_at`, c.user.company_id, ...(id ? [id] : []))
  const krs = await all(c, `SELECT k.* FROM key_results k JOIN objectives o ON o.id = k.objective_id WHERE o.company_id = ? ORDER BY k.position`, c.user.company_id)
  return Promise.all(rows.map(async (o) => {
    let keyResults = krs.filter((k) => k.objective_id === o.id).map(krRow)
    if (keyResults.some((k) => k.source === 'kehadiran' || k.source === 'tepat_waktu')) {
      const people = o.owner_kind === 'karyawan' ? [String(o.owner_id)]
        : (await all(c, `SELECT id FROM employees WHERE company_id = ? AND status = 'aktif' ${o.owner_kind === 'unit' ? 'AND org_unit_id = ?' : ''}`,
          c.user.company_id, ...(o.owner_kind === 'unit' ? [o.owner_id] : []))).map((r) => String(r.id))
      const rates = await attendanceRates(c, people)
      keyResults = keyResults.map((k) => k.source === 'kehadiran' ? { ...k, current: rates.kehadiran } : k.source === 'tepat_waktu' ? { ...k, current: rates.tepat_waktu } : k)
    }
    return { id: o.id, owner_kind: o.owner_kind, owner_id: o.owner_id, title: o.title, parent_id: o.parent_id ?? null, progress: progressOf(keyResults), key_results: keyResults }
  }))
}

const loadCycle = async (c: Ctx, id: unknown) => await first(c, 'SELECT * FROM review_cycles WHERE id = ? AND company_id = ?', id, c.user.company_id) ?? notFound('Siklus')

function validCycle(data: Row) {
  const fields: Record<string, string> = {}
  if (typeof data.name !== 'string' || !data.name.trim() || data.name.length > 100) fields.name = 'Isi nama siklus (maks. 100 karakter).'
  if (!STAGES.includes(String(data.stage))) fields.stage = 'Tahap tidak dikenal.'
  if (!isDate(data.start_date)) fields.start_date = 'Isi tanggal mulai.'
  if (!isDate(data.end_date)) fields.end_date = 'Isi tanggal akhir.'
  else if (isDate(data.start_date) && data.end_date < data.start_date) fields.end_date = 'Tanggal akhir harus setelah tanggal mulai.'
  if (Object.keys(fields).length) fail(422, 'validasi', 'Periksa kembali isian siklus.', fields)
  return { name: String(data.name).trim(), stage: String(data.stage), start_date: String(data.start_date), end_date: String(data.end_date) }
}

/** Ringkasan bukti dari data tercatat (bukan model AI): kehadiran, lembur, check-in OKR, kursus, apresiasi, skor penilaian. */
async function evidence(c: Ctx, cycle: Row, employeeIds: string[]) {
  const from = String(cycle.start_date)
  const to = [String(cycle.end_date), jakartaDate()].sort()[0]
  const base = isAdmin(c) || c.user.role === 'manajer' ? '/admin' : '/app'
  const byEmployee = async (sql: string, ...args: unknown[]) => new Map((await all(c, sql, c.user.company_id, from, to, ...args)).map((r) => [String(r.employee_id), r]))
  const [attendance, overtime, checkins, courses, kudos] = await Promise.all([
    byEmployee(`SELECT employee_id, COUNT(*) days, SUM(CASE WHEN late_minutes > 0 THEN 1 ELSE 0 END) late FROM attendance
      WHERE company_id = ? AND date BETWEEN ? AND ? AND check_in_at IS NOT NULL GROUP BY employee_id`),
    byEmployee(`SELECT employee_id, SUM(minutes) minutes FROM overtime_requests WHERE company_id = ? AND date BETWEEN ? AND ? AND status = 'disetujui' GROUP BY employee_id`),
    byEmployee(`SELECT o.owner_id employee_id, COUNT(*) n FROM kr_checkins ch JOIN key_results k ON k.id = ch.key_result_id JOIN objectives o ON o.id = k.objective_id
      WHERE o.company_id = ? AND substr(ch.created_at, 1, 10) BETWEEN ? AND ? AND o.owner_kind = 'karyawan' GROUP BY o.owner_id`),
    byEmployee(`SELECT employee_id, COUNT(*) n FROM enrollments WHERE company_id = ? AND substr(completed_at, 1, 10) BETWEEN ? AND ? AND status = 'selesai' GROUP BY employee_id`),
    byEmployee(`SELECT to_id employee_id, COUNT(*) n FROM kudos WHERE company_id = ? AND substr(created_at, 1, 10) BETWEEN ? AND ? GROUP BY to_id`),
  ])
  const reviewScores = new Map<string, number[]>()
  if (isAdmin(c)) {
    for (const r of await all(c, 'SELECT employee_id, answers_json FROM reviews WHERE cycle_id = ?', cycle.id)) {
      reviewScores.set(String(r.employee_id), [...(reviewScores.get(String(r.employee_id)) ?? []), ...scores(r.answers_json)])
    }
  }
  return employeeIds.flatMap((id) => {
    const highlights: string[] = []
    const sources: { label: string; link: string }[] = []
    const add = (text: string, label: string, link: string) => { highlights.push(text); if (!sources.some((s) => s.link === link)) sources.push({ label, link }) }
    const a = attendance.get(id)
    if (a) add(`Hadir ${Number(a.days)} hari, terlambat ${Number(a.late)} kali (${from} s.d. ${to}).`, 'Kehadiran', `${base}/kehadiran`)
    const o = overtime.get(id)
    if (o && Number(o.minutes) > 0) add(`Lembur disetujui ${Math.round(Number(o.minutes) / 6) / 10} jam.`, 'Lembur', base === '/admin' ? '/admin/lembur' : '/app/layanan')
    const k = checkins.get(id)
    if (k) add(`${Number(k.n)} check-in key result pribadi.`, 'Check-in OKR', '#okr')
    const l = courses.get(id)
    if (l) add(`${Number(l.n)} kursus selesai.`, 'Belajar', `${base}/belajar`)
    const u = kudos.get(id)
    if (u) add(`Menerima ${Number(u.n)} apresiasi B.E.R.K.A.H.`, 'Ruang bersama', `${base}/engagement`)
    const s = reviewScores.get(id)
    if (s?.length) add(`Rata-rata skor penilaian ${mean(s)} dari 5 (${s.length} jawaban).`, 'Penilaian 360', '#penilaian')
    return highlights.length ? [{ employee_id: id, cycle_id: cycle.id, highlights, sources }] : []
  })
}

/** Siapa boleh check-in: admin; pemilik tujuan pribadi atau atasannya; manajer untuk tujuan unitnya. */
async function canCheckIn(c: Ctx, objective: Row) {
  if (isAdmin(c)) return true
  const me = c.user.employee_id
  if (!me) return false
  if (objective.owner_kind === 'karyawan') {
    if (objective.owner_id === me) return true
    const owner = await first(c, 'SELECT manager_id FROM employees WHERE id = ?', objective.owner_id)
    return c.user.role === 'manajer' && owner?.manager_id === me
  }
  if (objective.owner_kind === 'unit' && c.user.role === 'manajer') {
    return (await first(c, 'SELECT org_unit_id FROM employees WHERE id = ?', me))?.org_unit_id === objective.owner_id
  }
  return false
}

function validAnswers(value: unknown) {
  const ok = Array.isArray(value) && value.length >= 1 && value.length <= 20 && value.every((a) =>
    a && typeof a === 'object' && typeof a.question === 'string' && a.question.trim() && a.question.length <= 300 &&
    (a.score === null || a.score === undefined || (Number.isInteger(a.score) && a.score >= 1 && a.score <= 5)) &&
    (a.comment === undefined || (typeof a.comment === 'string' && a.comment.length <= 2000)))
  if (!ok) fail(422, 'validasi', 'Setiap jawaban berisi pertanyaan, skor 1–5 (boleh kosong), dan komentar maks. 2000 karakter.', { answers: 'Periksa jawaban.' })
  return (value as Row[]).map((a) => ({ question: String(a.question).trim(), score: a.score ?? null, comment: String(a.comment ?? '').trim() }))
}

// ---------- Belajar ----------

async function enrollmentRow(c: Ctx, r: Row) {
  return {
    id: r.id, course_id: r.course_id, employee_id: r.employee_id, progress: Number(r.progress), status: r.status,
    certificate_url: await signedUrl(c, r.certificate_key, 7 * 86_400), recommended_reason: r.recommended_reason ?? null,
  }
}

const reasonFor = (course: Row, employee: Row | null) =>
  !employee ? null
    : bool(course.mandatory) ? 'Wajib untuk semua karyawan.'
    : course.position_id && course.position_id === employee.position_id ? 'Sesuai jabatan Anda.'
    : course.org_unit_id && course.org_unit_id === employee.org_unit_id ? 'Disarankan untuk unit kerja Anda.'
    : null

const courseAdminRow = (r: Row) => ({
  id: r.id, title: r.title, kind: r.kind, duration_min: Number(r.duration_min), competency_ids: [], url: r.url ?? null, question: r.question ?? null,
  options: JSON.parse(String(r.options_json)) as string[], answer: r.answer ?? null, mandatory: bool(r.mandatory),
  position_id: r.position_id ?? null, org_unit_id: r.org_unit_id ?? null, active: bool(r.active),
})

async function validCourse(c: Ctx, data: Row) {
  const fields: Record<string, string> = {}
  const kind = String(data.kind)
  if (typeof data.title !== 'string' || !data.title.trim() || data.title.length > 150) fields.title = 'Isi judul (maks. 150 karakter).'
  if (!COURSE_KINDS.includes(kind)) fields.kind = 'Pilih video, scorm, dokumen, atau kuis.'
  const duration = Number(data.duration_min ?? 0)
  if (!Number.isInteger(duration) || duration < 0 || duration > 600) fields.duration_min = 'Isi 0–600 menit.'
  const options = Array.isArray(data.options) ? data.options.map((o) => String(o).trim()).filter(Boolean) : []
  if (kind === 'kuis') {
    if (typeof data.question !== 'string' || !data.question.trim()) fields.question = 'Isi pertanyaan kuis.'
    if (options.length < 2 || options.length > 6 || options.some((o) => o.length > 200)) fields.options = 'Isi 2–6 pilihan jawaban.'
    if (!options.includes(String(data.answer ?? '').trim())) fields.answer = 'Jawaban benar harus salah satu pilihan.'
  } else if (typeof data.url !== 'string' || !/^https:\/\/\S+$/.test(data.url) || data.url.length > 1000) {
    fields.url = 'Isi tautan materi yang diawali https://'
  }
  for (const [key, table] of [['position_id', 'positions'], ['org_unit_id', 'org_units']] as const) {
    if (data[key] && !await first(c, `SELECT id FROM ${table} WHERE id = ? AND company_id = ?`, data[key], c.user.company_id)) fields[key] = 'Tidak ditemukan.'
  }
  if (Object.keys(fields).length) fail(422, 'validasi', 'Periksa kembali isian kursus.', fields)
  const quiz = kind === 'kuis'
  return {
    title: String(data.title).trim(), kind, duration_min: duration, url: quiz ? null : String(data.url),
    question: quiz ? String(data.question).trim() : null, options_json: JSON.stringify(quiz ? options : []), answer: quiz ? String(data.answer).trim() : null,
    mandatory: bool(data.mandatory) ? 1 : 0, position_id: data.position_id || null, org_unit_id: data.org_unit_id || null, active: data.active === false ? 0 : 1,
  }
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

export const growthRoutes: Route[] = [
  {
    method: 'GET', path: '/performance/workspace',
    async handler(c) {
      const cycles = (await all(c, 'SELECT * FROM review_cycles WHERE company_id = ? ORDER BY start_date DESC, created_at DESC', c.user.company_id))
      const requested = query(c, 'cycle_id')
      const cycle = requested ? cycles.find((x) => x.id === requested) ?? notFound('Siklus') : cycles[0]
      const okr = await objectives(c)
      if (!cycle) return { cycles: [], objectives: okr, reviews: [], notes: [], evidence: [], calibration: [] }
      const me = c.user.employee_id
      const admin = isAdmin(c)
      const scope = employeeScope(c, 'employee_id')
      const reviews = (await all(c, `SELECT * FROM reviews WHERE cycle_id = ? AND (reviewer_user_id = ? OR (${scope.sql})) ORDER BY created_at`, cycle.id, c.user.id, ...scope.args))
        // Penilaian tentang diri sendiri baru terlihat setelah siklus dirilis.
        .filter((r) => admin || r.reviewer_user_id === c.user.id || r.employee_id !== me || RELEASED.includes(String(cycle.stage)))
        .map((r) => ({
          id: r.id, cycle_id: r.cycle_id, employee_id: r.employee_id,
          // Penilai rekan/bawahan disamarkan untuk selain Admin HR dan penilainya sendiri.
          reviewer_id: admin || r.reviewer_user_id === c.user.id || !['rekan', 'bawahan'].includes(String(r.kind)) ? r.reviewer_id ?? '' : '',
          kind: r.kind, answers: JSON.parse(String(r.answers_json)), status: r.status,
        }))
      const notes = (await all(c, `SELECT * FROM one_on_ones WHERE cycle_id = ? AND (author_user_id = ? OR (${scope.sql})) ORDER BY date DESC, created_at DESC`, cycle.id, c.user.id, ...scope.args)).map(noteRow)
      const people = (await all(c, `SELECT id FROM employees e WHERE e.company_id = ? AND e.${ACTIVE} AND ${employeeScope(c).sql} ORDER BY e.full_name`, c.user.company_id, ...employeeScope(c).args))
        .map((r) => String(r.id))
      let calibration: unknown[] = []
      if (admin || c.user.role === 'manajer') {
        const saved = new Map((await all(c, 'SELECT * FROM calibrations WHERE cycle_id = ?', cycle.id)).map((r) => [String(r.employee_id), r]))
        const reviewScores = new Map<string, number[]>()
        for (const r of await all(c, 'SELECT employee_id, answers_json FROM reviews WHERE cycle_id = ?', cycle.id)) {
          reviewScores.set(String(r.employee_id), [...(reviewScores.get(String(r.employee_id)) ?? []), ...scores(r.answers_json)])
        }
        calibration = people.filter((id) => admin || id !== me).map((id) => {
          const row = saved.get(id)
          return row
            ? { employee_id: id, performance: Number(row.performance), potential: Number(row.potential), final_rating: row.final_rating ?? null }
            : { employee_id: id, performance: performanceBox(mean(reviewScores.get(id) ?? [])), potential: 2, final_rating: null }
        })
      }
      return { cycles: cycles.map(cycleRow), objectives: okr, reviews, notes, evidence: await evidence(c, cycle, people), calibration }
    },
  },
  {
    method: 'POST', path: '/performance/cycles', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const row = { id: crypto.randomUUID(), ...validCycle({ stage: 'perencanaan', ...data }) }
      await run(c, 'INSERT INTO review_cycles (id, company_id, name, stage, start_date, end_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        row.id, c.user.company_id, row.name, row.stage, row.start_date, row.end_date, now())
      return json(row, 201)
    },
  },
  {
    method: 'PATCH', path: '/performance/cycles/:id', roles: ADMIN,
    async handler(c) {
      const current = cycleRow(await loadCycle(c, c.params.id))
      const data = await body(c)
      const row = validCycle({ ...current, ...Object.fromEntries(['name', 'stage', 'start_date', 'end_date'].filter((k) => data[k] !== undefined).map((k) => [k, data[k]])) })
      await run(c, 'UPDATE review_cycles SET name = ?, stage = ?, start_date = ?, end_date = ? WHERE id = ?', row.name, row.stage, row.start_date, row.end_date, current.id)
      return { id: current.id, ...row }
    },
  },
  // Tambahan backend (belum ada layarnya): membuat tujuan beserta key result.
  {
    method: 'POST', path: '/objectives', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const title = textField(data, 'title', 200)
      const kind = String(data.owner_kind)
      if (!OWNER_KINDS.includes(kind)) fail(422, 'validasi', 'Pemilik tujuan: perusahaan, unit, atau karyawan.', { owner_kind: 'Tidak dikenal.' })
      const ownerId = kind === 'perusahaan' ? c.user.company_id : String(data.owner_id ?? '')
      if (kind !== 'perusahaan' && !await first(c, `SELECT id FROM ${kind === 'unit' ? 'org_units' : 'employees'} WHERE id = ? AND company_id = ?`, ownerId, c.user.company_id)) {
        fail(422, 'validasi', 'Pemilik tujuan tidak ditemukan.', { owner_id: 'Tidak ditemukan.' })
      }
      if (data.parent_id && !await first(c, 'SELECT id FROM objectives WHERE id = ? AND company_id = ?', data.parent_id, c.user.company_id)) {
        fail(422, 'validasi', 'Tujuan induk tidak ditemukan.', { parent_id: 'Tidak ditemukan.' })
      }
      const krs = Array.isArray(data.key_results) ? data.key_results as Row[] : []
      if (krs.length > 10 || krs.some((k) => typeof k?.title !== 'string' || !k.title.trim() || !(Number(k.target) > 0))) {
        fail(422, 'validasi', 'Maks. 10 key result; masing-masing perlu judul dan target lebih dari 0.', { key_results: 'Periksa key result.' })
      }
      if (krs.some((k) => (k.source !== undefined && !KR_SOURCES.includes(String(k.source))) || (k.weight !== undefined && !(Number(k.weight) > 0 && Number(k.weight) <= 100)))) {
        fail(422, 'validasi', `Sumber angka: ${KR_SOURCES.join(', ')}; bobot 1–100.`, { key_results: 'Periksa sumber dan bobot.' })
      }
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO objectives (id, company_id, owner_kind, owner_id, title, parent_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, kind, ownerId, title, data.parent_id || null, now())
      for (const [i, k] of krs.entries()) {
        await run(c, 'INSERT INTO key_results (id, objective_id, title, target, current, unit, position, source, weight) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)',
          crypto.randomUUID(), id, String(k.title).trim(), Number(k.target), String(k.unit ?? '').slice(0, 30), i, String(k.source ?? 'manual'), Number(k.weight ?? 1))
      }
      return json((await objectives(c, id))[0], 201)
    },
  },
  {
    method: 'POST', path: '/objectives/:id/key-results/:kr/check-ins',
    async handler(c) {
      const objective = await first(c, 'SELECT * FROM objectives WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Tujuan')
      const kr = await first(c, 'SELECT * FROM key_results WHERE id = ? AND objective_id = ?', c.params.kr, objective.id) ?? notFound('Key result')
      if (!await canCheckIn(c, objective)) fail(403, 'dilarang', 'Anda tidak bisa memperbarui tujuan ini.')
      if (kr.source && kr.source !== 'manual') fail(409, 'sumber_otomatis', 'Angka target ini dihitung otomatis dari laporan harian atau absensi.')
      const value = Number((await body(c)).current)
      if (!Number.isFinite(value) || value < 0 || value > 1e12) fail(422, 'validasi', 'Capaian harus angka 0 atau lebih.', { current: 'Isi angka.' })
      await run(c, 'UPDATE key_results SET current = ? WHERE id = ?', value, kr.id)
      await run(c, 'INSERT INTO kr_checkins (id, key_result_id, value, user_id, created_at) VALUES (?, ?, ?, ?, ?)', crypto.randomUUID(), kr.id, value, c.user.id, now())
      return (await objectives(c, String(objective.id)))[0]
    },
  },
  {
    method: 'POST', path: '/reviews',
    async handler(c) {
      const data = await body(c)
      const cycle = await loadCycle(c, data.cycle_id)
      if (!['evaluasi', 'kalibrasi'].includes(String(cycle.stage))) fail(409, 'tahap_tidak_sesuai', 'Penilaian hanya bisa dikirim pada tahap evaluasi atau kalibrasi.')
      const employee = await first(c, 'SELECT id, manager_id FROM employees WHERE id = ? AND company_id = ?', data.employee_id, c.user.company_id) ?? notFound('Karyawan')
      const kind = String(data.kind)
      if (!REVIEW_KINDS.includes(kind)) fail(422, 'validasi', 'Hubungan penilai: diri, atasan, rekan, atau bawahan.', { kind: 'Tidak dikenal.' })
      const answers = validAnswers(data.answers)
      if (!isAdmin(c)) {
        const me = ownEmployeeId(c)
        const myManager = (await first(c, 'SELECT manager_id FROM employees WHERE id = ?', me))?.manager_id
        const allowed = { diri: employee.id === me, atasan: employee.manager_id === me, bawahan: myManager === employee.id, rekan: employee.id !== me }[kind]
        if (!allowed) fail(403, 'dilarang', 'Hubungan penilai tidak sesuai dengan struktur organisasi.')
        if (await first(c, 'SELECT id FROM reviews WHERE cycle_id = ? AND employee_id = ? AND reviewer_user_id = ?', cycle.id, employee.id, c.user.id)) {
          fail(409, 'sudah_menilai', 'Anda sudah mengirim penilaian untuk karyawan ini pada siklus ini.')
        }
      }
      const row = { id: crypto.randomUUID(), cycle_id: cycle.id, employee_id: employee.id, reviewer_id: c.user.employee_id ?? '', kind, answers, status: 'terkirim' }
      await run(c, 'INSERT INTO reviews (id, company_id, cycle_id, employee_id, reviewer_id, reviewer_user_id, kind, answers_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        row.id, c.user.company_id, cycle.id, employee.id, c.user.employee_id, c.user.id, kind, JSON.stringify(answers), now())
      return json(row, 201)
    },
  },
  {
    method: 'POST', path: '/one-on-ones',
    async handler(c) {
      const data = await body(c)
      const cycle = await loadCycle(c, data.cycle_id)
      const employee = await first(c, 'SELECT id, manager_id FROM employees WHERE id = ? AND company_id = ?', data.employee_id, c.user.company_id) ?? notFound('Karyawan')
      if (!isAdmin(c) && employee.id !== c.user.employee_id && !(c.user.employee_id && employee.manager_id === c.user.employee_id)) {
        fail(403, 'dilarang', 'Catatan 1-on-1 hanya untuk diri sendiri, tim langsung, atau Admin HR.')
      }
      const note = textField(data, 'note', 5000)
      const date = isDate(data.date) ? data.date : jakartaDate()
      const row = { id: crypto.randomUUID(), employee_id: employee.id, cycle_id: cycle.id, note, date }
      await run(c, 'INSERT INTO one_on_ones (id, company_id, cycle_id, employee_id, note, date, author_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        row.id, c.user.company_id, cycle.id, employee.id, note, date, c.user.id, now())
      return json(row, 201)
    },
  },
  {
    method: 'PATCH', path: '/review-cycles/:id/calibration/:employee_id', roles: ADMIN,
    async handler(c) {
      const cycle = await loadCycle(c, c.params.id)
      if (RELEASED.includes(String(cycle.stage))) fail(409, 'sudah_dirilis', 'Siklus sudah dirilis; kalibrasi tidak bisa diubah.')
      const employee = await first(c, `SELECT id FROM employees WHERE id = ? AND company_id = ? AND ${ACTIVE}`, c.params.employee_id, c.user.company_id) ?? notFound('Karyawan')
      const data = await body(c)
      const box = (v: unknown) => Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 3
      if (!box(data.performance) || !box(data.potential)) fail(422, 'validasi', 'Kinerja dan potensi bernilai 1–3.', { performance: 'Isi 1–3.', potential: 'Isi 1–3.' })
      const rating = typeof data.final_rating === 'string' && data.final_rating.trim() ? data.final_rating.trim().slice(0, 50) : null
      await run(c, `INSERT INTO calibrations (cycle_id, employee_id, performance, potential, final_rating, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (cycle_id, employee_id) DO UPDATE SET performance = excluded.performance, potential = excluded.potential,
        final_rating = excluded.final_rating, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      cycle.id, employee.id, data.performance, data.potential, rating, c.user.id, now())
      return { employee_id: employee.id, performance: data.performance, potential: data.potential, final_rating: rating }
    },
  },

  // ---------- Belajar ----------
  {
    method: 'GET', path: '/learning/catalog',
    async handler(c) {
      const courses = await all(c, 'SELECT * FROM courses WHERE company_id = ? AND active = 1 ORDER BY mandatory DESC, title', c.user.company_id)
      const employee = c.user.employee_id ? await first(c, 'SELECT id, position_id, org_unit_id FROM employees WHERE id = ?', c.user.employee_id) : null
      const enrollments = employee ? await all(c, 'SELECT * FROM enrollments WHERE employee_id = ? ORDER BY created_at DESC', employee.id) : []
      const done = new Set(enrollments.filter((e) => e.status === 'selesai').map((e) => e.course_id))
      return {
        courses: courses.map((r) => ({ id: r.id, title: r.title, kind: r.kind, duration_min: Number(r.duration_min), competency_ids: [], mandatory: bool(r.mandatory) })),
        enrollments: await Promise.all(enrollments.map((r) => enrollmentRow(c, r))),
        recommendations: courses.filter((r) => !done.has(r.id)).flatMap((r) => {
          const reason = reasonFor(r, employee)
          return reason ? [{ course_id: r.id, reason }] : []
        }),
      }
    },
  },
  {
    method: 'GET', path: '/courses/:id/material',
    async handler(c) {
      const r = await first(c, 'SELECT * FROM courses WHERE id = ? AND company_id = ? AND active = 1', c.params.id, c.user.company_id) ?? notFound('Kursus')
      return { url: r.url ?? null, question: r.question ?? null, options: JSON.parse(String(r.options_json)) as string[] }
    },
  },
  {
    method: 'POST', path: '/enrollments',
    async handler(c) {
      const me = ownEmployeeId(c)
      const course = await first(c, 'SELECT * FROM courses WHERE id = ? AND company_id = ? AND active = 1', (await body(c)).course_id, c.user.company_id) ?? notFound('Kursus')
      const existing = await first(c, 'SELECT * FROM enrollments WHERE course_id = ? AND employee_id = ?', course.id, me)
      if (existing) return enrollmentRow(c, existing)
      const employee = await first(c, 'SELECT id, position_id, org_unit_id FROM employees WHERE id = ?', me)
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO enrollments (id, company_id, course_id, employee_id, recommended_reason, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, course.id, me, reasonFor(course, employee), now())
      return json(await enrollmentRow(c, (await first(c, 'SELECT * FROM enrollments WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'POST', path: '/enrollments/:id/complete',
    async handler(c) {
      const me = ownEmployeeId(c)
      const enrollment = await first(c, 'SELECT * FROM enrollments WHERE id = ? AND employee_id = ?', c.params.id, me) ?? notFound('Pendaftaran')
      if (enrollment.status === 'selesai') return enrollmentRow(c, enrollment)
      const course = (await first(c, 'SELECT * FROM courses WHERE id = ?', enrollment.course_id))!
      if (course.kind === 'kuis' && norm((await body(c)).answer) !== norm(course.answer)) {
        fail(422, 'jawaban_salah', 'Jawaban belum tepat. Baca pertanyaan dan coba lagi.', { answer: 'Belum tepat.' })
      }
      const company = await first(c, 'SELECT name FROM companies WHERE id = ?', c.user.company_id)
      const person = await first(c, 'SELECT full_name FROM employees WHERE id = ?', me)
      const today = jakartaDate()
      const key = await storeHtml(c, 'certificates', 'Sertifikat penyelesaian kursus', [
        `Diberikan kepada ${String(person?.full_name ?? '')}`,
        `atas penyelesaian kursus "${String(course.title)}" (${String(course.kind)}, ±${Number(course.duration_min)} menit).`,
        `Tanggal: ${today}`, `Nomor sertifikat: ${String(enrollment.id)}`, String(company?.name ?? ''),
        'Diterbitkan otomatis oleh HRIS Svana dari catatan penyelesaian kursus. Sertifikat internal, bukan sertifikasi profesi.',
      ])
      await run(c, "UPDATE enrollments SET progress = 100, status = 'selesai', certificate_key = ?, completed_at = ? WHERE id = ?", key, now(), enrollment.id)
      return enrollmentRow(c, (await first(c, 'SELECT * FROM enrollments WHERE id = ?', enrollment.id))!)
    },
  },
  // Tambahan backend (belum ada layarnya): Admin HR mengelola katalog kursus.
  {
    method: 'GET', path: '/courses', roles: ADMIN,
    handler: async (c) => list(c, (await all(c, 'SELECT * FROM courses WHERE company_id = ? ORDER BY created_at DESC', c.user.company_id)).map(courseAdminRow)),
  },
  {
    method: 'POST', path: '/courses', roles: ADMIN,
    async handler(c) {
      const v = await validCourse(c, await body(c))
      const id = crypto.randomUUID()
      await run(c, `INSERT INTO courses (id, company_id, title, kind, duration_min, url, question, options_json, answer, mandatory, position_id, org_unit_id, active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, c.user.company_id, v.title, v.kind, v.duration_min, v.url, v.question, v.options_json, v.answer,
      v.mandatory, v.position_id, v.org_unit_id, v.active, now())
      return json(courseAdminRow((await first(c, 'SELECT * FROM courses WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'PATCH', path: '/courses/:id', roles: ADMIN,
    async handler(c) {
      const current = courseAdminRow(await first(c, 'SELECT * FROM courses WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Kursus'))
      const v = await validCourse(c, { ...current, ...await body(c) })
      await run(c, `UPDATE courses SET title = ?, kind = ?, duration_min = ?, url = ?, question = ?, options_json = ?, answer = ?, mandatory = ?,
        position_id = ?, org_unit_id = ?, active = ? WHERE id = ?`, v.title, v.kind, v.duration_min, v.url, v.question, v.options_json, v.answer,
      v.mandatory, v.position_id, v.org_unit_id, v.active, current.id)
      return courseAdminRow((await first(c, 'SELECT * FROM courses WHERE id = ?', current.id))!)
    },
  },
]
