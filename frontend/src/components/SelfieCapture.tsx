import { translate } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import { Camera, RefreshCw } from 'lucide-react'
import { Field } from './ui'

// Pemeriksa wajah hidup (MediaPipe) dimuat dari CDN hanya bila perusahaan menyalakannya, agar aplikasi tetap ringan di HP murah.
const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14'
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

type Category = { categoryName: string; score: number }

/** Foto dari kamera depan langsung (bukan galeri). Bila `liveness`, foto baru bisa diambil setelah satu wajah terlihat berkedip.
 *  Pemeriksaan berjalan di HP; tidak ada data wajah yang dikirim selain foto selfie absen. */
export function SelfieCapture({ liveness = false, onCapture }: { liveness?: boolean; onCapture: (file: File | null, live: boolean) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [mode, setMode] = useState<'loading' | 'camera' | 'fallback' | 'done'>(() => typeof navigator.mediaDevices?.getUserMedia === 'function' ? 'loading' : 'fallback')
  const [live, setLive] = useState(false)
  const [hint, setHint] = useState('')
  const [preview, setPreview] = useState('')

  useEffect(() => {
    let stream: MediaStream | undefined
    let stopped = false
    let frame = 0
    async function watchBlink() {
      setHint(translate('Memuat pemeriksa wajah…'))
      const vision = await import(/* @vite-ignore */ `${VISION}/vision_bundle.mjs`)
      const files = await vision.FilesetResolver.forVisionTasks(`${VISION}/wasm`)
      const landmarker = await vision.FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL }, outputFaceBlendshapes: true, runningMode: 'VIDEO', numFaces: 2,
      })
      setHint(translate('Lihat ke kamera, lalu kedipkan mata.'))
      let opened = false
      const tick = () => {
        if (stopped || !video.current) return landmarker.close()
        const faces: { categories: Category[] }[] = landmarker.detectForVideo(video.current, performance.now()).faceBlendshapes ?? []
        if (faces.length !== 1) setHint(translate(faces.length ? 'Hanya boleh satu wajah di kamera.' : 'Wajah belum terlihat.'))
        else {
          const score = (name: string) => faces[0].categories.find((c) => c.categoryName === name)?.score ?? 0
          const closed = score('eyeBlinkLeft') > 0.5 && score('eyeBlinkRight') > 0.5
          if (!closed) opened = true
          else if (opened) {
            setLive(true)
            setHint(translate('Wajah hidup terdeteksi. Silakan ambil foto.'))
            return landmarker.close()
          }
        }
        frame = requestAnimationFrame(tick)
      }
      tick()
    }
    async function start() {
      if (typeof navigator.mediaDevices?.getUserMedia !== 'function' || !video.current) return
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 } }, audio: false })
      } catch {
        return setMode('fallback')
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop())
      video.current.srcObject = stream
      await video.current.play().catch(() => undefined)
      setMode('camera')
      if (liveness) await watchBlink().catch(() => setHint(translate('Pemeriksa wajah gagal dimuat. Periksa sinyal, tutup lalu buka lagi.')))
    }
    void start()
    return () => { stopped = true; cancelAnimationFrame(frame); stream?.getTracks().forEach((t) => t.stop()) }
  }, [liveness])

  function capture() {
    const source = video.current
    if (!source?.videoWidth) return
    const scale = Math.min(1, 720 / source.videoWidth)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(source.videoWidth * scale)
    canvas.height = Math.round(source.videoHeight * scale)
    canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (!blob) return
      setPreview(URL.createObjectURL(blob))
      setMode('done')
      onCapture(new File([blob], 'selfie.jpg', { type: 'image/jpeg' }), live)
    }, 'image/jpeg', 0.8)
  }
  function retake() {
    URL.revokeObjectURL(preview)
    setPreview('')
    setMode('camera')
    onCapture(null, false)
  }

  return <div className="stack">
    {mode !== 'fallback' && <video ref={video} className="selfie-view" playsInline muted hidden={mode === 'done'} aria-label={translate('Pratinjau kamera depan')} />}
    {mode === 'done' && <img className="selfie-view" src={preview} alt={translate('Foto wajah Anda')} />}
    {mode === 'loading' && <p role="status">{translate('Membuka kamera…')}</p>}
    {mode === 'camera' && hint && <p role="status">{hint}</p>}
    {mode === 'camera' && <button type="button" className="primary" disabled={liveness && !live} onClick={capture}><Camera size={18} /> {translate('Ambil foto')}</button>}
    {mode === 'done' && <button type="button" onClick={retake}><RefreshCw size={18} /> {translate('Ulangi foto')}</button>}
    {mode === 'fallback' && <>
      <p>{translate('Kamera langsung tidak tersedia di browser ini. Ambil foto dengan kamera depan.')}</p>
      <Field label="Foto wajah"><input type="file" accept="image/*" capture="user" required onChange={(e) => onCapture(e.target.files?.[0] ?? null, false)} /></Field>
    </>}
  </div>
}
