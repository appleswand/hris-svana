import { translate } from '../i18n'
import { useEffect, useState } from 'react'
import { Smartphone } from 'lucide-react'

// Android/Chrome hanya mengirim beforeinstallprompt sekali di awal, jadi ditangkap saat modul ini dimuat (diimpor di App.tsx).
type PromptEvent = Event & { prompt(): Promise<void> }
let deferred: PromptEvent | null = null
const listeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event as PromptEvent
    listeners.forEach((notify) => notify())
  })
}

/** Ajakan memasang aplikasi ke layar HP: tombol di Android, petunjuk di iPhone. Hilang bila sudah terpasang. */
export function InstallApp() {
  const [, rerender] = useState(0)
  useEffect(() => {
    const notify = () => rerender((n) => n + 1)
    listeners.add(notify)
    return () => { listeners.delete(notify) }
  }, [])
  const standalone = (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
  if (standalone) return null
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  return <section className="panel section install-card"><h2><Smartphone size={18} /> {translate('Pasang di HP')}</h2>
    {deferred ? <button className="primary" onClick={() => { void deferred?.prompt().finally(() => { deferred = null; rerender((n) => n + 1) }) }}>{translate('Pasang aplikasi')}</button>
      : ios ? <p>{translate('Di iPhone: buka alamat ini di Safari, ketuk tombol Bagikan (kotak dengan panah ke atas), lalu pilih "Tambah ke Layar Utama".')}</p>
        : <p>{translate('Di Android: buka menu titik tiga di Chrome, lalu pilih "Instal aplikasi" atau "Tambahkan ke layar utama".')}</p>}
    <p>{translate('Setelah terpasang, HRIS terbuka layar penuh seperti aplikasi biasa dan absen tetap tersimpan saat sinyal hilang.')}</p>
  </section>
}
