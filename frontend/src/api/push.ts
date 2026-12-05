import { endpoint, useMock } from './client'

/** Kunci publik VAPID mesin; null bila notifikasi push belum disiapkan di instalasi ini. */
export const getPushKey = () => endpoint<{ public_key: string | null }>('/push/key', () => ({ public_key: null }))

const toBytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - base64url.length % 4) % 4)), (c) => c.charCodeAt(0))

/** Minta izin notifikasi, daftarkan HP ini ke layanan push peramban, lalu simpan langganannya di mesin. */
export async function enablePush(publicKey: string) {
  if (useMock) throw new Error('Notifikasi push tidak tersedia di mode demo.')
  if (await Notification.requestPermission() !== 'granted') throw new Error('Izin notifikasi ditolak. Aktifkan lewat pengaturan browser/HP lalu coba lagi.')
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) })
  return endpoint<{ subscribed: boolean }>('/push/subscriptions', () => ({ subscribed: true }), 'POST', subscription.toJSON())
}
