// Tipe minimal Cloudflare (D1, R2) agar tidak butuh paket @cloudflare/workers-types.
export interface D1Result<T = Row> { results: T[]; meta: { changes: number } }
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = Row>(): Promise<T | null>
  all<T = Row>(): Promise<D1Result<T>>
  run(): Promise<D1Result>
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>
}
export interface R2Object { body: ReadableStream; httpMetadata?: { contentType?: string } }
export interface R2Bucket {
  put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>
  get(key: string): Promise<R2Object | null>
  delete(key: string): Promise<void>
}

export interface Env {
  DB: D1Database
  FILES: R2Bucket
  ALLOWED_ORIGINS: string // dipisah koma, mis. "https://hris.svana.id,http://localhost:5173"
  DATA_KEY: string        // base64 32 byte, kunci AES-GCM untuk NIK, NPWP, rekening
  SIGNING_KEY: string     // rahasia HMAC untuk tautan berkas bertanda tangan
  SETUP_TOKEN: string     // dipakai sekali untuk POST /setup
  SIGNUP_ENABLED?: string // '1' = pendaftaran mandiri (mode langganan) dibuka
  SIGNUP_TRIAL_DAYS?: string
  SIGNUP_MAX_EMPLOYEES?: string
  PLATFORM_TOKEN?: string // rahasia operator platform untuk mengatur paket pelanggan
  PASSWORD_ITERATIONS?: string // opsional, 10000–100000; lihat crypto.ts
  VAPID_JWK?: string          // opsional: kunci privat Web Push (JWK ECDSA P-256), dibuat scripts/pasang.sh
  WA_TOKEN?: string           // opsional: token perangkat Fonnte untuk WhatsApp
  AI?: { run(model: string, input: unknown): Promise<unknown> } // opsional: Workers AI ([ai] binding = "AI")
}

export type Row = Record<string, unknown>
export type Role = 'karyawan' | 'manajer' | 'admin_hr' | 'owner'
export interface User { id: string; company_id: string; employee_id: string | null; role: Role; full_name: string; /** Hanya kunci API. */ scopes?: string[]; token_id?: string; must_change_password?: number }

export interface Ctx {
  env: Env
  req: Request
  url: URL
  params: Record<string, string>
  user: User
  /** Pekerjaan latar setelah respons (ExecutionContext.waitUntil); tidak ada saat tes. */
  wait?: (job: Promise<unknown>) => void
}

export interface Route {
  method: string
  path: string
  roles?: Role[]
  public?: boolean
  /** Boleh tanpa token; handler wajib memeriksa c.user sendiri. */
  optionalAuth?: boolean
  handler: (c: Ctx) => Promise<unknown>
}
