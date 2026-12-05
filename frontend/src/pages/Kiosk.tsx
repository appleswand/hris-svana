import { translate } from '../i18n'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { attendWithQr, getKioskCode, KIOSK_STORAGE } from '../api/kiosk'
import { Failure, Loading } from '../components/ui'
import { time } from '../format'

/** Layar kiosk di kantor (tablet/HP bekas): QR berganti tiap 30 detik. Dibuka dari tautan /kiosk?k=<kunci>&l=<lokasi>. */
export function Kiosk() {
  const [config] = useState(() => {
    const url = new URL(window.location.href)
    const fromUrl = url.searchParams.get('k') && url.searchParams.get('l') ? { key: url.searchParams.get('k')!, location: url.searchParams.get('l')! } : null
    if (fromUrl) {
      localStorage.setItem(KIOSK_STORAGE, JSON.stringify(fromUrl))
      window.history.replaceState({}, '', '/kiosk') // kunci tidak dibiarkan terlihat di bilah alamat
      return fromUrl
    }
    try { return JSON.parse(localStorage.getItem(KIOSK_STORAGE) ?? 'null') as { key: string; location: string } | null } catch { return null }
  })
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => { const timer = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(timer) }, [])
  const code = useQuery({
    queryKey: ['kiosk', config?.location], queryFn: () => getKioskCode(config!.key, config!.location), enabled: !!config,
    refetchInterval: (query) => Math.max(5, query.state.data?.expires_in ?? 25) * 1000, refetchIntervalInBackground: true, retry: 3,
  })
  if (!config) return <main className="kiosk"><h1>{translate('Kiosk belum disiapkan')}</h1><p>{translate('Buka tautan kiosk dari menu Lokasi kerja (Admin HR) di perangkat ini.')}</p></main>
  return <main className="kiosk">
    <h1>{code.data?.location_name ?? translate('Absen QR')}</h1>
    <p className="kiosk-clock">{time(clock.toISOString())}</p>
    {code.isPending && <Loading />}
    {code.error && <Failure error={code.error} retry={() => void code.refetch()} />}
    {code.data && <div className="kiosk-qr"><QRCodeSVG value={`${window.location.origin}/app/absen-qr?c=${encodeURIComponent(code.data.code)}`} size={320} marginSize={2} /></div>}
    <p>{translate('Pindai dengan kamera HP Anda untuk absen masuk atau pulang. Kode berganti setiap 30 detik.')}</p>
    <button onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}>{translate('Layar penuh')}</button>
  </main>
}

/** Halaman yang terbuka setelah karyawan memindai QR kiosk dengan kamera HP. */
export function QrAttendance() {
  const code = new URLSearchParams(window.location.search).get('c') ?? ''
  const result = useQuery({
    queryKey: ['qr-attendance', code], retry: false, staleTime: Infinity, enabled: !!code,
    queryFn: async () => {
      // Lokasi hanya pelengkap: absen tetap sah tanpa GPS karena kode QR hanya terlihat di kantor.
      const place = await new Promise<{ lat: number; lng: number; accuracy: number } | undefined>((resolve) => navigator.geolocation
        ? navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), () => resolve(undefined), { timeout: 5000 })
        : resolve(undefined))
      return attendWithQr(code, place)
    },
  })
  return <section className="panel section">
    <h1>{translate('Absen QR')}</h1>
    {!code && <p>{translate('Kode tidak ditemukan. Pindai QR di layar kiosk kantor.')}</p>}
    {result.isPending && code && <Loading />}
    {result.error && <Failure error={result.error} />}
    {result.data && <p className="badge green" role="status">{result.data.check_out_at
      ? `${translate('Jam pulang tercatat')} ${time(result.data.check_out_at)}` : `${translate('Jam masuk tercatat')} ${time(result.data.check_in_at)}`}</p>}
    <a className="button" href="/app">{translate('Ke beranda')}</a>
  </section>
}
