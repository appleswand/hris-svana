// Fase 4 · Tata kelola: peran & aturan field, log audit, pusat privasi (UU 27/2022 PDP), SSO, branding, kunci API, webhook, katalog integrasi.
import { encrypt, newToken, sha256Hex } from '../crypto.ts'
import { API_SCOPES, EVENTS, deliver } from '../developer.ts'
import { ADMIN, all, body, fail, first, json, notFound, query, run, textField } from '../http.ts'
import { addDays, jakartaDate } from '../rules/time.ts'
import { adminUsers, notify, now, ownEmployeeId, usersOfEmployees } from '../shared.ts'
import type { Ctx, Role, Route, Row } from '../types.ts'
import { RULE_FIELDS } from './employees.ts'

const ROLES: Role[] = ['admin_hr', 'owner', 'manajer', 'karyawan']
const ACCESS = ['sembunyi', 'tersamar', 'lihat', 'ubah']
const ADMIN_PERMISSIONS = ['employees.read', 'employees.write', 'payroll.read', 'audit.read']
/** Izin efektif peran sistem, sesuai pemeriksaan di kode. Tidak bisa diubah dari layar. */
const SYSTEM_ROLES: Record<Role, { name: string; permissions: string[] }> = {
  admin_hr: { name: 'Admin HR', permissions: ADMIN_PERMISSIONS },
  owner: { name: 'Pemilik', permissions: ADMIN_PERMISSIONS },
  manajer: { name: 'Manajer', permissions: ['employees.read'] },
  karyawan: { name: 'Karyawan', permissions: [] },
}
const PRIVACY_KINDS = ['akses', 'koreksi', 'hapus', 'tarik_persetujuan']
const SEVERITIES = ['rendah', 'sedang', 'tinggi']
/** Usulan awal masa simpan. Hanya dokumen pajak yang punya dasar undang-undang; sisanya usulan yang bisa diubah. */
const RETENTION_DEFAULTS = [
  { data_category: 'Dokumen perpajakan dan payroll', keep_years: 10, basis: 'UU KUP Pasal 28 ayat (11)' },
  { data_category: 'Berkas lamaran kandidat', keep_years: 1, basis: 'usulan' },
  { data_category: 'Foto selfie absensi', keep_years: 1, basis: 'usulan' },
  { data_category: 'Log audit', keep_years: 5, basis: 'usulan' },
]
const INTEGRATIONS = [
  ['bank', 'Bank (berkas transfer)', 'Belum tersambung langsung. Unduh berkas transfer CSV di Penggajian, lalu unggah ke internet banking.'],
  ['akuntansi', 'Software akuntansi', 'Belum tersambung. Ekspor laporan CSV dari menu Laporan.'],
  ['pajak', 'Coretax DJP', 'Belum tersambung. Unduh rekap bukti potong CSV di menu Pajak.'],
  ['bpjs', 'BPJS', 'Belum tersambung. Pakai laporan iuran BPJS di menu Laporan.'],
  ['rekrutmen', 'Portal lowongan', 'Belum tersambung. Bagikan tautan halaman karier /karier.'],
  ['komunikasi', 'Webhook (Slack, Google Chat, dll.)', 'Pakai webhook di menu Pengembang; aplikasi penerima perlu menyesuaikan format pesan.'],
  ['sso', 'Cloudflare Access (Google/Microsoft)', 'Diatur di dasbor Cloudflare Zero Trust, bukan dari aplikasi ini.'],
].map(([id, provider, note]) => ({ id, category: id, provider, status: 'putus', last_sync_at: null, error_message: null, note }))

/** Paginasi di SQL untuk tabel yang bisa besar. per_page bawaan 50, maks. 100. */
async function paged(c: Ctx, sql: string, args: unknown[], fallback = 50) {
  const page = Math.max(1, Number(query(c, 'page')) || 1)
  const perPage = Math.min(100, Math.max(1, Number(query(c, 'per_page')) || fallback))
  const total = Number((await first(c, `SELECT COUNT(*) n FROM (${sql})`, ...args))?.n ?? 0)
  const data = await all(c, `${sql} LIMIT ? OFFSET ?`, ...args, perPage, (page - 1) * perPage)
  return { data, meta: { page, per_page: perPage, total } }
}

async function roleRow(c: Ctx, role: Role) {
  const rules = await all(c, 'SELECT entity, field, access FROM role_field_rules WHERE company_id = ? AND role = ? ORDER BY field', c.user.company_id, role)
  return { id: role, name: SYSTEM_ROLES[role].name, is_system: true, permissions: SYSTEM_ROLES[role].permissions, field_rules: rules }
}

const setting = async (c: Ctx, key: string) => {
  const row = await first(c, 'SELECT value_json FROM settings WHERE company_id = ? AND key = ?', c.user.company_id, key)
  return row ? JSON.parse(String(row.value_json)) as Row : null
}
const saveSetting = (c: Ctx, key: string, value: unknown) => run(c, `INSERT INTO settings (company_id, key, value_json) VALUES (?, ?, ?)
  ON CONFLICT (company_id, key) DO UPDATE SET value_json = excluded.value_json`, c.user.company_id, key, JSON.stringify(value))

const subset = (value: unknown, allowed: string[]) => Array.isArray(value) && value.every((v) => allowed.includes(String(v))) ? [...new Set(value.map(String))] : null

const requestRow = (r: Row) => ({ id: r.id, employee_id: r.employee_id, kind: r.kind, detail: r.detail, status: r.status, due_date: r.due_date, handled_by: r.handled_by ?? null })
const consentRow = (r: Row) => ({ employee_id: r.employee_id, purpose: r.purpose, granted: Number(r.granted) === 1, at: r.at })
const incidentRow = (r: Row) => ({ id: r.id, detected_at: r.detected_at, severity: r.severity, status: r.status, notified_at: r.notified_at ?? null, description: r.description })
const keyRow = (r: Row) => ({ id: r.id, name: r.name, prefix: r.prefix, scopes: JSON.parse(String(r.scopes_json)), created_at: r.created_at, last_used_at: r.last_used_at ?? null })
const hookRow = (r: Row) => ({ id: r.id, url: r.url, events: JSON.parse(String(r.events_json)), active: Number(r.active) === 1, last_status: r.last_status ?? null })

async function retention(c: Ctx) {
  const saved = new Map((await all(c, 'SELECT data_category, keep_years FROM retention_rules WHERE company_id = ?', c.user.company_id))
    .map((r) => [String(r.data_category), Number(r.keep_years)]))
  const rows = RETENTION_DEFAULTS.map((d) => ({ ...d, keep_years: saved.get(d.data_category) ?? d.keep_years }))
  for (const [data_category, keep_years] of saved) if (!rows.some((r) => r.data_category === data_category)) rows.push({ data_category, keep_years, basis: 'diatur organisasi' })
  return rows
}

/** Hanya https ke nama domain publik: tanpa localhost, alamat IP, atau domain internal. */
function hookUrl(raw: unknown) {
  let url: URL | null = null
  try { url = new URL(String(raw)) } catch { /* ditangani di bawah */ }
  const host = url?.hostname.toLowerCase() ?? ''
  if (!url || url.protocol !== 'https:' || url.username || url.password || String(raw).length > 500 || !host.includes('.') ||
    /^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[') || /(^|\.)(localhost|local|internal|lan|home|arpa)$/.test(host)) {
    fail(422, 'validasi', 'URL webhook harus https dengan nama domain publik.', { url: 'Tidak valid.' })
  }
  return url!.toString()
}

export const governanceRoutes: Route[] = [
  // ---------- Peran ----------
  {
    method: 'GET', path: '/role-definitions', roles: ADMIN,
    handler: async (c) => { const data = await Promise.all(ROLES.map((r) => roleRow(c, r))); return { data, meta: { page: 1, per_page: data.length, total: data.length } } },
  },
  {
    method: 'POST', path: '/role-definitions', roles: ADMIN,
    handler: async () => fail(422, 'peran_khusus_belum_didukung',
      'Peran khusus belum didukung: akun hanya bisa memakai Admin HR, Pemilik, Manajer, atau Karyawan. Atur tampilan field pada peran yang ada.'),
  },
  {
    method: 'PUT', path: '/role-definitions/:id', roles: ADMIN,
    async handler(c) {
      const role = c.params.id as Role
      if (!ROLES.includes(role)) notFound('Peran')
      const data = await body(c)
      const fixed = SYSTEM_ROLES[role].permissions
      if (Array.isArray(data.permissions) && (data.permissions.length !== fixed.length || data.permissions.some((p) => !fixed.includes(String(p))))) {
        fail(422, 'izin_tetap', 'Izin peran sistem ditentukan oleh aplikasi dan tidak bisa diubah. Yang bisa diatur adalah tampilan field.')
      }
      const rules = Array.isArray(data.field_rules) ? data.field_rules as Row[] : []
      if (rules.length > 20 || rules.some((r) => r?.entity !== 'employee' || !RULE_FIELDS[String(r.field)] || !ACCESS.includes(String(r.access)))) {
        fail(422, 'validasi', `Aturan field hanya untuk employee: ${Object.keys(RULE_FIELDS).join(', ')}.`, { field_rules: 'Tidak valid.' })
      }
      await c.env.DB.batch([
        c.env.DB.prepare('DELETE FROM role_field_rules WHERE company_id = ? AND role = ?').bind(c.user.company_id, role),
        ...rules.map((r) => c.env.DB.prepare('INSERT OR REPLACE INTO role_field_rules (company_id, role, entity, field, access) VALUES (?, ?, ?, ?, ?)')
          .bind(c.user.company_id, role, 'employee', r.field, r.access)),
      ])
      return roleRow(c, role)
    },
  },

  // ---------- Audit ----------
  {
    method: 'GET', path: '/audit-logs', roles: ADMIN,
    async handler(c) {
      const where = ['company_id = ?']
      const args: unknown[] = [c.user.company_id]
      const add = (sql: string, value: unknown) => { where.push(sql); args.push(value) }
      const q = (k: string) => query(c, k)
      if (q('actor')) add('lower(actor_name) LIKE ?', `%${q('actor')!.toLowerCase()}%`)
      if (q('action')) add('action = ?', q('action'))
      if (q('entity')) add('entity LIKE ?', `%${q('entity')}%`)
      if (q('entity_id') && q('entity_id') !== 'all') add('org_entity_id = ?', q('entity_id'))
      if (q('from')) add('substr(at, 1, 10) >= ?', q('from'))
      if (q('to')) add('substr(at, 1, 10) <= ?', q('to'))
      const result = await paged(c, `SELECT id, at, actor_id, actor_name, action, entity, entity_id, ip, summary FROM audit_logs
        WHERE ${where.join(' AND ')} ORDER BY at DESC, rowid DESC`, args, 100)
      return result
    },
  },

  // ---------- Privasi ----------
  {
    method: 'GET', path: '/privacy', roles: ADMIN,
    async handler(c) {
      const page = async (sql: string, map: (r: Row) => unknown) => { const r = await paged(c, sql, [c.user.company_id]); return { ...r, data: r.data.map(map) } }
      return {
        requests: await page('SELECT * FROM privacy_requests WHERE company_id = ? ORDER BY status = \'ditangani\', due_date, created_at DESC', requestRow),
        consents: await page('SELECT * FROM consents WHERE company_id = ? ORDER BY at DESC', consentRow),
        incidents: await page('SELECT * FROM data_incidents WHERE company_id = ? ORDER BY detected_at DESC', incidentRow),
        retention: await retention(c),
      }
    },
  },
  {
    method: 'GET', path: '/me/privacy',
    async handler(c) {
      const me = ownEmployeeId(c)
      const page = async (sql: string, map: (r: Row) => unknown) => { const r = await paged(c, sql, [me]); return { ...r, data: r.data.map(map) } }
      return {
        requests: await page('SELECT * FROM privacy_requests WHERE employee_id = ? ORDER BY created_at DESC', requestRow),
        consents: await page('SELECT * FROM consents WHERE employee_id = ? ORDER BY at DESC', consentRow),
        incidents: { data: [], meta: { page: 1, per_page: 50, total: 0 } },
        retention: [],
      }
    },
  },
  {
    method: 'POST', path: '/me/privacy/requests',
    async handler(c) {
      const me = ownEmployeeId(c)
      const data = await body(c)
      const kind = String(data.kind)
      if (!PRIVACY_KINDS.includes(kind)) fail(422, 'validasi', 'Pilih akses, koreksi, hapus, atau tarik persetujuan.', { kind: 'Tidak dikenal.' })
      const detail = kind === 'koreksi' ? textField(data, 'detail', 2000, 5) : (typeof data.detail === 'string' ? data.detail.trim().slice(0, 2000) : '')
      // UU 27/2022 PDP: akses, perbaikan, dan penarikan persetujuan paling lambat 3 × 24 jam; dipakai juga sebagai target penghapusan.
      const row = { id: crypto.randomUUID(), employee_id: me, kind, detail, status: 'diajukan', due_date: addDays(jakartaDate(), 3), handled_by: null }
      await run(c, 'INSERT INTO privacy_requests (id, company_id, employee_id, kind, detail, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        row.id, c.user.company_id, me, kind, detail, row.due_date, now())
      await notify(c, await adminUsers(c), 'Permintaan data pribadi baru', `${c.user.full_name}: ${kind}, tenggat ${row.due_date}`, '/admin/privasi')
      return json(row, 201)
    },
  },
  {
    method: 'PATCH', path: '/privacy/requests/:id', roles: ADMIN,
    async handler(c) {
      const row = await first(c, 'SELECT * FROM privacy_requests WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Permintaan')
      const status = String((await body(c)).status ?? 'ditangani')
      if (!['ditangani', 'ditolak'].includes(status)) fail(422, 'validasi', 'Status: ditangani atau ditolak.', { status: 'Tidak dikenal.' })
      await run(c, 'UPDATE privacy_requests SET status = ?, handled_by = ?, handled_at = ? WHERE id = ?', status, c.user.id, now(), row.id)
      if (row.kind === 'tarik_persetujuan' && status === 'ditangani') {
        await run(c, 'INSERT INTO consents (id, company_id, employee_id, purpose, granted, at) VALUES (?, ?, ?, ?, 0, ?)',
          crypto.randomUUID(), c.user.company_id, row.employee_id, String(row.detail) || 'Semua pemrosesan berbasis persetujuan', now())
      }
      await notify(c, await usersOfEmployees(c, [String(row.employee_id)]), 'Permintaan data pribadi diproses', `Permintaan ${String(row.kind)}: ${status}`, '/app/profil')
      return requestRow({ ...row, status, handled_by: c.user.id })
    },
  },
  {
    method: 'PUT', path: '/privacy/retention', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const category = textField(data, 'data_category', 100)
      const years = Number(data.keep_years)
      if (!Number.isInteger(years) || years < 0 || years > 50) fail(422, 'validasi', 'Masa simpan 0–50 tahun.', { keep_years: 'Tidak valid.' })
      await run(c, `INSERT INTO retention_rules (company_id, data_category, keep_years) VALUES (?, ?, ?)
        ON CONFLICT (company_id, data_category) DO UPDATE SET keep_years = excluded.keep_years`, c.user.company_id, category, years)
      return { data_category: category, keep_years: years }
    },
  },
  {
    method: 'POST', path: '/privacy/incidents', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      if (!SEVERITIES.includes(String(data.severity))) fail(422, 'validasi', 'Tingkat: rendah, sedang, atau tinggi.', { severity: 'Tidak dikenal.' })
      const row = { id: crypto.randomUUID(), detected_at: now(), severity: String(data.severity), status: 'tercatat', notified_at: null,
        description: typeof data.description === 'string' ? data.description.trim().slice(0, 2000) : '' }
      await run(c, 'INSERT INTO data_incidents (id, company_id, detected_at, severity, status, description, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
        row.id, c.user.company_id, row.detected_at, row.severity, row.status, row.description, c.user.id)
      return json(row, 201)
    },
  },
  // Tambahan backend (belum ada layarnya): catat status insiden dan waktu pemberitahuan.
  {
    method: 'PATCH', path: '/privacy/incidents/:id', roles: ADMIN,
    async handler(c) {
      const row = await first(c, 'SELECT * FROM data_incidents WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Insiden')
      const data = await body(c)
      const status = typeof data.status === 'string' && data.status.trim() ? data.status.trim().slice(0, 30) : String(row.status)
      const notified = data.notified === true ? row.notified_at ?? now() : row.notified_at ?? null
      await run(c, 'UPDATE data_incidents SET status = ?, notified_at = ? WHERE id = ?', status, notified, row.id)
      return incidentRow({ ...row, status, notified_at: notified })
    },
  },

  // ---------- SSO & branding ----------
  {
    method: 'GET', path: '/sso/settings', roles: ADMIN,
    handler: async (c) => ({ providers: [], two_step_roles: [], ...await setting(c, 'sso'), enforced: false }),
  },
  {
    method: 'PUT', path: '/sso/settings', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const providers = subset(data.providers, ['google', 'microsoft'])
      const roles = subset(data.two_step_roles, ROLES)
      if (!providers || !roles) fail(422, 'validasi', 'Penyedia: google/microsoft. Peran: admin_hr, owner, manajer, karyawan.', { providers: 'Periksa pilihan.' })
      await saveSetting(c, 'sso', { providers, two_step_roles: roles })
      return { providers, two_step_roles: roles, enforced: false }
    },
  },
  {
    method: 'GET', path: '/branding',
    async handler(c) {
      const company = await first(c, 'SELECT name FROM companies WHERE id = ?', c.user.company_id)
      return { logo_url: '/icon-192.png', primary_color: '#2159a2', custom_domain: '', email_sender_name: String(company?.name ?? ''), ...await setting(c, 'branding') }
    },
  },
  {
    method: 'PUT', path: '/branding', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const fields: Record<string, string> = {}
      const logo = String(data.logo_url ?? '')
      if (logo.length > 500 || !/^(https:\/\/[^\s"'<>()]+|\/[\w./-]+)$/.test(logo)) fields.logo_url = 'Pakai URL https:// atau jalur /berkas.png.'
      if (!/^#[0-9a-f]{6}$/i.test(String(data.primary_color ?? ''))) fields.primary_color = 'Format warna #RRGGBB.'
      const domain = String(data.custom_domain ?? '').trim().toLowerCase()
      if (domain && !/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) fields.custom_domain = 'Contoh: hr.svana.id'
      if (Object.keys(fields).length) fail(422, 'validasi', 'Periksa kembali isian branding.', fields)
      const value = { logo_url: logo, primary_color: String(data.primary_color).toLowerCase(), custom_domain: domain, email_sender_name: textField(data, 'email_sender_name', 60) }
      await saveSetting(c, 'branding', value)
      return value
    },
  },

  // ---------- Integrasi ----------
  {
    method: 'GET', path: '/integrations', roles: ADMIN,
    handler: async () => ({ data: INTEGRATIONS, meta: { page: 1, per_page: INTEGRATIONS.length, total: INTEGRATIONS.length } }),
  },
  {
    method: 'PATCH', path: '/integrations/:id', roles: ADMIN,
    async handler(c) {
      const integration = INTEGRATIONS.find((i) => i.id === c.params.id) ?? notFound('Integrasi')
      if ((await body(c)).active === true) fail(409, 'integrasi_belum_tersedia', `${integration.provider}: ${integration.note}`)
      return integration
    },
  },

  // ---------- Pengembang ----------
  {
    method: 'GET', path: '/developer', roles: ADMIN,
    async handler(c) {
      return {
        keys: (await all(c, 'SELECT * FROM api_keys WHERE company_id = ? AND revoked_at IS NULL ORDER BY created_at DESC', c.user.company_id)).map(keyRow),
        hooks: (await all(c, 'SELECT * FROM webhooks WHERE company_id = ? ORDER BY created_at DESC', c.user.company_id)).map(hookRow),
      }
    },
  },
  {
    method: 'POST', path: '/developer/keys', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const name = textField(data, 'name', 60)
      const scopes = subset(data.scopes, Object.keys(API_SCOPES))
      if (!scopes?.length) fail(422, 'validasi', `Pilih scope: ${Object.keys(API_SCOPES).join(', ')}.`, { scopes: 'Pilih minimal satu.' })
      const secret = 'sv_' + newToken().slice(5)
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO api_keys (id, company_id, name, prefix, key_hash, scopes_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, name, secret.slice(0, 10), await sha256Hex(secret), JSON.stringify(scopes), c.user.id, now())
      return json({ secret, key: keyRow((await first(c, 'SELECT * FROM api_keys WHERE id = ?', id))!) }, 201)
    },
  },
  {
    method: 'DELETE', path: '/developer/keys/:id', roles: ADMIN,
    async handler(c) {
      const row = await first(c, 'SELECT id FROM api_keys WHERE id = ? AND company_id = ? AND revoked_at IS NULL', c.params.id, c.user.company_id) ?? notFound('Kunci')
      await run(c, 'UPDATE api_keys SET revoked_at = ? WHERE id = ?', now(), row.id)
      return { id: row.id, status: 'dicabut' }
    },
  },
  {
    method: 'POST', path: '/developer/webhooks', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const url = hookUrl(data.url)
      const events = subset(data.events, EVENTS)
      if (!events?.length) fail(422, 'validasi', `Pilih peristiwa: ${EVENTS.join(', ')}.`, { events: 'Pilih minimal satu.' })
      const secret = newToken().slice(5)
      const id = crypto.randomUUID()
      await run(c, 'INSERT INTO webhooks (id, company_id, url, events_json, secret_enc, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        id, c.user.company_id, url, JSON.stringify(events), await encrypt(secret, c.env.DATA_KEY), now())
      // Rahasia hanya ditampilkan sekali; penerima memakainya untuk memeriksa header X-Svana-Signature.
      return json({ ...hookRow((await first(c, 'SELECT * FROM webhooks WHERE id = ?', id))!), secret }, 201)
    },
  },
  {
    method: 'PATCH', path: '/developer/webhooks/:id', roles: ADMIN,
    async handler(c) {
      const row = await first(c, 'SELECT * FROM webhooks WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Webhook')
      const active = (await body(c)).active === true ? 1 : 0
      await run(c, 'UPDATE webhooks SET active = ? WHERE id = ?', active, row.id)
      return hookRow({ ...row, active })
    },
  },
  {
    method: 'POST', path: '/developer/webhooks/:id/test', roles: ADMIN,
    async handler(c) {
      const row = await first(c, 'SELECT * FROM webhooks WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Webhook')
      const status = await deliver(c, row, 'test', { message: 'Uji webhook HRIS Svana' })
      return hookRow({ ...row, last_status: status })
    },
  },
  // Cadangan harian terbaru (dibuat Cron Trigger). Hanya Pemilik; isinya seluruh data, kolom sensitif tetap terenkripsi.
  {
    method: 'GET', path: '/backups/latest', roles: ['owner'],
    async handler(c) {
      for (let back = 0; back < 7; back++) {
        const date = addDays(jakartaDate(), -back)
        const object = await c.env.FILES.get(`backups/${date}.json`)
        if (object) return new Response(object.body, { headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="cadangan-hris-${date}.json"`, 'Cache-Control': 'no-store' } })
      }
      fail(404, 'belum_ada_cadangan', 'Belum ada cadangan 7 hari terakhir. Pastikan jadwal harian aktif (jalankan scripts/pasang.sh).')
    },
  },
]
