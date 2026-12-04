// Notifikasi keluar: Web Push ke HP (RFC 8291 enkripsi aes128gcm + RFC 8292 VAPID, hanya WebCrypto) dan WhatsApp lewat Fonnte.
// Keduanya mati sampai dikonfigurasi: VAPID_JWK (dibuat scripts/pasang.sh) dan WA_TOKEN + saklar Pemilik.
import { all, body, fail, first, json, run } from './http.ts'
import type { Ctx, Route } from './types.ts'

const enc = new TextEncoder()
type Bytes = Uint8Array<ArrayBuffer>
const concat = (...parts: Bytes[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const p of parts) { out.set(p, offset); offset += p.length }
  return out
}
export const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const unb64url = (text: string): Bytes => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - text.length % 4) % 4)), (c) => c.charCodeAt(0))

/** HKDF-SHA256 (extract + expand) sepanjang `length` byte. */
export async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** Enkripsi isi pesan untuk satu langganan push (satu record, RFC 8291). */
export async function encryptPush(subscription: { p256dh: string; auth: string }, payload: Bytes) {
  const uaPublic = unb64url(subscription.p256dh)
  const authSecret = unb64url(subscription.auth)
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey) as ArrayBuffer)
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as unknown as AlgorithmIdentifier, local.privateKey, 256))
  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, new Uint8Array([2]))))
  const header = concat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), asPublic) // rs = 4096
  return concat(header, cipher)
}

/** Kunci publik VAPID (format raw, base64url) dari JWK privat. */
export const vapidPublicKey = (jwk: JsonWebKey) => b64url(concat(new Uint8Array([4]), unb64url(jwk.x!), unb64url(jwk.y!)))

/** Header Authorization VAPID untuk satu layanan push (JWT ES256, berlaku 12 jam). */
export async function vapidHeader(jwk: JsonWebKey, endpoint: string, subject: string) {
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })))
  const key = await crypto.subtle.importKey('jwk', { ...jwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`)))
  return `vapid t=${header}.${claims}.${b64url(signature)}, k=${vapidPublicKey(jwk)}`
}

/** Hanya layanan push resmi peramban (cegah mesin dipakai mengirim permintaan ke alamat sembarang). */
export const PUSH_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)\//

async function sendPush(c: Ctx, userIds: string[], message: { title: string; body: string; link: string | null }) {
  if (!c.env.VAPID_JWK) return
  const jwk = JSON.parse(c.env.VAPID_JWK) as JsonWebKey
  const marks = userIds.map(() => '?').join(',')
  const subs = await all(c, `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id IN (${marks})`, ...userIds)
  const payload = enc.encode(JSON.stringify(message))
  const subject = `mailto:noreply@${new URL(c.env.ALLOWED_ORIGINS.split(',')[0] || 'https://svana.id').hostname}`
  for (const s of subs) {
    try {
      const res = await fetch(String(s.endpoint), {
        method: 'POST', redirect: 'manual',
        headers: { Authorization: await vapidHeader(jwk, String(s.endpoint), subject), TTL: '86400', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Urgency: 'normal' },
        body: await encryptPush({ p256dh: String(s.p256dh), auth: String(s.auth) }, payload),
      })
      if (res.status === 404 || res.status === 410) await run(c, 'DELETE FROM push_subscriptions WHERE id = ?', s.id) // langganan sudah dicabut di HP
    } catch (error) {
      console.error('push gagal', error)
    }
  }
}

async function sendWhatsApp(c: Ctx, userIds: string[], message: { title: string; body: string; link: string | null }) {
  if (!c.env.WA_TOKEN) return
  const company = await first(c, 'SELECT wa_enabled FROM companies WHERE id = ?', c.user.company_id)
  if (Number(company?.wa_enabled) !== 1) return
  const marks = userIds.map(() => '?').join(',')
  const phones = (await all(c, `SELECT DISTINCT e.phone_wa FROM users u JOIN employees e ON e.id = u.employee_id WHERE u.id IN (${marks}) AND e.phone_wa != ''`, ...userIds))
    .map((r) => String(r.phone_wa))
  if (!phones.length) return
  const app = c.env.ALLOWED_ORIGINS.split(',').find((o) => o.startsWith('https://')) ?? ''
  const form = new FormData()
  form.set('target', phones.join(','))
  form.set('message', `*${message.title}*\n${message.body}${message.link && app ? `\n\nBuka: ${app}${message.link}` : ''}`)
  form.set('countryCode', '62')
  try {
    const res = await fetch('https://api.fonnte.com/send', { method: 'POST', headers: { Authorization: c.env.WA_TOKEN }, body: form })
    if (!res.ok) console.error('WhatsApp gagal', res.status)
  } catch (error) {
    console.error('WhatsApp gagal', error)
  }
}

/** Kirim ke HP (push) dan WhatsApp di latar belakang; kegagalan tidak membatalkan notifikasi di aplikasi. */
export function deliverChannels(c: Ctx, userIds: string[], message: { title: string; body: string; link: string | null }) {
  if (!userIds.length || (!c.env.VAPID_JWK && !c.env.WA_TOKEN)) return
  const job = Promise.all([sendPush(c, userIds, message), sendWhatsApp(c, userIds, message)]).catch((error) => console.error('notifikasi keluar gagal', error))
  if (c.wait) c.wait(job)
  else return job
}

export const pushRoutes: Route[] = [
  { method: 'GET', path: '/push/key', handler: async (c) => ({ public_key: c.env.VAPID_JWK ? vapidPublicKey(JSON.parse(c.env.VAPID_JWK)) : null }) },
  {
    method: 'POST', path: '/push/subscriptions',
    async handler(c) {
      const data = await body(c)
      const keys = (data.keys ?? {}) as Record<string, unknown>
      const endpoint = String(data.endpoint ?? '')
      if (!PUSH_HOSTS.test(endpoint) || endpoint.length > 1000) fail(422, 'validasi', 'Alamat langganan push tidak dikenal.', { endpoint: 'Tidak sah.' })
      if (typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string' || unb64url(keys.p256dh).length !== 65 || unb64url(keys.auth).length !== 16) {
        fail(422, 'validasi', 'Kunci langganan push tidak sah.', { keys: 'Tidak sah.' })
      }
      await run(c, `INSERT INTO push_subscriptions (id, company_id, user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, company_id = excluded.company_id, p256dh = excluded.p256dh, auth = excluded.auth`,
        crypto.randomUUID(), c.user.company_id, c.user.id, endpoint, keys.p256dh, keys.auth, new Date().toISOString())
      return json({ subscribed: true }, 201)
    },
  },
  {
    method: 'DELETE', path: '/push/subscriptions',
    async handler(c) {
      await run(c, 'DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', String((await body(c)).endpoint ?? ''), c.user.id)
      return new Response(null, { status: 204 })
    },
  },
]
