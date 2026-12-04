// Pengganti D1 (node:sqlite) dan R2 (memori) agar Worker bisa diuji penuh tanpa Cloudflare.
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { D1Database, D1PreparedStatement, Env, R2Bucket } from '../src/types.ts'

type SqlValue = string | number | null | bigint | Uint8Array

export function memoryD1(): D1Database {
  const db = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(file, dir), 'utf8'))
  const toSql = (v: unknown): SqlValue => v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v as SqlValue
  const make = (sql: string, args: SqlValue[] = []): D1PreparedStatement => ({
    bind: (...values: unknown[]) => make(sql, values.map(toSql)),
    first: async <T>() => (db.prepare(sql).get(...args) ?? null) as T | null,
    all: async <T>() => ({ results: db.prepare(sql).all(...args) as T[], meta: { changes: 0 } }),
    run: async () => ({ results: [], meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  })
  return {
    prepare: (sql) => make(sql),
    async batch(statements) {
      db.exec('BEGIN')
      try {
        const out = []
        for (const s of statements) out.push(await s.run())
        db.exec('COMMIT')
        return out
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}

export function memoryR2(): R2Bucket & { keys(): string[] } {
  const store = new Map<string, { data: ArrayBuffer; type?: string }>()
  return {
    async put(key, value, options) { store.set(key, { data: value, type: options?.httpMetadata?.contentType }) },
    async get(key) {
      const item = store.get(key)
      return item ? { body: new Blob([item.data]).stream(), httpMetadata: { contentType: item.type } } : null
    },
    async delete(key) { store.delete(key) },
    keys: () => [...store.keys()],
  }
}

export const testEnv = (): Env => ({
  DB: memoryD1(), FILES: memoryR2(), ALLOWED_ORIGINS: 'http://localhost:5173',
  DATA_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(7))), SIGNING_KEY: 'uji-tanda-tangan', SETUP_TOKEN: 'setup-rahasia',
})

// Penulis XLSX kecil untuk uji impor: ZIP dengan entri terkompresi deflate.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

async function zip(files: Record<string, string>) {
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const raw = new TextEncoder().encode(text)
    const deflated = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
    const nameBytes = new TextEncoder().encode(name)
    const header = new DataView(new ArrayBuffer(30))
    header.setUint32(0, 0x04034b50, true); header.setUint16(4, 20, true); header.setUint16(8, 8, true)
    header.setUint32(14, crc32(raw), true); header.setUint32(18, deflated.length, true); header.setUint32(22, raw.length, true)
    header.setUint16(26, nameBytes.length, true)
    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true); entry.setUint16(10, 8, true)
    entry.setUint32(16, crc32(raw), true); entry.setUint32(20, deflated.length, true); entry.setUint32(24, raw.length, true)
    entry.setUint16(28, nameBytes.length, true); entry.setUint32(42, offset, true)
    parts.push(new Uint8Array(header.buffer), nameBytes, deflated)
    central.push(new Uint8Array(entry.buffer), nameBytes)
    offset += 30 + nameBytes.length + deflated.length
  }
  const size = central.reduce((s, p) => s + p.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true)
  end.setUint32(12, size, true); end.setUint32(16, offset, true)
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[])
}

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const colName = (i: number) => String.fromCharCode(65 + i)

/** rows berisi teks; angka murni ditulis sebagai sel angka (meniru tanggal seri Excel). */
export async function makeXlsx(rows: string[][]) {
  const strings: string[] = []
  const sheetRows = rows.map((row, r) => `<row r="${r + 1}">${row.map((value, c) => {
    const ref = `${colName(c)}${r + 1}`
    if (/^\d+$/.test(value) && value.length < 6) return `<c r="${ref}"><v>${value}</v></c>`
    strings.push(value)
    return `<c r="${ref}" t="s"><v>${strings.length - 1}</v></c>`
  }).join('')}</row>`).join('')
  return zip({
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/sharedStrings.xml': `<sst>${strings.map((s) => `<si><t xml:space="preserve">${escapeXml(s)}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheetRows}</sheetData></worksheet>`,
  })
}

// Klien uji: memanggil Worker langsung dan mengurai JSON.
export type Data = Record<string, any>
export function client(worker: { fetch(req: Request, env: Env): Promise<Response> }, env: Env) {
  return async function call(method: string, path: string, opts: { token?: string; json?: unknown; form?: FormData; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...opts.headers }
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`
    if (opts.json !== undefined) headers['Content-Type'] = 'application/json'
    const res = await worker.fetch(new Request('https://api.test/api/v1' + path, {
      method, headers, body: opts.form ?? (opts.json !== undefined ? JSON.stringify(opts.json) : undefined),
    }), env)
    const text = await res.text()
    let data: Data = {}
    try { data = JSON.parse(text) } catch { data = { text } }
    return { status: res.status, data, res }
  }
}

export const formOf = (fields: Record<string, string | Blob>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.append(k, v)
  return f
}
