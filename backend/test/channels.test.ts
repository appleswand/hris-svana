// Web Push (RFC 8291/8292) dibuktikan dengan mendekripsi seperti peramban, dan WhatsApp lewat Fonnte (fetch ditiru).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../src/index.ts'
import { b64url, encryptPush, hkdf, unb64url, vapidHeader, vapidPublicKey } from '../src/channels.ts'
import { client, testEnv } from './helpers.ts'

const enc = new TextEncoder()

test('isi push bisa didekripsi penerima dan VAPID sah', async () => {
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer)
  const auth = crypto.getRandomValues(new Uint8Array(16))
  const message = enc.encode(JSON.stringify({ title: 'Slip gaji tersedia', body: 'Desember', link: '/app/slip-gaji' }))
  const record = await encryptPush({ p256dh: b64url(uaPublic), auth: b64url(auth) }, message)
  // Sisi peramban: header = salt(16) | rs(4) | idlen(1) | kunci publik pengirim(65).
  const salt = record.slice(0, 16), asPublic = record.slice(21, 86)
  assert.equal(record[20], 65)
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey } as unknown as AlgorithmIdentifier, ua.privateKey, 256))
  const info = new Uint8Array([...enc.encode('WebPush: info\0'), ...uaPublic, ...asPublic])
  const ikm = await hkdf(auth, shared, info, 32)
  const cek = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt'])
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12) }, cek, record.slice(86)))
  assert.equal(plain.at(-1), 2) // penanda record terakhir
  assert.deepEqual(plain.slice(0, -1), message)

  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey) as JsonWebKey
  const header = await vapidHeader(jwk, 'https://fcm.googleapis.com/fcm/send/abc', 'mailto:noreply@svana.id')
  const [, token, key] = header.match(/^vapid t=([^,]+), k=(.+)$/)!
  assert.equal(key, vapidPublicKey(jwk))
  const [h, cl, sig] = token.split('.')
  assert.equal(JSON.parse(new TextDecoder().decode(unb64url(cl))).aud, 'https://fcm.googleapis.com')
  const pub = await crypto.subtle.importKey('raw', unb64url(key), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64url(sig), enc.encode(`${h}.${cl}`)))
})

test('langganan push dan WhatsApp lewat Fonnte', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
  const env = { ...testEnv(), ALLOWED_ORIGINS: 'https://hris.contoh.id', VAPID_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)), WA_TOKEN: 'token-uji' }
  const call = client(worker, env)
  const owner = (await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Svana', owner_name: 'Pemilik' } })).data.token
  assert.match((await call('GET', '/push/key', { token: owner })).data.public_key, /^[\w-]{87}$/)
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const keys = { p256dh: b64url(new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer)), auth: b64url(crypto.getRandomValues(new Uint8Array(16))) }
  assert.equal((await call('POST', '/push/subscriptions', { token: owner, json: { endpoint: 'http://169.254.169.254/x', keys } })).status, 422)
  assert.equal((await call('POST', '/push/subscriptions', { token: owner, json: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys } })).status, 201)
  assert.equal((await call('PATCH', '/company', { token: owner, json: { wa_enabled: true } })).data.wa_enabled, true)

  const sent: { url: string; init?: RequestInit }[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => { sent.push({ url: String(url), init }); return new Response(null, { status: 201 }) }) as typeof fetch
  try {
    const unit = (await call('POST', '/org-units', { token: owner, json: { name: 'Umum' } })).data.id
    const position = (await call('POST', '/positions', { token: owner, json: { name: 'Staf', org_unit_id: unit } })).data.id
    const location = (await call('POST', '/locations', { token: owner, json: { name: 'Kantor', address: 'A', lat: -7.4, lng: 112.7, radius_m: 80 } })).data.id
    const staff = (await call('POST', '/employees', { token: owner, json: { employee_no: 'S-1', full_name: 'Staf', gender: 'L', birth_date: '1999-01-01', join_date: '2024-01-01',
      employment_type: 'PKWT', org_unit_id: unit, position_id: position, work_location_id: location, phone_wa: '081234567890' } })).data.id
    await call('POST', '/users', { token: owner, json: { role: 'karyawan', employee_id: staff } })
    await call('PATCH', `/employees/${staff}`, { token: owner, json: { bank_name: 'BSI', bank_account: '7123456789' } }) // memicu notifikasi ke karyawan
  } finally {
    globalThis.fetch = realFetch
  }
  const wa = sent.find((s) => s.url === 'https://api.fonnte.com/send')!
  assert.equal(new Headers(wa.init!.headers).get('Authorization'), 'token-uji')
  const form = wa.init!.body as FormData
  assert.equal(form.get('target'), '081234567890')
  assert.match(String(form.get('message')), /^\*Rekening gaji Anda diubah\*/)
  assert.match(String(form.get('message')), /https:\/\/hris\.contoh\.id\/app\/profil/)
})
