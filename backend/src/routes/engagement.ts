// Fase 3 · Ruang bersama: pengumuman, survei pulse, apresiasi B.E.R.K.A.H., aduan anonim, direktori nama.
import { sha256Hex } from '../crypto.ts'
import { ADMIN, all, body, bool, fail, first, json, list, notFound, run, textField } from '../http.ts'
import { jakartaDate } from '../rules/time.ts'
import { adminUsers, notify, now, ownEmployeeId, usersOfEmployees } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'

const TAGS = ['B', 'E', 'R', 'K', 'A', 'H']
/** Di bawah jumlah ini rata-rata dan eNPS disembunyikan agar responden tidak bisa ditebak. */
export const MIN_RESPONSES = 3
const ACTIVE = "status IN ('aktif', 'cuti')"

const surveyRow = (r: Row) => ({ id: r.id, title: r.title, questions: JSON.parse(String(r.questions_json)) as string[], anonymous: bool(r.anonymous) })
const kudosRow = (r: Row) => ({ id: r.id, from_id: r.from_id, to_id: r.to_id, from_name: r.from_name, to_name: r.to_name, message: r.message, value_tag: r.value_tag, created_at: r.created_at })
const grievanceRow = (r: Row) => ({ id: r.id, category: r.category, message: r.message, status: r.status, reply: r.reply ?? null, created_on: r.created_on })

// 12 karakter × 5 bit = 60 bit acak; tanpa 0/O/1/I agar mudah disalin.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => ALPHABET[b & 31]).join('').match(/.{4}/g)!.join('-')
const codeHash = (code: string) => sha256Hex('aduan:' + code.toUpperCase().replace(/[^A-Z0-9]/g, ''))

/** eNPS dari pertanyaan "merekomendasikan …" (skala 0–10): % promotor (9–10) − % detraktor (0–6). */
export function enps(scores: number[]) {
  if (!scores.length) return null
  const promoters = scores.filter((s) => s >= 9).length
  const detractors = scores.filter((s) => s <= 6).length
  return Math.round(100 * (promoters - detractors) / scores.length)
}

/** Aduan tanpa token: organisasi dari company_id (bila dikirim) atau satu-satunya organisasi di instalasi ini. */
async function publicCompany(c: Ctx, data: Row) {
  if (typeof data.company_id === 'string') {
    return String((await first(c, 'SELECT id FROM companies WHERE id = ?', data.company_id))?.id ?? notFound('Organisasi'))
  }
  const companies = await all(c, 'SELECT id FROM companies LIMIT 2')
  if (companies.length !== 1) fail(422, 'organisasi_tidak_jelas', 'Sertakan company_id organisasi tujuan.', { company_id: 'Wajib diisi.' })
  return String(companies[0].id)
}

export const engagementRoutes: Route[] = [
  {
    method: 'GET', path: '/engagement',
    async handler(c) {
      const [announcements, surveys, kudos] = await Promise.all([
        all(c, 'SELECT id, title, body, created_at FROM announcements WHERE company_id = ? ORDER BY created_at DESC LIMIT 50', c.user.company_id),
        all(c, 'SELECT * FROM surveys WHERE company_id = ? ORDER BY created_at DESC LIMIT 20', c.user.company_id),
        all(c, `SELECT k.*, f.full_name from_name, t.full_name to_name FROM kudos k JOIN employees f ON f.id = k.from_id JOIN employees t ON t.id = k.to_id
          WHERE k.company_id = ? ORDER BY k.created_at DESC LIMIT 100`, c.user.company_id),
      ])
      return { announcements, surveys: surveys.map(surveyRow), kudos: kudos.map(kudosRow) }
    },
  },
  // Nama rekan untuk pilihan penerima apresiasi; karyawan biasa tidak bisa membaca /employees milik orang lain.
  {
    method: 'GET', path: '/directory',
    handler: async (c) => list(c, await all(c, `SELECT id, full_name, manager_id FROM employees WHERE company_id = ? AND ${ACTIVE} ORDER BY full_name`, c.user.company_id)),
  },
  {
    method: 'POST', path: '/announcements', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const row = { id: crypto.randomUUID(), title: textField(data, 'title', 150), body: textField(data, 'body', 5000), created_at: now() }
      await run(c, 'INSERT INTO announcements (id, company_id, title, body, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        row.id, c.user.company_id, row.title, row.body, c.user.id, row.created_at)
      return json(row, 201)
    },
  },
  {
    method: 'POST', path: '/surveys', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const title = textField(data, 'title', 150)
      const questions = Array.isArray(data.questions) ? data.questions.map((q) => typeof q === 'string' ? q.trim() : '').filter(Boolean) : []
      if (!questions.length || questions.length > 20 || questions.some((q) => q.length > 300)) {
        fail(422, 'validasi', 'Isi 1–20 pertanyaan, masing-masing maksimal 300 karakter.', { questions: 'Isi setidaknya satu pertanyaan.' })
      }
      const row = { id: crypto.randomUUID(), title, questions, anonymous: data.anonymous !== false }
      await run(c, 'INSERT INTO surveys (id, company_id, title, questions_json, anonymous, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        row.id, c.user.company_id, title, JSON.stringify(questions), row.anonymous ? 1 : 0, c.user.id, now())
      return json(row, 201)
    },
  },
  // Survei anonim dikirim tanpa token; token yang ikut terkirim pun diabaikan.
  {
    method: 'POST', path: '/surveys/:id/responses', optionalAuth: true,
    async handler(c) {
      const survey = await first(c, 'SELECT * FROM surveys WHERE id = ?', c.params.id) ?? notFound('Survei')
      const questions = JSON.parse(String(survey.questions_json)) as string[]
      const answers = (await body(c)).answers
      if (!Array.isArray(answers) || answers.length !== questions.length || answers.some((a) => !Number.isInteger(a) || a < 0 || a > 10)) {
        fail(422, 'validasi', 'Jawab semua pertanyaan pada skala 0–10.', { answers: 'Satu angka 0–10 per pertanyaan.' })
      }
      let employeeId: string | null = null
      if (!bool(survey.anonymous)) {
        if (!c.user || c.user.company_id !== survey.company_id) fail(401, 'tidak_berwenang', 'Survei ini memakai identitas. Silakan masuk.')
        employeeId = ownEmployeeId(c)
        await run(c, 'DELETE FROM survey_responses WHERE survey_id = ? AND employee_id = ?', survey.id, employeeId)
      }
      await run(c, 'INSERT INTO survey_responses (id, survey_id, employee_id, answers_json, created_on) VALUES (?, ?, ?, ?, ?)',
        crypto.randomUUID(), survey.id, employeeId, JSON.stringify(answers), jakartaDate())
      return json({ status: 'terkirim' }, 201)
    },
  },
  {
    method: 'GET', path: '/surveys/:id/results', roles: ADMIN,
    async handler(c) {
      const survey = await first(c, 'SELECT * FROM surveys WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Survei')
      const questions = JSON.parse(String(survey.questions_json)) as string[]
      const rows = (await all(c, 'SELECT answers_json FROM survey_responses WHERE survey_id = ?', survey.id)).map((r) => JSON.parse(String(r.answers_json)) as number[])
      const staff = Number((await first(c, `SELECT COUNT(*) n FROM employees WHERE company_id = ? AND ${ACTIVE}`, c.user.company_id))?.n ?? 0)
      const enough = rows.length >= MIN_RESPONSES
      const enpsIndex = questions.findIndex((q) => /rekomendasi|merekomendasikan|recommend/i.test(q))
      return {
        survey_id: survey.id,
        responses: rows.length,
        min_responses: MIN_RESPONSES,
        response_rate: staff ? Math.min(100, Math.round(100 * rows.length / staff)) : 0,
        enps: enough && enpsIndex >= 0 ? enps(rows.map((r) => r[enpsIndex])) : null,
        by_question: questions.map((question, i) => ({
          question,
          average: enough ? Math.round(10 * rows.reduce((t, r) => t + r[i], 0) / rows.length) / 10 : null,
        })),
      }
    },
  },
  {
    method: 'POST', path: '/kudos',
    async handler(c) {
      const from = ownEmployeeId(c)
      const data = await body(c)
      const message = textField(data, 'message', 500)
      if (!TAGS.includes(String(data.value_tag))) fail(422, 'validasi', 'Pilih salah satu nilai B.E.R.K.A.H.', { value_tag: 'Pilih B, E, R, K, A, atau H.' })
      const to = await first(c, `SELECT id, full_name FROM employees WHERE id = ? AND company_id = ? AND ${ACTIVE}`, data.to_id, c.user.company_id) ?? notFound('Penerima')
      if (to.id === from) fail(422, 'validasi', 'Apresiasi untuk rekan, bukan diri sendiri.', { to_id: 'Pilih rekan lain.' })
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO kudos (id, company_id, from_id, to_id, message, value_tag, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, from, to.id, message, data.value_tag, now())
      await notify(c, await usersOfEmployees(c, [String(to.id)]), 'Anda mendapat apresiasi', `${c.user.full_name} · nilai ${String(data.value_tag)}`, '/app/engagement')
      const row = await first(c, `SELECT k.*, f.full_name from_name, t.full_name to_name FROM kudos k JOIN employees f ON f.id = k.from_id
        JOIN employees t ON t.id = k.to_id WHERE k.id = ?`, id)
      return json(kudosRow(row!), 201)
    },
  },
  // Aduan anonim: tanpa token, tanpa IP/UA, tanpa jam. Jangan menambah console.log di sini.
  {
    method: 'POST', path: '/grievances', public: true,
    async handler(c) {
      const data = await body(c)
      const companyId = await publicCompany(c, data)
      const category = textField(data, 'category', 60)
      const message = textField(data, 'message', 5000, 10)
      const code = newCode()
      await run(c, 'INSERT INTO grievances (id, company_id, code_hash, category, message, created_on) VALUES (?, ?, ?, ?, ?, ?)',
        crypto.randomUUID(), companyId, await codeHash(code), category, message, jakartaDate())
      await notify(c, await adminUsers(c, companyId), 'Aduan anonim baru', `Kategori: ${category}`, '/admin/engagement', companyId)
      return json({ id: code }, 201)
    },
  },
  {
    method: 'POST', path: '/grievances/lookup', public: true,
    async handler(c) {
      const data = await body(c)
      const code = typeof data.id === 'string' ? data.id.trim().toUpperCase() : typeof data.code === 'string' ? data.code.trim().toUpperCase() : ''
      if (!code) fail(422, 'validasi', 'Isi kode aduan.', { id: 'Wajib diisi.' })
      const row = await first(c, 'SELECT * FROM grievances WHERE code_hash = ?', await codeHash(code))
      return json(row ? { ...grievanceRow(row), id: code } : null)
    },
  },
  {
    method: 'GET', path: '/grievances', roles: ADMIN,
    handler: async (c) => list(c, (await all(c, 'SELECT * FROM grievances WHERE company_id = ? ORDER BY created_on DESC, rowid DESC', c.user.company_id)).map(grievanceRow)),
  },
  {
    method: 'POST', path: '/grievances/:id/reply', roles: ADMIN,
    async handler(c) {
      const reply = textField(await body(c), 'reply', 5000)
      const row = await first(c, 'SELECT id FROM grievances WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Aduan')
      await run(c, "UPDATE grievances SET reply = ?, status = 'ditanggapi', replied_by = ? WHERE id = ?", reply, c.user.id, row.id)
      return grievanceRow((await first(c, 'SELECT * FROM grievances WHERE id = ?', row.id))!)
    },
  },
]
