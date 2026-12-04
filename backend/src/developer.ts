// Untuk sistem lain: scope kunci API (hanya baca) dan webhook keluar bertanda tangan HMAC-SHA256.
import { decrypt, hmac } from './crypto.ts'
import { all, run } from './http.ts'
import { now } from './shared.ts'
import type { Ctx, Row } from './types.ts'

/** Scope → jalur GET yang boleh dibaca kunci API. Kunci tidak pernah bisa mengubah data. */
export const API_SCOPES: Record<string, RegExp> = {
  'employees.read': /^\/(employees(\/[^/]+)?|org-units|positions|locations|entities)$/,
  'attendance.read': /^\/(attendance|leave-requests)$/,
  'payroll.read': /^\/payroll-runs(\/[^/]+\/payslips)?$/,
  // Perangkat kiosk di kantor: hanya boleh mengambil kode QR absen.
  kiosk: /^\/kiosk\/code$/,
}

// notification.created membawa nomor WhatsApp dan email penerima, agar layanan seperti Fonnte, Zapier, atau n8n bisa meneruskannya.
export const EVENTS = ['employee.updated', 'payroll.locked', 'leave.approved', 'notification.created']

/** Kirim satu peristiwa; hasilnya dicatat di last_status. Redirect tidak diikuti. */
export async function deliver(c: Ctx, hook: Row, event: string, data: Row) {
  const body = JSON.stringify({ event, occurred_at: now(), data })
  const signature = await hmac(body, await decrypt(String(hook.secret_enc), c.env.DATA_KEY))
  let status: string
  try {
    const res = await fetch(String(hook.url), {
      method: 'POST', body, redirect: 'manual', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'HRIS-Svana-Webhook', 'X-Svana-Event': event, 'X-Svana-Signature': `sha256=${signature}` },
    })
    status = `${res.status} ${res.statusText}`.trim()
  } catch (error) {
    status = `gagal: ${error instanceof Error ? error.name : 'tidak diketahui'}`
  }
  await run(c, 'UPDATE webhooks SET last_status = ? WHERE id = ?', status, hook.id)
  return status
}

/** Peristiwa ke webhook aktif yang berlangganan; di Cloudflare berjalan di latar (waitUntil). Isi data seminimal mungkin (ID). */
export async function emit(c: Ctx, event: string, data: Row) {
  const hooks = (await all(c, 'SELECT * FROM webhooks WHERE company_id = ? AND active = 1', c.user.company_id))
    .filter((h) => (JSON.parse(String(h.events_json)) as string[]).includes(event))
  if (!hooks.length) return
  const job = Promise.all(hooks.map((h) => deliver(c, h, event, data)))
  if (c.wait) c.wait(job)
  else await job
}
