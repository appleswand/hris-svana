// Fase 2 · onboarding, catatan, template, aset, rekrutmen, penawaran, tanda tangan, rekap pajak.
import { openApproval } from '../approvals.ts'
import { decrypt } from '../crypto.ts'
import { ADMIN, all, body, bool, fail, first, form, isAdmin, json, list, notFound, query, required, run } from '../http.ts'
import { bookValue } from '../rules/labor.ts'
import { annualTax, terRate, type TerCategory } from '../rules/tax.ts'
import { isDate, jakartaDate } from '../rules/time.ts'
import { loadEmployee, notify, now, ownEmployeeId, signedUrl, storeUpload, usersOfEmployees } from '../shared.ts'
import type { Ctx, Env, Route, Row } from '../types.ts'
import { csv } from './payroll.ts'
import { ownerFilter, scopeOf } from './requests.ts'

const NOTE_COLLECTIONS = ['notes', 'maintenance', 'exits', 'uploads'] as const
const TEMPLATE_COLLECTIONS = ['templates', 'checklists'] as const
const OWNERS = ['karyawan', 'atasan', 'admin_hr', 'it']
const STAGES = ['baru', 'screening', 'interview', 'tes', 'offer', 'diterima', 'ditolak']
const TYPES = ['PKWTT', 'PKWT', 'harian', 'magang', 'relawan']

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!))
const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID')

/** Isi template ({{nama}}, {{perusahaan}}, {{tanggal}}, {{gaji}}, {{tanggal_mulai}}, {{jabatan}}) lalu simpan sebagai HTML di R2. */
async function renderDocument(c: Ctx, title: string, text: string, vars: Record<string, string>) {
  const company = await first(c, 'SELECT name FROM companies WHERE id = ?', c.user.company_id)
  const all = { perusahaan: String(company?.name ?? ''), tanggal: jakartaDate(), ...vars }
  const filled = text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => all[key as keyof typeof all] ?? match)
  const html = `<!doctype html><html lang="id"><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px;line-height:1.6;color:#1c2430}</style>
<h1>${esc(title)}</h1>${esc(filled).split('\n').map((line) => `<p>${line || '&nbsp;'}</p>`).join('')}</html>`
  const key = `${c.user.company_id}/documents/${crypto.randomUUID()}.html`
  await c.env.FILES.put(key, new TextEncoder().encode(html).buffer as ArrayBuffer, { httpMetadata: { contentType: 'text/html; charset=utf-8' } })
  return key
}

const noteRow = (r: Row) => ({ id: r.id, parent_id: r.parent_id, text: r.text, date: r.date })
const templateRow = (r: Row) => ({ id: r.id, title: r.title, body: r.body })
const onboardingRow = (r: Row) => ({ id: r.id, employee_id: r.employee_id, title: r.title, owner: r.owner, due_date: r.due_date, done: bool(r.done) })
const assetRow = (r: Row) => ({
  id: r.id, code: r.code, name: r.name, category: r.category, serial_no: r.serial_no, purchase_date: r.purchase_date,
  purchase_value: Number(r.purchase_value), book_value: bookValue(Number(r.purchase_value), String(r.purchase_date), Number(r.useful_life_months), jakartaDate()),
  condition: r.condition, holder_employee_id: r.holder_employee_id ?? null,
})
const jobRow = (r: Row) => ({
  id: r.id, title: r.title, org_unit_id: r.org_unit_id, location_id: r.location_id, employment_type: r.employment_type, description: r.description,
  status: r.status, channels: JSON.parse(String(r.channels_json)), apply_url: `/karier/${String(r.id)}`,
})
const applicationRow = (r: Row) => ({
  id: r.id, job_id: r.job_id, candidate_id: r.candidate_id, stage: r.stage, ai_score: r.ai_score ?? null,
  ai_reasons: JSON.parse(String(r.ai_reasons_json)), hr_override: bool(r.hr_override),
})
const interviewRow = (r: Row) => ({
  id: r.id, application_id: r.application_id, scheduled_at: r.scheduled_at, interviewer_ids: JSON.parse(String(r.interviewer_ids_json)),
  mode: r.mode, link: r.link ?? null, feedback: r.feedback ?? null,
})
const offerRow = async (c: Ctx, r: Row) => ({
  id: r.id, application_id: r.application_id, salary: Number(r.salary), start_date: r.start_date,
  document_url: await signedUrl(c, r.document_key, 3600), sign_status: r.sign_status,
})
async function signatureRow(c: Ctx, r: Row) {
  return {
    id: r.id, document_url: await signedUrl(c, r.document_key, 3600), status: r.status,
    signers: (await all(c, 'SELECT employee_id, status, signed_at FROM signature_signers WHERE request_id = ?', r.id)).map((s) => ({ ...s, signed_at: s.signed_at ?? null })),
  }
}

async function patchColumns(c: Ctx, table: string, id: string, data: Row, allowed: string[]) {
  const keys = allowed.filter((k) => data[k] !== undefined)
  if (keys.length) await run(c, `UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => data[k] ?? null), id)
}

const companyRow = (c: Ctx, table: string, id: string, what: string) =>
  first(c, `SELECT * FROM ${table} WHERE id = ? AND company_id = ?`, id, c.user.company_id).then((r) => r ?? notFound(what))

export const peopleRoutes: Route[] = [
  // Onboarding
  {
    method: 'GET', path: '/draft/onboarding',
    async handler(c) {
      const f = ownerFilter(c, scopeOf(c))
      return list(c, (await all(c, `SELECT * FROM checklist_tasks WHERE list = 'onboarding' AND ${f.sql} ORDER BY due_date`, ...f.args)).map(onboardingRow))
    },
  },
  {
    method: 'POST', path: '/draft/onboarding', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['employee_id', 'title', 'owner', 'due_date'])
      const employee = await loadEmployee(c, String(data.employee_id))
      if (!OWNERS.includes(String(data.owner))) fail(422, 'validasi', 'Penanggung jawab tidak dikenal.', { owner: OWNERS.join(', ') })
      if (!isDate(data.due_date)) fail(422, 'validasi', 'Tenggat tidak valid.', { due_date: 'Format YYYY-MM-DD.' })
      const id = crypto.randomUUID()
      await run(c, "INSERT INTO checklist_tasks (id, company_id, employee_id, list, title, owner, due_date, done, created_at) VALUES (?, ?, ?, 'onboarding', ?, ?, ?, ?, ?)",
        id, c.user.company_id, employee.id, data.title, data.owner, data.due_date, data.done ? 1 : 0, now())
      if (data.owner === 'karyawan') await notify(c, await usersOfEmployees(c, [String(employee.id)]), 'Tugas onboarding baru', String(data.title), '/app/onboarding')
      return json(onboardingRow((await first(c, 'SELECT * FROM checklist_tasks WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'PATCH', path: '/draft/onboarding/:id',
    async handler(c) {
      const t = await first(c, "SELECT * FROM checklist_tasks WHERE id = ? AND company_id = ? AND list = 'onboarding'", c.params.id, c.user.company_id) ?? notFound('Tugas')
      if (!isAdmin(c) && !(t.employee_id === c.user.employee_id && t.owner === 'karyawan')) fail(403, 'dilarang', 'Tugas ini milik penanggung jawab lain.')
      const done = (await body(c)).done
      if (typeof done !== 'boolean') fail(422, 'validasi', 'Kirim { done: true/false }.')
      await run(c, 'UPDATE checklist_tasks SET done = ? WHERE id = ?', done ? 1 : 0, t.id)
      return onboardingRow({ ...t, done })
    },
  },
  {
    method: 'POST', path: '/draft/onboarding/:id/document',
    async handler(c) {
      const t = await first(c, "SELECT * FROM checklist_tasks WHERE id = ? AND company_id = ? AND list = 'onboarding'", c.params.id, c.user.company_id) ?? notFound('Tugas')
      if (!isAdmin(c) && t.employee_id !== c.user.employee_id) fail(403, 'dilarang', 'Anda hanya bisa mengunggah untuk tugas sendiri.')
      const file = (await form(c)).get('document')
      const key = await storeUpload(c, file, 'onboarding', { maxMb: 10 })
      if (!key) fail(422, 'validasi', 'Pilih dokumen.', { document: 'Wajib diisi.' })
      await run(c, "INSERT INTO notes (id, company_id, collection, parent_id, text, date, file_key, created_by) VALUES (?, ?, 'uploads', ?, ?, ?, ?, ?)",
        crypto.randomUUID(), c.user.company_id, t.id, (file as File).name, jakartaDate(), key, c.user.id)
      await run(c, 'UPDATE checklist_tasks SET done = 1 WHERE id = ?', t.id)
      return onboardingRow({ ...t, done: true })
    },
  },
  // Catatan: kandidat (notes), perawatan aset (maintenance), exit interview (exits), unggahan onboarding (uploads).
  ...NOTE_COLLECTIONS.flatMap((collection): Route[] => [
    { method: 'GET', path: `/draft/${collection}`, roles: ADMIN, handler: async (c) => list(c, (await all(c, 'SELECT * FROM notes WHERE company_id = ? AND collection = ? ORDER BY date DESC', c.user.company_id, collection)).map(noteRow)) },
    {
      method: 'POST', path: `/draft/${collection}`, roles: ADMIN,
      async handler(c) {
        const data = await body(c)
        required(data, ['parent_id', 'text'])
        const date = isDate(data.date) ? data.date : jakartaDate()
        const id = crypto.randomUUID()
        await run(c, 'INSERT INTO notes (id, company_id, collection, parent_id, text, date, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
          id, c.user.company_id, collection, data.parent_id, String(data.text).trim(), date, c.user.id)
        return json(noteRow({ id, parent_id: data.parent_id, text: String(data.text).trim(), date }), 201)
      },
    },
  ]),
  // Template surat (templates) dan template tugas onboarding (checklists).
  ...TEMPLATE_COLLECTIONS.flatMap((collection): Route[] => [
    { method: 'GET', path: `/draft/${collection}`, roles: ADMIN, handler: async (c) => list(c, (await all(c, 'SELECT * FROM templates WHERE company_id = ? AND collection = ? ORDER BY title', c.user.company_id, collection)).map(templateRow)) },
    {
      method: 'POST', path: `/draft/${collection}`, roles: ADMIN,
      async handler(c) {
        const data = await body(c)
        required(data, ['title', 'body'])
        const id = crypto.randomUUID()
        await run(c, 'INSERT INTO templates (id, company_id, collection, title, body) VALUES (?, ?, ?, ?, ?)', id, c.user.company_id, collection, data.title, data.body)
        return json(templateRow({ id, title: data.title, body: data.body }), 201)
      },
    },
    {
      method: 'PATCH', path: `/draft/${collection}/:id`, roles: ADMIN,
      async handler(c) {
        await companyRow(c, 'templates', c.params.id, 'Template')
        await patchColumns(c, 'templates', c.params.id, await body(c), ['title', 'body'])
        return templateRow((await first(c, 'SELECT * FROM templates WHERE id = ?', c.params.id))!)
      },
    },
  ]),
  // Aset. Nilai buku dihitung garis lurus 48 bulan (bisa diubah lewat useful_life_months).
  { method: 'GET', path: '/draft/assets', roles: ADMIN, handler: async (c) => list(c, (await all(c, 'SELECT * FROM assets WHERE company_id = ? ORDER BY code', c.user.company_id)).map(assetRow)) },
  {
    method: 'POST', path: '/draft/assets', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['code', 'name', 'purchase_date'])
      if (!isDate(data.purchase_date)) fail(422, 'validasi', 'Tanggal beli tidak valid.', { purchase_date: 'Format YYYY-MM-DD.' })
      if (await first(c, 'SELECT id FROM assets WHERE company_id = ? AND code = ?', c.user.company_id, data.code)) fail(422, 'validasi', 'Kode aset sudah dipakai.', { code: 'Kode sudah dipakai.' })
      if (data.holder_employee_id) await loadEmployee(c, String(data.holder_employee_id))
      const id = crypto.randomUUID()
      await run(c, `INSERT INTO assets (id, company_id, code, name, category, serial_no, purchase_date, purchase_value, useful_life_months, condition, holder_employee_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, c.user.company_id, data.code, data.name, data.category ?? '', data.serial_no ?? '', data.purchase_date,
        Math.max(0, Math.round(Number(data.purchase_value ?? 0))), Number(data.useful_life_months ?? 48) || 48, data.condition ?? 'baik', data.holder_employee_id ?? null)
      return json(assetRow((await first(c, 'SELECT * FROM assets WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'PATCH', path: '/draft/assets/:id', roles: ADMIN,
    async handler(c) {
      await companyRow(c, 'assets', c.params.id, 'Aset')
      const data = await body(c)
      if (data.holder_employee_id) await loadEmployee(c, String(data.holder_employee_id))
      if (data.purchase_date !== undefined && !isDate(data.purchase_date)) fail(422, 'validasi', 'Tanggal beli tidak valid.')
      await patchColumns(c, 'assets', c.params.id, data, ['name', 'category', 'serial_no', 'condition', 'holder_employee_id', 'purchase_date', 'purchase_value', 'useful_life_months'])
      return assetRow((await first(c, 'SELECT * FROM assets WHERE id = ?', c.params.id))!)
    },
  },
  // Lowongan. ?scope=public boleh tanpa login dan hanya menampilkan lowongan terbit.
  {
    method: 'GET', path: '/draft/jobs', optionalAuth: true,
    async handler(c) {
      if (query(c, 'scope') === 'public') {
        const company = query(c, 'company') ?? (await first(c, 'SELECT id FROM companies ORDER BY created_at LIMIT 1'))?.id
        return list(c, (await all(c, "SELECT * FROM jobs WHERE company_id = ? AND status = 'terbit' ORDER BY created_at DESC", company ?? null)).map(jobRow))
      }
      if (!c.user) fail(401, 'tidak_berwenang', 'Sesi tidak berlaku. Silakan masuk kembali.')
      scopeOf(c)
      return list(c, (await all(c, 'SELECT * FROM jobs WHERE company_id = ? ORDER BY created_at DESC', c.user.company_id)).map(jobRow))
    },
  },
  ...(['POST', 'PATCH'] as const).map((method): Route => ({
    method, path: method === 'POST' ? '/draft/jobs' : '/draft/jobs/:id', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const current = method === 'PATCH' ? await companyRow(c, 'jobs', c.params.id, 'Lowongan') : null
      const merged = { ...current, ...data }
      required(merged, ['title', 'org_unit_id', 'location_id', 'employment_type', 'description'])
      if (!TYPES.includes(String(merged.employment_type))) fail(422, 'validasi', 'Jenis kerja tidak dikenal.')
      if (!['draf', 'terbit', 'tutup'].includes(String(merged.status ?? 'draf'))) fail(422, 'validasi', 'Status harus draf, terbit, atau tutup.')
      await companyRow(c, 'org_units', String(merged.org_unit_id), 'Unit kerja')
      await companyRow(c, 'work_locations', String(merged.location_id), 'Lokasi')
      const channels = JSON.stringify(Array.isArray(data.channels) ? data.channels.map(String) : JSON.parse(String(current?.channels_json ?? '["Karier"]')))
      const id = current ? c.params.id : crypto.randomUUID()
      if (current) {
        await run(c, 'UPDATE jobs SET title = ?, org_unit_id = ?, location_id = ?, employment_type = ?, description = ?, status = ?, channels_json = ? WHERE id = ?',
          merged.title, merged.org_unit_id, merged.location_id, merged.employment_type, merged.description, merged.status ?? 'draf', channels, id)
      } else {
        await run(c, 'INSERT INTO jobs (id, company_id, title, org_unit_id, location_id, employment_type, description, status, channels_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          id, c.user.company_id, merged.title, merged.org_unit_id, merged.location_id, merged.employment_type, merged.description, merged.status ?? 'draf', channels, now())
      }
      return json(jobRow((await first(c, 'SELECT * FROM jobs WHERE id = ?', id))!), current ? 200 : 201)
    },
  })),
  // Lamaran publik dari halaman karier: multipart full_name, email, phone_wa, cv (PDF maks. 10 MB).
  {
    method: 'POST', path: '/draft/jobs/:id/apply', public: true,
    async handler(c) {
      const job = await first(c, "SELECT * FROM jobs WHERE id = ? AND status = 'terbit'", c.params.id) ?? fail(404, 'lowongan_tutup', 'Lowongan telah ditutup.')
      const f = await form(c)
      const input = Object.fromEntries(['full_name', 'email', 'phone_wa'].map((k) => [k, String(f.get(k) ?? '').trim().slice(0, 200)]))
      required(input, ['full_name', 'email', 'phone_wa'])
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email)) fail(422, 'validasi', 'Email tidak valid.', { email: 'Email tidak valid.' })
      const cv = f.get('cv')
      const head = cv instanceof File ? new TextDecoder().decode(await cv.slice(0, 5).arrayBuffer()) : ''
      if (!(cv instanceof File) || head !== '%PDF-' || cv.size > 10 * 1024 * 1024) fail(422, 'validasi', 'Pilih CV PDF hingga 10 MB.', { cv: 'Harus PDF.' })
      const ctx = { ...c, user: { ...c.user, company_id: String(job.company_id) } } as Ctx
      const key = await storeUpload(ctx, cv, 'cv', { maxMb: 10 })
      const candidateId = crypto.randomUUID()
      await c.env.DB.batch([
        c.env.DB.prepare('INSERT INTO candidates (id, company_id, full_name, phone_wa, email, cv_key, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(candidateId, job.company_id, input.full_name, input.phone_wa, input.email, key, 'Karier', now()),
        c.env.DB.prepare('INSERT INTO applications (id, company_id, job_id, candidate_id, created_at) VALUES (?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), job.company_id, job.id, candidateId, now()),
      ])
      return json({ received: true }, 201)
    },
  },
  {
    method: 'GET', path: '/draft/candidates', roles: ADMIN,
    handler: async (c) => list(c, await Promise.all((await all(c, 'SELECT * FROM candidates WHERE company_id = ? ORDER BY created_at DESC', c.user.company_id))
      .map(async (r) => ({ id: r.id, full_name: r.full_name, phone_wa: r.phone_wa, email: r.email, cv_url: await signedUrl(c, r.cv_key, 3600), source: r.source })))),
  },
  { method: 'GET', path: '/draft/applications', roles: ADMIN, handler: async (c) => list(c, (await all(c, 'SELECT * FROM applications WHERE company_id = ? ORDER BY created_at DESC', c.user.company_id)).map(applicationRow)) },
  {
    method: 'PATCH', path: '/draft/applications/:id', roles: ADMIN,
    async handler(c) {
      await companyRow(c, 'applications', c.params.id, 'Lamaran')
      const data = await body(c)
      if (data.stage !== undefined && !STAGES.includes(String(data.stage))) fail(422, 'validasi', 'Tahap tidak dikenal.')
      await patchColumns(c, 'applications', c.params.id, { ...data, hr_override: data.hr_override === undefined ? undefined : (data.hr_override ? 1 : 0) }, ['stage', 'hr_override'])
      return applicationRow((await first(c, 'SELECT * FROM applications WHERE id = ?', c.params.id))!)
    },
  },
  { method: 'GET', path: '/draft/interviews', roles: ADMIN, handler: async (c) => list(c, (await all(c, 'SELECT * FROM interviews WHERE company_id = ? ORDER BY scheduled_at', c.user.company_id)).map(interviewRow)) },
  {
    method: 'POST', path: '/draft/interviews', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['application_id', 'scheduled_at', 'mode'])
      await companyRow(c, 'applications', String(data.application_id), 'Lamaran')
      if (Number.isNaN(Date.parse(String(data.scheduled_at)))) fail(422, 'validasi', 'Waktu interview tidak valid.', { scheduled_at: 'Format ISO dengan zona waktu.' })
      if (!['online', 'tatap_muka'].includes(String(data.mode))) fail(422, 'validasi', 'Metode online atau tatap_muka.')
      const interviewers = Array.isArray(data.interviewer_ids) ? data.interviewer_ids.map(String) : []
      for (const id of interviewers) await loadEmployee(c, id)
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO interviews (id, company_id, application_id, scheduled_at, interviewer_ids_json, mode, link, feedback) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, data.application_id, data.scheduled_at, JSON.stringify(interviewers), data.mode, data.link || null, data.feedback ?? null)
      await run(c, "UPDATE applications SET stage = 'interview' WHERE id = ? AND stage IN ('baru','screening')", data.application_id)
      await notify(c, await usersOfEmployees(c, interviewers), 'Jadwal interview baru', String(data.scheduled_at), '/admin/rekrutmen')
      return json(interviewRow((await first(c, 'SELECT * FROM interviews WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'PATCH', path: '/draft/interviews/:id', roles: ADMIN,
    async handler(c) {
      await companyRow(c, 'interviews', c.params.id, 'Interview')
      await patchColumns(c, 'interviews', c.params.id, await body(c), ['scheduled_at', 'link', 'feedback'])
      return interviewRow((await first(c, 'SELECT * FROM interviews WHERE id = ?', c.params.id))!)
    },
  },
  // Penawaran kerja: dokumen dibuat dari template, lalu menunggu alur persetujuan "offer" sebelum dikirim.
  { method: 'GET', path: '/draft/offers', roles: ADMIN, handler: async (c) => list(c, await Promise.all((await all(c, 'SELECT * FROM offers WHERE company_id = ? ORDER BY created_at DESC', c.user.company_id)).map((r) => offerRow(c, r)))) },
  {
    method: 'POST', path: '/draft/offers', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['application_id', 'template_id', 'salary', 'start_date'])
      const salary = Number(data.salary)
      if (!Number.isInteger(salary) || salary <= 0) fail(422, 'validasi', 'Gaji harus bilangan bulat rupiah.', { salary: 'Isi gaji.' })
      if (!isDate(data.start_date)) fail(422, 'validasi', 'Tanggal mulai tidak valid.', { start_date: 'Format YYYY-MM-DD.' })
      const app = await first(c, `SELECT a.id, k.full_name, j.title FROM applications a JOIN candidates k ON k.id = a.candidate_id JOIN jobs j ON j.id = a.job_id
        WHERE a.id = ? AND a.company_id = ?`, data.application_id, c.user.company_id) ?? notFound('Lamaran')
      const template = await first(c, "SELECT * FROM templates WHERE id = ? AND company_id = ? AND collection = 'templates'", data.template_id, c.user.company_id) ?? notFound('Template')
      const key = await renderDocument(c, String(template.title), String(template.body),
        { nama: String(app.full_name), jabatan: String(app.title), gaji: rp(salary), tanggal_mulai: String(data.start_date) })
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO offers (id, company_id, application_id, template_id, salary, start_date, document_key, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, app.id, template.id, salary, data.start_date, key, c.user.id, now())
      await openApproval(c, 'offer', id, c.user.employee_id, `Penawaran kerja untuk ${String(app.full_name)} (${String(app.title)}) ${rp(salary)}`, salary)
      return json(await offerRow(c, (await first(c, 'SELECT * FROM offers WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'POST', path: '/draft/offers/:id/send', roles: ADMIN,
    async handler(c) {
      const offer = await companyRow(c, 'offers', c.params.id, 'Penawaran')
      if (offer.sign_status !== 'belum') fail(409, 'sudah_dikirim', 'Penawaran sudah dikirim.')
      const chain = await first(c, "SELECT status FROM approval_chains WHERE request_type = 'offer' AND request_id = ?", offer.id)
      if (chain?.status !== 'disetujui') fail(409, 'belum_disetujui', 'Selesaikan persetujuan penawaran sebelum mengirim.')
      await run(c, "UPDATE offers SET sign_status = 'terkirim' WHERE id = ?", offer.id)
      await run(c, "UPDATE applications SET stage = 'offer' WHERE id = ?", offer.application_id)
      return offerRow(c, { ...offer, sign_status: 'terkirim' })
    },
  },
  // Hasil dari kandidat dicatat manual oleh HR: ditandatangani (kandidat diterima) atau ditolak.
  {
    method: 'PATCH', path: '/draft/offers/:id', roles: ADMIN,
    async handler(c) {
      const offer = await companyRow(c, 'offers', c.params.id, 'Penawaran')
      const status = (await body(c)).sign_status
      if (status !== 'ditandatangani' && status !== 'ditolak') fail(422, 'validasi', 'sign_status harus ditandatangani atau ditolak.')
      if (offer.sign_status !== 'terkirim') fail(409, 'belum_dikirim', 'Kirim penawaran lebih dulu.')
      await run(c, 'UPDATE offers SET sign_status = ? WHERE id = ?', status, offer.id)
      await run(c, 'UPDATE applications SET stage = ? WHERE id = ?', status === 'ditandatangani' ? 'diterima' : 'ditolak', offer.application_id)
      return offerRow(c, { ...offer, sign_status: status })
    },
  },
  // Tanda tangan elektronik sederhana (tidak tersertifikasi): mencatat waktu, IP, dan perangkat penanda tangan.
  {
    method: 'GET', path: '/draft/signatures',
    async handler(c) {
      const scope = scopeOf(c)
      const rows = scope === 'admin'
        ? await all(c, 'SELECT * FROM signature_requests WHERE company_id = ? ORDER BY created_at DESC', c.user.company_id)
        : await all(c, `SELECT r.* FROM signature_requests r JOIN signature_signers s ON s.request_id = r.id WHERE s.employee_id ${scope === 'me' ? '= ?' : 'IN (SELECT id FROM employees WHERE manager_id = ?)'} ORDER BY r.created_at DESC`, c.user.employee_id)
      return list(c, await Promise.all(rows.map((r) => signatureRow(c, r))))
    },
  },
  {
    method: 'POST', path: '/draft/signatures', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['template_id', 'employee_id'])
      const template = await first(c, "SELECT * FROM templates WHERE id = ? AND company_id = ? AND collection = 'templates'", data.template_id, c.user.company_id) ?? notFound('Template')
      const employee = await loadEmployee(c, String(data.employee_id))
      const position = await first(c, 'SELECT name FROM positions WHERE id = ?', employee.position_id)
      const key = await renderDocument(c, String(template.title), String(template.body), { nama: String(employee.full_name), jabatan: String(position?.name ?? '') })
      const id = crypto.randomUUID()
      await c.env.DB.batch([
        c.env.DB.prepare('INSERT INTO signature_requests (id, company_id, template_id, document_key, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, c.user.company_id, template.id, key, now()),
        c.env.DB.prepare('INSERT INTO signature_signers (request_id, employee_id) VALUES (?, ?)').bind(id, employee.id),
      ])
      await notify(c, await usersOfEmployees(c, [String(employee.id)]), 'Dokumen menunggu tanda tangan Anda', String(template.title), '/app/dokumen')
      return json(await signatureRow(c, (await first(c, 'SELECT * FROM signature_requests WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'POST', path: '/draft/signatures/:id/sign',
    async handler(c) {
      const employeeId = ownEmployeeId(c)
      const request = await companyRow(c, 'signature_requests', c.params.id, 'Dokumen')
      const signer = await first(c, "SELECT * FROM signature_signers WHERE request_id = ? AND employee_id = ? AND status = 'menunggu'", request.id, employeeId)
      if (!signer) fail(409, 'tidak_bisa_ditandatangani', 'Dokumen tidak tersedia untuk ditandatangani.')
      const evidence = JSON.stringify({ ip: c.req.headers.get('CF-Connecting-IP'), user_agent: c.req.headers.get('User-Agent'), user_id: c.user.id })
      await run(c, "UPDATE signature_signers SET status = 'ditandatangani', signed_at = ?, evidence = ? WHERE request_id = ? AND employee_id = ?", now(), evidence, request.id, employeeId)
      const waiting = await first(c, "SELECT COUNT(*) n FROM signature_signers WHERE request_id = ? AND status = 'menunggu'", request.id)
      if (Number(waiting?.n) === 0) await run(c, "UPDATE signature_requests SET status = 'ditandatangani' WHERE id = ?", request.id)
      return signatureRow(c, (await first(c, 'SELECT * FROM signature_requests WHERE id = ?', request.id))!)
    },
  },
  // Rekap pajak dari payroll yang sudah dikunci. Berkas CSV diunduh lewat tautan bertanda tangan (berlaku 1 jam).
  {
    method: 'GET', path: '/draft/taxes', roles: ADMIN,
    async handler(c) {
      const runs = await all(c, `SELECT r.id, r.period, (SELECT COUNT(*) FROM payslips s WHERE s.run_id = r.id) n FROM payroll_runs r
        WHERE r.company_id = ? AND r.status IN ('dikunci','dibayar') ORDER BY r.period DESC`, c.user.company_id)
      const rows = []
      for (const r of runs) {
        rows.push({ id: `bupot-${String(r.period)}`, period: r.period, kind: 'bupot_bulanan', status: 'tersedia', employee_count: Number(r.n),
          file_url: await signedUrl(c, `export/${c.user.company_id}/bupot/${String(r.id)}`, 3600) })
      }
      for (const year of [...new Set(runs.map((r) => String(r.period).slice(0, 4)))]) {
        const n = await first(c, "SELECT COUNT(DISTINCT s.employee_id) n FROM payslips s JOIN payroll_runs r ON r.id = s.run_id WHERE r.company_id = ? AND r.status IN ('dikunci','dibayar') AND s.period LIKE ?", c.user.company_id, `${year}-%`)
        rows.push({ id: `a1-${year}`, period: `${year}-12`, kind: 'a1_tahunan', status: runs.some((r) => r.period === `${year}-12`) ? 'tersedia' : 'sementara',
          employee_count: Number(n?.n ?? 0), file_url: await signedUrl(c, `export/${c.user.company_id}/a1/${year}`, 3600) })
      }
      return list(c, rows)
    },
  },
]

/** Berkas rekap pajak, dibuat saat tautan bertanda tangan dibuka. Bukan format impor resmi Coretax. */
export async function exportFile(env: Env, key: string): Promise<Response> {
  const [, companyId, kind, ref] = key.split('/')
  const nik = async (enc: unknown) => enc ? decrypt(String(enc), env.DATA_KEY) : ''
  const lines: unknown[][] = []
  let name = 'rekap.csv'
  if (kind === 'bupot') {
    const runRow = await env.DB.prepare("SELECT period FROM payroll_runs WHERE id = ? AND company_id = ? AND status IN ('dikunci','dibayar')").bind(ref, companyId).first()
    if (!runRow) return new Response('Tidak ditemukan', { status: 404 })
    const period = String(runRow.period)
    name = `rekap-bupot-pph21-${period}.csv`
    lines.push(['Masa pajak', 'Tahun', 'NIK', 'Nama', 'Nomor karyawan', 'Status PTKP', 'Kode objek pajak', 'Penghasilan bruto', 'Dasar tarif', 'PPh 21 dipotong'])
    const slips = (await env.DB.prepare(`SELECT s.tax_gross, s.pph21, s.ter_category, e.full_name, e.employee_no, e.nik_enc, e.ptkp_status FROM payslips s
      JOIN employees e ON e.id = s.employee_id WHERE s.run_id = ? ORDER BY e.full_name`).bind(ref).all()).results
    for (const s of slips) {
      const basis = period.endsWith('-12') ? 'Pasal 17 (masa terakhir)' : s.ter_category ? `TER ${String(s.ter_category)} ${terRate(s.ter_category as TerCategory, Number(s.tax_gross))}%` : 'Dihitung manual'
      lines.push([Number(period.slice(5)), period.slice(0, 4), await nik(s.nik_enc), s.full_name, s.employee_no, s.ptkp_status, '21-100-01', s.tax_gross, basis, s.pph21])
    }
  } else if (kind === 'a1') {
    name = `rekap-a1-${ref}.csv`
    lines.push(['Tahun', 'NIK', 'Nama', 'Nomor karyawan', 'Status PTKP', 'Masa awal', 'Masa akhir', 'Penghasilan bruto', 'Biaya jabatan', 'Iuran JHT+JP', 'Penghasilan neto', 'PTKP', 'PKP', 'PPh 21 terutang setahun', 'PPh 21 sudah dipotong'])
    const slips = (await env.DB.prepare(`SELECT s.employee_id, s.period, s.tax_gross, s.pph21, s.pension_employee, e.full_name, e.employee_no, e.nik_enc, e.ptkp_status
      FROM payslips s JOIN payroll_runs r ON r.id = s.run_id JOIN employees e ON e.id = s.employee_id
      WHERE r.company_id = ? AND r.status IN ('dikunci','dibayar') AND s.period LIKE ? ORDER BY e.full_name, s.period`).bind(companyId, `${ref}-%`).all()).results
    const byEmployee = new Map<string, Row[]>()
    for (const s of slips) byEmployee.set(String(s.employee_id), [...(byEmployee.get(String(s.employee_id)) ?? []), s])
    for (const rows of byEmployee.values()) {
      const e = rows[0]
      const sum = (k: string) => rows.reduce((t, r) => t + Number(r[k]), 0)
      const tax = annualTax({ grossYear: sum('tax_gross'), months: rows.length, pensionYear: sum('pension_employee'), ptkpStatus: String(e.ptkp_status) })
      lines.push([ref, await nik(e.nik_enc), e.full_name, e.employee_no, e.ptkp_status, Number(String(rows[0].period).slice(5)), Number(String(rows.at(-1)!.period).slice(5)),
        sum('tax_gross'), tax.jobCost, sum('pension_employee'), tax.neto, tax.ptkp, tax.pkp, tax.tax, sum('pph21')])
    }
  } else return new Response('Tidak ditemukan', { status: 404 })
  return new Response('﻿' + csv(lines), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' },
  })
}

