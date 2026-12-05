import { translate } from '../i18n'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { enablePush, getPushKey } from '../api/push'
import { Failure } from './ui'

/** Tombol "Aktifkan notifikasi di HP ini". iPhone: hanya setelah aplikasi dipasang ke Layar Utama (iOS 16.4+). */
export function PushToggle() {
  const supported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  const key = useQuery({ queryKey: ['push-key'], queryFn: getPushKey, enabled: supported, staleTime: Infinity })
  const enable = useMutation({ mutationFn: (publicKey: string) => enablePush(publicKey) })
  if (!supported || !key.data?.public_key) return null
  const granted = Notification.permission === 'granted'
  return <div className="stack">
    <button disabled={enable.isPending} onClick={() => enable.mutate(key.data!.public_key!)}><Bell size={17} /> {translate(granted ? 'Daftarkan ulang notifikasi di HP ini' : 'Aktifkan notifikasi di HP ini')}</button>
    {enable.isSuccess && <p role="status">{translate('Notifikasi aktif. Pengajuan, persetujuan, dan slip gaji akan muncul di HP ini.')}</p>}
    {enable.error && <Failure error={enable.error} />}
  </div>
}
