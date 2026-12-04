import type { Ctx, Role, Row } from './types.ts'

export class HttpError extends Error {
  status: number
  code: string
  fields?: Record<string, string | string[]>
  constructor(status: number, code: string, message: string, fields?: Record<string, string | string[]>) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

export const fail = (status: number, code: string, message: string, fields?: Record<string, string | string[]>): never => {
  throw new HttpError(status, code, message, fields)
}
export const notFound = (what: string): never => fail(404, 'tidak_ditemukan', `${what} tidak ditemukan.`)

export const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } })

/** Daftar: tanpa ?page semua baris dikirim (maks. 2000); dengan ?page dipotong per halaman. */
export function list<T>(c: Ctx, rows: T[]) {
  const page = Number(c.url.searchParams.get('page') || 0)
  const perPage = Math.min(100, Number(c.url.searchParams.get('per_page') || 25))
  if (!page) return { data: rows.slice(0, 2000), meta: { page: 1, per_page: rows.length, total: rows.length } }
  return { data: rows.slice((page - 1) * perPage, page * perPage), meta: { page, per_page: perPage, total: rows.length } }
}

// Akses database
export const all = async <T = Row>(c: Ctx, sql: string, ...args: unknown[]) =>
  (await c.env.DB.prepare(sql).bind(...args).all<T>()).results
export const first = <T = Row>(c: Ctx, sql: string, ...args: unknown[]) => c.env.DB.prepare(sql).bind(...args).first<T>()
export const run = (c: Ctx, sql: string, ...args: unknown[]) => c.env.DB.prepare(sql).bind(...args).run()
export const stmt = (c: Ctx, sql: string, ...args: unknown[]) => c.env.DB.prepare(sql).bind(...args)

// Input
export async function body(c: Ctx): Promise<Row> {
  if (!c.req.headers.get('content-type')?.includes('application/json')) return {}
  const data = await c.req.json().catch(() => fail(400, 'json_tidak_valid', 'Isi permintaan bukan JSON yang valid.'))
  return data && typeof data === 'object' && !Array.isArray(data) ? data as Row : fail(400, 'json_tidak_valid', 'Isi permintaan harus objek JSON.')
}

export const form = (c: Ctx) => c.req.formData().catch(() => fail(400, 'form_tidak_valid', 'Isi permintaan harus multipart/form-data.'))
export const query = (c: Ctx, key: string) => c.url.searchParams.get(key) || undefined

export function required(data: Row, keys: string[]) {
  const fields: Record<string, string> = {}
  for (const key of keys) if (data[key] === undefined || data[key] === null || data[key] === '') fields[key] = 'Wajib diisi.'
  if (Object.keys(fields).length) fail(422, 'validasi', 'Periksa kembali isian Anda.', fields)
}

/** Teks wajib dengan batas panjang; error per-field memakai envelope Fase 1. */
export function textField(data: Row, key: string, max: number, min = 1) {
  const value = typeof data[key] === 'string' ? (data[key] as string).trim() : ''
  if (value.length < min) fail(422, 'validasi', 'Periksa kembali isian Anda.', { [key]: min > 1 ? `Minimal ${min} karakter.` : 'Wajib diisi.' })
  if (value.length > max) fail(422, 'validasi', 'Periksa kembali isian Anda.', { [key]: `Maksimal ${max} karakter.` })
  return value
}

export const ADMIN: Role[] = ['admin_hr', 'owner']
export const isAdmin = (c: Ctx) => ADMIN.includes(c.user.role)
export const bool = (value: unknown) => value === 1 || value === true || value === '1' || value === 'true'
