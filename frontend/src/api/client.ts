import type { ApiErrorBody, List } from '../types'

export const useMock = import.meta.env.VITE_USE_MOCK !== 'false'

export class ApiError extends Error {
  constructor(readonly details: ApiErrorBody['error']) {
    super(details.message)
  }
}

export async function request<T>(path: string, method = 'GET', body?: object, idempotencyKey?: string): Promise<T> {
  const token = localStorage.getItem('hris_token')
  const headers = new Headers({ Accept: 'application/json' })
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey)
  const multipart = body instanceof FormData
  if (body && !multipart) headers.set('Content-Type', 'application/json')
  const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
  const response = await fetch(`${base}/api/v1${path}`, {
    method, headers, body: multipart ? body : body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    const data = await response.json().catch(() => undefined) as ApiErrorBody | undefined
    throw new ApiError(data?.error ?? { code: String(response.status), message: 'Permintaan gagal. Silakan coba lagi.' })
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}

export async function download(path: string, filename: string) {
  const token = localStorage.getItem('hris_token')
  const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
  const response = await fetch(`${base}/api/v1${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!response.ok) throw new Error('Berkas belum tersedia.')
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function list<T>(data: T[], page = 1, per_page = 25): List<T> {
  return { data: data.slice((page - 1) * per_page, page * per_page), meta: { page, per_page, total: data.length } }
}

export function params(fields: Record<string, string | number | undefined>) {
  const query = new URLSearchParams()
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined && value !== '') query.set(key, String(value))
  })
  return query.size ? `?${query}` : ''
}

export function endpoint<T>(path: string, mock: () => T | Promise<T>, method?: string, body?: object, idempotencyKey?: string): Promise<T> {
  return useMock ? Promise.resolve().then(mock) : request<T>(path, method, body, idempotencyKey)
}

export async function collectPages<T>(path: string, mockRows: () => T[], filters:Record<string,string|number|undefined>={}): Promise<T[]> {
  const rows: T[] = []
  for (let page = 1; ; page++) {
    const result = await endpoint<List<T>>(path + params({ ...filters,page }), () => list(mockRows(), page))
    rows.push(...result.data)
    if (!result.data.length || rows.length >= result.meta.total) return rows
  }
}
