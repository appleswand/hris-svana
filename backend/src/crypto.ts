const encoder = new TextEncoder()
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const unb64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
const b64url = (bytes: Uint8Array) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export async function sha256Hex(text: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const newToken = () => 'hris_' + b64url(crypto.getRandomValues(new Uint8Array(32)))

/** 100.000 iterasi = batas PBKDF2 di Cloudflare Workers. */
// 100.000 = batas atas PBKDF2 di Cloudflare Workers. Paket Workers gratis membatasi CPU 10 ms per permintaan,
// jadi bila masuk gagal dengan galat 1102, isi variabel PASSWORD_ITERATIONS lebih kecil (min. 10.000) atau pakai paket berbayar.
// Hash lama tetap bisa diperiksa karena jumlah iterasi ikut tersimpan.
export const passwordPolicy = { iterations: 100_000 }

/** Hash kata sandi: "pbkdf2$<iterasi>$<salt>$<hash>" (SHA-256, 256 bit). */
export async function hashPassword(password: string, salt = crypto.getRandomValues(new Uint8Array(16)), iterations = passwordPolicy.iterations) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
  return `pbkdf2$${iterations}$${b64(salt)}$${b64(bits)}`
}

export async function verifyPassword(password: string, stored: string) {
  const [scheme, iterations, salt, hash] = stored.split('$')
  if (scheme !== 'pbkdf2' || !salt || !hash) return false
  const candidate = (await hashPassword(password, unb64(salt), Number(iterations))).split('$')[3]
  let diff = candidate.length ^ hash.length
  for (let i = 0; i < Math.min(candidate.length, hash.length); i++) diff |= candidate.charCodeAt(i) ^ hash.charCodeAt(i)
  return diff === 0
}

/** Kata sandi sementara 12 karakter, tanpa huruf/angka yang mirip (0/O, 1/l/I). */
const READABLE = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const tempPassword = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => READABLE[b % READABLE.length]).join('')

const aesKey = (keyB64: string) => crypto.subtle.importKey('raw', unb64(keyB64), 'AES-GCM', false, ['encrypt', 'decrypt'])

export async function encrypt(plain: string, keyB64: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(keyB64), encoder.encode(plain)))
  return b64(iv) + '.' + b64(cipher)
}

export async function decrypt(stored: string, keyB64: string) {
  const [iv, cipher] = stored.split('.')
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(keyB64), unb64(cipher))
  return new TextDecoder().decode(plain)
}

export async function hmac(text: string, secret: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(text))))
}

/** "3515010101900001" -> "3515********0001" */
export function mask(value: string) {
  const clean = value.replace(/\s/g, '')
  return clean.length <= 8 ? '*'.repeat(clean.length) : clean.slice(0, 4) + '*'.repeat(clean.length - 8) + clean.slice(-4)
}
