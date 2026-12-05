// Data karyawan, impor Excel, foto, data gaji per karyawan, kontrak.
import { encrypt, mask } from '../crypto.ts'
import { emit } from '../developer.ts'
import { ADMIN, all, body, fail, first, form, isAdmin, json, list, query, required, run, stmt } from '../http.ts'
import { contractWarning, daysBetween, isDate, jakartaDate } from '../rules/time.ts'
import { parsePtkp } from '../rules/tax.ts'
import { excelDate, readFirstSheet } from '../rules/xlsx.ts'
import { employeeScope, loadEmployee, notify, now, signedUrl, storeUpload, usersOfEmployees } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'
import { assertSeats } from './saas.ts'

const STATUSES = ['aktif', 'cuti', 'resign', 'phk']
const TYPES = ['PKWTT', 'PKWT', 'harian', 'magang', 'relawan']
const PLAIN = ['employee_no', 'full_name', 'email', 'phone_wa', 'gender', 'birth_date', 'join_date', 'status', 'employment_type',
  'org_unit_id', 'position_id', 'work_location_id', 'ptkp_status', 'manager_id', 'bank_name', 'entity_id', 'project_id']
const SECRET = ['nik', 'npwp', 'bank_account']
export const IMPORT_COLUMNS = ['employee_no', 'full_name', 'email', 'phone_wa', 'gender', 'birth_date', 'join_date', 'status',
  'employment_type', 'org_unit_id', 'position_id', 'work_location_id', 'ptkp_status']

/** Field yang bisa diatur per peran (Peran dan izin) → kunci di respons Employee. */
export const RULE_FIELDS: Record<string, string[]> = {
  email: ['email'], phone_wa: ['phone_wa'], bank_account: ['bank_name', 'bank_account_masked'], nik: ['nik_masked'], npwp: ['npwp_masked'],
}
const NULLABLE = new Set(['email', 'bank_name', 'bank_account_masked', 'npwp_masked'])
const rulesCache = new WeakMap<Ctx, Promise<[string, string][]>>()

function fieldRules(c: Ctx) {
  let rules = rulesCache.get(c)
  if (!rules) {
    rules = all(c, "SELECT field, access FROM role_field_rules WHERE company_id = ? AND role = ? AND entity = 'employee'", c.user.company_id, c.user.role)
      .then((rows) => rows.map((r) => [String(r.field), String(r.access)] as [string, string]))
    rulesCache.set(c, rules)
  }
  return rules
}

const blur = (value: unknown) => typeof value !== 'string' || !value || value.includes('*') ? value
  : value.includes('@') ? value[0] + '***' + value.slice(value.indexOf('@')) : mask(value)

export async function employeeRow(c: Ctx, row: Row) {
  const out: Row = {
    entity_id: row.entity_id ?? row.company_id,
    id: row.id, employee_no: row.employee_no, full_name: row.full_name, photo_url: await signedUrl(c, row.photo_key),
    email: row.email ?? null, phone_wa: row.phone_wa, nik_masked: row.nik_masked, npwp_masked: row.npwp_masked ?? null,
    gender: row.gender, birth_date: row.birth_date, join_date: row.join_date, status: row.status, employment_type: row.employment_type,
    org_unit_id: row.org_unit_id, position_id: row.position_id, manager_id: row.manager_id ?? null, work_location_id: row.work_location_id,
    ptkp_status: row.ptkp_status, bank_name: row.bank_name ?? null, bank_account_masked: row.bank_account_masked ?? null,
  }
  // Data milik sendiri selalu utuh (hak akses subjek data); selain itu ikuti aturan field peran.
  if (row.id === c.user.employee_id) return out
  for (const [field, access] of await fieldRules(c)) {
    for (const key of RULE_FIELDS[field] ?? []) {
      if (access === 'sembunyi') out[key] = NULLABLE.has(key) ? null : ''
      else if (access === 'tersamar' && key !== 'bank_name') out[key] = blur(out[key])
    }
  }
  return out
}

/** Periksa isian karyawan. Mengembalikan pesan per kolom; kosong berarti valid. */
async function validate(c: Ctx, data: Row, partial: boolean, selfId?: string) {
  const issues: Record<string, string> = {}
  const need = partial ? [] : ['employee_no', 'full_name', 'gender', 'birth_date', 'join_date', 'employment_type', 'org_unit_id', 'position_id', 'work_location_id']
  for (const key of need) if (data[key] === undefined || data[key] === null || data[key] === '') issues[key] = 'Wajib diisi.'
  const has = (key: string) => data[key] !== undefined && data[key] !== null && data[key] !== ''
  if (has('gender') && !['L', 'P'].includes(String(data.gender))) issues.gender = 'Isi L atau P.'
  for (const key of ['birth_date', 'join_date']) if (has(key) && !isDate(data[key])) issues[key] = 'Format tanggal YYYY-MM-DD.'
  if (has('status') && !STATUSES.includes(String(data.status))) issues.status = `Pilih salah satu: ${STATUSES.join(', ')}.`
  if (has('employment_type') && !TYPES.includes(String(data.employment_type))) issues.employment_type = `Pilih salah satu: ${TYPES.join(', ')}.`
  if (has('ptkp_status') && !parsePtkp(String(data.ptkp_status))) issues.ptkp_status = 'Format TK/0 sampai K/3.'
  if (has('email') && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(data.email))) issues.email = 'Email tidak valid.'
  if (has('nik') && !/^\d{16}$/.test(String(data.nik))) issues.nik = 'NIK harus 16 digit angka.'
  const company = c.user.company_id
  if (has('org_unit_id') && !await first(c, 'SELECT id FROM org_units WHERE id = ? AND company_id = ?', data.org_unit_id, company)) issues.org_unit_id = 'Unit kerja tidak ditemukan.'
  if (has('position_id')) {
    const position = await first(c, 'SELECT org_unit_id FROM positions WHERE id = ? AND company_id = ?', data.position_id, company)
    if (!position) issues.position_id = 'Jabatan tidak ditemukan.'
    else if (has('org_unit_id') && position.org_unit_id !== data.org_unit_id) issues.position_id = 'Jabatan tidak sesuai unit kerja.'
  }
  if (has('work_location_id') && !await first(c, 'SELECT id FROM work_locations WHERE id = ? AND company_id = ?', data.work_location_id, company)) issues.work_location_id = 'Lokasi kerja tidak ditemukan.'
  if (has('manager_id') && (data.manager_id === selfId || !await first(c, 'SELECT id FROM employees WHERE id = ? AND company_id = ?', data.manager_id, company))) issues.manager_id = 'Atasan tidak valid.'
  if (has('entity_id') && !await first(c, 'SELECT id FROM entities WHERE id = ? AND company_id = ?', data.entity_id, company)) issues.entity_id = 'Entitas tidak ditemukan.'
  if (has('project_id') && !await first(c, 'SELECT id FROM projects WHERE id = ? AND company_id = ?', data.project_id, company)) issues.project_id = 'Proyek/program tidak ditemukan.'
  if (has('employee_no') && await first(c, 'SELECT id FROM employees WHERE company_id = ? AND employee_no = ? AND id IS NOT ?', company, data.employee_no, selfId ?? null)) issues.employee_no = 'Nomor karyawan sudah dipakai.'
  return issues
}

/** Nilai kolom untuk INSERT/UPDATE, termasuk enkripsi NIK/NPWP/rekening. */
async function columns(c: Ctx, data: Row) {
  const out: Row = {}
  for (const key of PLAIN) if (data[key] !== undefined) out[key] = data[key] === '' ? null : data[key]
  for (const key of SECRET) {
    const value = data[key]
    if (typeof value !== 'string' || !value.trim()) continue
    out[`${key}_enc`] = await encrypt(value.trim(), c.env.DATA_KEY)
    out[`${key}_masked`] = mask(value)
  }
  return out
}

async function insertEmployee(c: Ctx, data: Row) {
  const id = crypto.randomUUID()
  const values = { id, company_id: c.user.company_id, entity_id: c.user.company_id, created_at: now(), status: 'aktif', ptkp_status: 'TK/0', phone_wa: '', nik_masked: '', ...await columns(c, data) }
  const keys = Object.keys(values)
  return { id, statement: stmt(c, `INSERT INTO employees (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...Object.values(values)) }
}

export async function contractRow(row: Row, today = jakartaDate()) {
  const end = row.end_date as string | null
  return {
    id: row.id, employee_id: row.employee_id, type: row.type, start_date: row.start_date, end_date: end,
    extension_no: Number(row.extension_no), days_to_end: end ? daysBetween(today, end) : null,
    warning: contractWarning({ type: String(row.type), start_date: String(row.start_date), end_date: end, extension_no: Number(row.extension_no) }, today),
  }
}

export const employeeRoutes: Route[] = [
  {
    method: 'GET', path: '/employees',
    async handler(c) {
      const scope = employeeScope(c)
      const search = query(c, 'search')
      const entity = query(c, 'entity_id') === 'all' ? null : query(c, 'entity_id') ?? null
      const rows = await all(c, `SELECT e.* FROM employees e WHERE e.company_id = ? AND ${scope.sql}
        AND (? IS NULL OR e.org_unit_id = ?) AND (? IS NULL OR e.status = ?) AND (? IS NULL OR e.employment_type = ?)
        AND (? IS NULL OR COALESCE(e.entity_id, e.company_id) = ?)
        AND (? IS NULL OR lower(e.full_name || ' ' || e.employee_no) LIKE ?) ORDER BY e.full_name`,
        c.user.company_id, ...scope.args, query(c, 'org_unit_id') ?? null, query(c, 'org_unit_id') ?? null,
        query(c, 'status') ?? null, query(c, 'status') ?? null, query(c, 'employment_type') ?? null, query(c, 'employment_type') ?? null,
        entity, entity, search ?? null, `%${(search ?? '').toLowerCase()}%`)
      const page = list(c, rows)
      return { ...page, data: await Promise.all(page.data.map((row) => employeeRow(c, row))) }
    },
  },
  { method: 'GET', path: '/employees/:id', handler: async (c) => employeeRow(c, await loadEmployee(c, c.params.id)) },
  {
    method: 'POST', path: '/employees', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const issues = await validate(c, data, false)
      if (Object.keys(issues).length) fail(422, 'validasi', 'Periksa kembali isian karyawan.', issues)
      await assertSeats(c, 1)
      const { id, statement } = await insertEmployee(c, data)
      await statement.run()
      return json(await employeeRow(c, (await first(c, 'SELECT * FROM employees WHERE id = ?', id))!), 201)
    },
  },
  {
    method: 'PATCH', path: '/employees/:id', roles: ADMIN,
    async handler(c) {
      const current = await loadEmployee(c, c.params.id)
      const data = await body(c)
      const issues = await validate(c, { org_unit_id: current.org_unit_id, ...data }, true, c.params.id)
      if (Object.keys(issues).length) fail(422, 'validasi', 'Periksa kembali isian karyawan.', issues)
      const values = await columns(c, data)
      const keys = Object.keys(values)
      if (keys.length) await run(c, `UPDATE employees SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...Object.values(values), c.params.id)
      if (keys.length) await emit(c, 'employee.updated', { employee_id: c.params.id })
      // Rekening gaji diubah: dicatat untuk pemeriksa payroll dan diberitahukan ke karyawannya (cegah pengalihan gaji).
      if (data.bank_account !== undefined || data.bank_name !== undefined) {
        await run(c, 'UPDATE employees SET bank_changed_at = ? WHERE id = ?', now(), c.params.id)
        await notify(c, await usersOfEmployees(c, [c.params.id]), 'Rekening gaji Anda diubah', `Diubah oleh ${c.user.full_name}. Bila Anda tidak memintanya, segera hubungi Pemilik.`, '/app/profil')
      }
      return employeeRow(c, (await first(c, 'SELECT * FROM employees WHERE id = ?', c.params.id))!)
    },
  },
  {
    method: 'POST', path: '/employees/:id/photo',
    async handler(c) {
      const employee = await loadEmployee(c, c.params.id)
      if (!isAdmin(c) && employee.id !== c.user.employee_id) fail(403, 'dilarang', 'Anda hanya bisa mengganti foto sendiri.')
      const key = await storeUpload(c, (await form(c)).get('photo'), 'photos', { image: true })
      if (!key) fail(422, 'validasi', 'Pilih foto.', { photo: 'Wajib diisi.' })
      await run(c, 'UPDATE employees SET photo_key = ? WHERE id = ?', key, employee.id)
      return employeeRow(c, { ...employee, photo_key: key })
    },
  },
  // Impor Excel: baris pertama = nama kolom (IMPORT_COLUMNS, boleh tambah nik, npwp, bank_name, bank_account, manager_id).
  // Semua baris harus valid; bila ada yang salah, tidak ada yang disimpan.
  {
    method: 'POST', path: '/employees/import', roles: ADMIN,
    async handler(c) {
      const file = (await form(c)).get('file')
      if (!(file instanceof File) || !/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) fail(422, 'validasi', 'Pilih berkas .xlsx maksimal 5 MB.', { file: 'Berkas tidak valid.' })
      const rows = (await readFirstSheet(await (file as File).arrayBuffer()).catch((e: Error) => fail(422, 'xlsx_tidak_valid', e.message)))
        .filter((r) => r.some((cell) => cell !== ''))
      if (rows.length < 2) fail(422, 'xlsx_kosong', 'Lembar Excel tidak berisi data.')
      const headers = rows[0].map((h) => h.trim())
      const missing = IMPORT_COLUMNS.filter((k) => !headers.includes(k))
      if (missing.length) fail(422, 'kolom_kurang', `Kolom wajib tidak ditemukan: ${missing.join(', ')}.`)
      const errors: Record<string, string[]> = {}
      const statements = []
      const seen = new Set<string>()
      for (const [index, cells] of rows.slice(1).entries()) {
        const data: Row = Object.fromEntries(headers.map((h, i) => [h, ['birth_date', 'join_date'].includes(h) ? excelDate(cells[i] ?? '') : cells[i] ?? '']))
        const issues = Object.entries(await validate(c, data, false)).map(([k, v]) => `${k}: ${v}`)
        if (seen.has(String(data.employee_no))) issues.push('employee_no: Nomor karyawan ganda di berkas.')
        seen.add(String(data.employee_no))
        if (issues.length) errors[`baris ${index + 2}`] = issues
        else statements.push((await insertEmployee(c, data)).statement)
      }
      if (Object.keys(errors).length) fail(422, 'impor_tidak_valid', `${Object.keys(errors).length} baris perlu diperbaiki. Tidak ada data yang disimpan.`, errors)
      await assertSeats(c, statements.length)
      await c.env.DB.batch(statements)
      return { imported: statements.length }
    },
  },
  // Data gaji tetap per karyawan (gaji pokok, tunjangan, potongan rutin). Komponen mesin (BPJS, PPh 21) tidak bisa diisi.
  {
    method: 'GET', path: '/employees/:id/pay-items', roles: ADMIN,
    async handler(c) {
      await loadEmployee(c, c.params.id)
      return list(c, await all(c, `SELECT p.id component_id, p.code, p.name, p.kind, i.amount FROM employee_pay_items i
        JOIN pay_components p ON p.id = i.component_id WHERE i.employee_id = ? ORDER BY p.kind DESC, p.name`, c.params.id))
    },
  },
  {
    method: 'PUT', path: '/employees/:id/pay-items', roles: ADMIN,
    async handler(c) {
      await loadEmployee(c, c.params.id)
      const data = await body(c)
      const items = Array.isArray(data.items) ? data.items as Row[] : fail(422, 'validasi', 'Kirim { items: [{ component_id, amount }] }.')
      const allowed = new Set((await all(c, 'SELECT id FROM pay_components WHERE company_id = ? AND system = 0', c.user.company_id)).map((r) => r.id))
      for (const item of items) {
        if (!allowed.has(item.component_id)) fail(422, 'validasi', `Komponen ${String(item.component_id)} tidak ada atau dihitung otomatis.`)
        if (!Number.isInteger(item.amount) || Number(item.amount) < 0) fail(422, 'validasi', 'Jumlah harus bilangan bulat rupiah ≥ 0.')
      }
      await c.env.DB.batch([
        stmt(c, 'DELETE FROM employee_pay_items WHERE employee_id = ?', c.params.id),
        stmt(c, 'UPDATE employees SET pay_changed_at = ? WHERE id = ?', now(), c.params.id),
        ...items.filter((i) => Number(i.amount) > 0).map((i) => stmt(c, 'INSERT INTO employee_pay_items (employee_id, component_id, amount) VALUES (?, ?, ?)', c.params.id, i.component_id, i.amount)),
      ])
      return { saved: items.length }
    },
  },
  {
    method: 'GET', path: '/contracts',
    async handler(c) {
      const scope = employeeScope(c)
      const within = query(c, 'expiring_within_days')
      const rows = await all(c, `SELECT k.* FROM contracts k JOIN employees e ON e.id = k.employee_id WHERE k.company_id = ? AND ${scope.sql}
        AND (? IS NULL OR k.employee_id = ?) ORDER BY k.end_date IS NULL, k.end_date`,
        c.user.company_id, ...scope.args, query(c, 'employee_id') ?? null, query(c, 'employee_id') ?? null)
      const today = jakartaDate()
      const out = await Promise.all(rows.map((r) => contractRow(r, today)))
      return list(c, within === undefined ? out : out.filter((k) => k.days_to_end !== null && k.days_to_end <= Number(within)))
    },
  },
  {
    method: 'POST', path: '/contracts', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      required(data, ['employee_id', 'type', 'start_date'])
      await loadEmployee(c, String(data.employee_id))
      if (!['PKWT', 'PKWTT'].includes(String(data.type))) fail(422, 'validasi', 'Jenis kontrak PKWT atau PKWTT.', { type: 'Pilih PKWT atau PKWTT.' })
      if (!isDate(data.start_date) || (data.end_date && !isDate(data.end_date))) fail(422, 'validasi', 'Format tanggal YYYY-MM-DD.')
      if (data.type === 'PKWT' && !data.end_date) fail(422, 'validasi', 'PKWT wajib punya tanggal berakhir.', { end_date: 'Wajib diisi untuk PKWT.' })
      const previous = Number((await first(c, "SELECT COUNT(*) n FROM contracts WHERE employee_id = ? AND type = 'PKWT'", data.employee_id))?.n ?? 0)
      const extension = data.type === 'PKWT' ? Number(data.extension_no ?? previous) : 0
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO contracts (id, company_id, employee_id, type, start_date, end_date, extension_no) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, data.employee_id, data.type, data.start_date, data.end_date ?? null, extension)
      return json(await contractRow((await first(c, 'SELECT * FROM contracts WHERE id = ?', id))!), 201)
    },
  },
]
