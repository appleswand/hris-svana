import {ResultPages} from '../components/Pagination'
import {useScopedPage} from '../components/use-scoped-page'
import { translate } from '../i18n'
import { ApprovalTimeline } from '../components/ApprovalTimeline'
import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, LogIn, LogOut } from 'lucide-react'
import { decideCorrection, getAttendance, getSelfie, requestCorrection, reviewAttendance } from '../api/attendance'
import { SelfieCapture } from '../components/SelfieCapture'
import { dispatchPunch, flushPunches, pendingPunches, queuePunch, deletePunch, type Punch } from '../api/attendance-queue'
import { getLocations } from '../api/schedule'
import { getEmployee, getEmployees } from '../api/employees'
import { useSession } from '../components/session'
import { Badge, Data, Failure, Field, Heading, Table } from '../components/ui'
import { date, localToday, time } from '../format'
import { LocationMap } from './Schedule'
import { AttendanceMap } from '../components/AttendanceMap'

export function Attendance({ employeeView = false }: { employeeView?: boolean }) {
  const me = useSession()
  const client = useQueryClient()
  const today = localToday()
  const [from, setFrom] = useState(employeeView ? '' : today)
  const [to, setTo] = useState('')
  const [status, setStatus] = useState('')
  const [correction, setCorrection] = useState('')
  const [showCheckIn, setShowCheckIn] = useState(false)
  const [coords, setCoords] = useState<GeolocationCoordinates>()
  const [gpsError, setGpsError] = useState<Error>()
  const [locating, setLocating] = useState(false)
  const [detail, setDetail] = useState('')
  const [month, setMonth] = useState('')
  const [filterPerson, setFilterPerson] = useState('')
  const [showMap, setShowMap] = useState(false)
  const [distance, setDistance] = useState<number>()
  const [selfie, setSelfie] = useState<{ file: File | null; live: boolean }>({ file: null, live: false })
  const [flagged, setFlagged] = useState(false)
  const employee_id = employeeView ? me.employee_id ?? '' : filterPerson || undefined
  const [listPage,setListPage]=useScopedPage(employee_id,from,to,status,flagged)
  const query = useQuery({ queryKey: ['attendance', employee_id, from, to, status, flagged, listPage],
    queryFn: () => getAttendance({ from: flagged ? '' : from, to: flagged ? '' : to, status, employee_id, flagged: flagged ? '1' : undefined, page:listPage,per_page:50 }), enabled: !employeeView || !!employee_id })
  const people = useQuery({ queryKey: ['employees'], queryFn: () => getEmployees(), enabled: !employeeView })
  const profile = useQuery({ queryKey: ['employee', employee_id], queryFn: () => getEmployee(employee_id!), enabled: employeeView && !!employee_id })
  const locations = useQuery({ queryKey: ['locations'], queryFn: getLocations, enabled: !!coords })
  const office = locations.data?.data.find((item) => item.id === profile.data?.work_location_id)
  const active = employeeView && !!employee_id && typeof indexedDB !== 'undefined'
  const queue = useQuery({ queryKey: ['pending-punches', employee_id], queryFn: () => pendingPunches(employee_id!), enabled: active, networkMode: 'always' })
  const currentQuery = useQuery({
    queryKey: ['attendance', employee_id, today], queryFn: () => getAttendance({ employee_id, from: today, to: today }), enabled: employeeView && !!employee_id,
  })
  const mapPoints = useMemo(() => (query.data?.data ?? []).flatMap((item) =>
    item.check_in_lat == null || item.check_in_lng == null ? [] : [{
      lat: item.check_in_lat, lng: item.check_in_lng,
      name: people.data?.data.find((person) => person.id === item.employee_id)?.full_name ?? 'Titik absen',
    }]
  ), [people.data, query.data])
  const position = useMemo(() => coords ? [{ lat: coords.latitude, lng: coords.longitude, name: 'Lokasi Anda' }] : [], [coords])
  function locate() {
    setShowCheckIn(true)
    setGpsError(undefined)
    setDistance(undefined)
    if (!navigator.geolocation) return setGpsError(new Error('Pencatatan lokasi tidak didukung perangkat ini.'))
    setLocating(true)
    navigator.geolocation.getCurrentPosition(({ coords }) => { setCoords(coords); setLocating(false)
      void Promise.all([getLocations(), employee_id ? getEmployee(employee_id) : undefined, import('leaflet')]).then(([sites, person, L]) => {
        const office = sites.data.find((item) => item.id === person?.work_location_id)
        if (office) setDistance(L.latLng(office.lat, office.lng).distanceTo([coords.latitude, coords.longitude]))
      }).catch(() => undefined) }, () => {
      setGpsError(new Error('Lokasi tidak tersedia. Izinkan akses lokasi lalu coba lagi.')); setLocating(false)
    }, { timeout: 12000, enableHighAccuracy: true })
  }
  const refresh = () => client.invalidateQueries({ queryKey: ['attendance'] })
  const punch = useMutation({
    networkMode: 'always',
    mutationFn: async (action: 'in' | 'out') => {
      if (!employee_id) throw new Error('Profil Anda belum terhubung dengan data karyawan.')
      const capturedAt = new Date().toISOString()
      let entry: Punch
      if (action === 'in') {
        if (!selfie.file?.size || !coords) throw new Error('Foto wajah dan lokasi diperlukan.')
        entry = { action, selfie: selfie.file, lat: coords.latitude, lng: coords.longitude, extra: { accuracy: coords.accuracy, liveness: selfie.live, capturedAt } }
      } else {
        // Lokasi pulang dicatat bila tersedia; tanpa lokasi absen tetap tercatat tetapi ditandai untuk ditinjau.
        const place = await new Promise<GeolocationCoordinates | undefined>((resolve) => navigator.geolocation
          ? navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), () => resolve(undefined), { timeout: 8000, enableHighAccuracy: true })
          : resolve(undefined))
        entry = { action, extra: { capturedAt, lat: place?.latitude, lng: place?.longitude, accuracy: place?.accuracy } }
      }
      const key = crypto.randomUUID()
      try {
        if (navigator.onLine) return await dispatchPunch(employee_id, entry, key)
      } catch (error) {
        if (!(error instanceof TypeError)) throw error
      }
      await queuePunch(employee_id, entry, key)
    },
    onSuccess: async () => {
      setShowCheckIn(false); setCoords(undefined); setSelfie({ file: null, live: false })
      await Promise.all([refresh(), client.invalidateQueries({ queryKey: ['pending-punches', employee_id] })])
    },
  })
  const discard = useMutation({
    networkMode: 'always', mutationFn: deletePunch,
    onSuccess: () => client.invalidateQueries({ queryKey: ['pending-punches', employee_id] }),
  })
  const retrySync = useMutation({
    mutationFn: () => flushPunches(employee_id!),
    onSuccess: () => Promise.all([refresh(), client.invalidateQueries({ queryKey: ['pending-punches', employee_id] })]),
  })
  const review = useMutation({ mutationFn: reviewAttendance, onSuccess: () => refresh() })
  const edit = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action?: 'approve' | 'reject'; reason?: string }) =>
      action ? decideCorrection(id, action) : requestCorrection(id, reason ?? ''),
    onSuccess: async () => { setCorrection(''); await refresh() },
  })
  function submitCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim()
    if (reason) edit.mutate({ id: correction, reason })
  }
  const current = currentQuery.data?.data[0]
  const pending = queue.data?.[0]
  const record = query.data?.data.find((item) => item.id === detail)
  const recordedPosition = record?.check_in_lat != null && record.check_in_lng != null
    ? { id: record.id, name: 'Titik absen', address: '', lat: record.check_in_lat, lng: record.check_in_lng, radius_m: 8 } : undefined
  return <>
    <Heading title={translate("Kehadiran")} description={employeeView ? 'Catat jam masuk dan jam pulang Anda.' : 'Pantau absensi dan tinjau pengajuan koreksi.'} />
    {employeeView && employee_id && <section className="panel section">
      <h2>{translate("Absensi hari ini")}</h2>
      <dl className="summary mobile-times"><div><dt>{translate("Jam masuk")}</dt><dd>{time(current?.check_in_at)}</dd></div><div><dt>{translate("Jam pulang")}</dt><dd>{time(current?.check_out_at)}</dd></div></dl>
      {!pending && !current?.check_in_at && !showCheckIn && <button className="primary full" onClick={locate}><LogIn size={18} /> {translate("Catat jam masuk")}</button>}
      {pending && <div className="stack"><p className="badge amber" role="status">{translate("Menunggu sinyal")}</p>
        <div className="actions"><button onClick={() => retrySync.mutate()} disabled={retrySync.isPending}>{translate("Kirim ulang")}</button><button onClick={() => discard.mutate(pending.id)}>{translate("Hapus antrean")}</button></div>
      </div>}
      {retrySync.error && <Failure error={retrySync.error} />}
      {gpsError && <Failure error={gpsError} retry={locate} />}
      {locating && <p role="status">{translate("Mencari lokasi Anda…")}</p>}
      {coords && <><p>{translate("Lokasi Anda tercatat. Radius kerja dan hasil pemeriksaan ditetapkan oleh API.")}</p>
        <AttendanceMap points={position} office={office} />
        {office && <p>{office.name} {translate("· Radius")} {office.radius_m} m</p>}
        {office && distance !== undefined && <p className={`badge ${distance <= office.radius_m ? 'green' : 'amber'}`}>{distance <= office.radius_m ? 'Perkiraan di dalam radius' : 'Perkiraan di luar radius'}</p>}
      </>}
      {coords && coords.accuracy > 150 && <p className="badge amber" role="status">{translate("Sinyal GPS kurang akurat")} (±{Math.round(coords.accuracy)} m). {translate("Pindah ke tempat terbuka lalu cari lokasi lagi.")}</p>}
      {showCheckIn && coords && <form className="stack" onSubmit={(e) => { e.preventDefault(); punch.mutate('in') }}>
        <SelfieCapture liveness={!!me.company.face_liveness} onCapture={(file, live) => setSelfie({ file, live })} />
        <button className="primary" disabled={punch.isPending || !selfie.file}><Camera size={18} /> {punch.isPending ? 'Mengirim…' : 'Kirim foto dan lokasi'}</button>
      </form>}
      {!pending && current?.check_in_at && !current.check_out_at && <button className="primary full" disabled={punch.isPending} onClick={() => punch.mutate('out')}><LogOut size={18} /> {translate("Catat jam pulang")}</button>}
      {punch.data && <p role="status">{punch.data.in_geofence === false ? 'Lokasi Anda berada di luar radius kerja.' : punch.data.face_match === 'gagal' ? 'Verifikasi wajah gagal.' : 'Kehadiran berhasil dicatat.'}</p>}
      {punch.error && <Failure error={punch.error} retry={() => punch.mutate(current?.check_in_at ? 'out' : 'in')} />}
    </section>}
    <section className="panel section">
      <h2>{translate("Riwayat kehadiran")}</h2>
      <div className="filters">
        <Field label={translate("Bulan")}><input type="month" value={month} onChange={(e) => {
          const value = e.target.value
          setMonth(value)
          setFrom(value ? `${value}-01` : '')
          if (!value) setTo('')
          else {
            const [year, selected] = value.split('-').map(Number)
            setTo(`${value}-${new Date(Date.UTC(year, selected, 0)).getUTCDate()}`)
          }
        }} /></Field>
        <Field label={translate("Dari tanggal")}><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={translate("Sampai tanggal")}><input type="date" min={from || undefined} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        {!employeeView && <Field label={translate("Karyawan")}><select value={filterPerson} onChange={(e) => setFilterPerson(e.target.value)}><option value="">{translate("Semua karyawan")}</option>{people.data?.data.map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}</select></Field>}
        {!employeeView && <Field label={translate("Status")}><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">{translate("Semua status")}</option>{['hadir','terlambat','alpa','cuti','izin','sakit','libur'].map((value) => <option key={value}>{value}</option>)}</select></Field>}
      </div>
      {!employeeView && <div className="actions"><button onClick={() => setShowMap(!showMap)}>{showMap ? 'Sembunyikan peta' : 'Lihat peta kehadiran'}</button>
        <label className="check"><input type="checkbox" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} /> {translate("Hanya yang perlu ditinjau")}</label></div>}
      {review.error && <Failure error={review.error} />}
      <ResultPages meta={query.data?.meta} onPage={setListPage}/>
      {showMap && <Data query={query}>{() => mapPoints.length ? <AttendanceMap points={mapPoints} /> : <p>{translate("Belum ada koordinat pada periode ini.")}</p>}</Data>}
      {edit.error && <Failure error={edit.error} />}
      {correction && <form className="stack" onSubmit={submitCorrection}>
        <Field label={translate("Alasan koreksi")} field="reason" error={edit.error}><textarea name="reason" required /></Field>
        <div className="actions"><button className="primary" disabled={edit.isPending}>{translate("Kirim koreksi")}</button><button type="button" onClick={() => setCorrection('')}>{translate("Batal")}</button></div>
      </form>}
      {(!employeeView || employee_id) ? <Data query={query}>{({ data }) => <Table
        headings={[employeeView ? 'Tanggal' : 'Karyawan', translate("Masuk"), translate("Pulang"), translate("Status"), translate("Tanda"), translate("Koreksi")]}
        empty={translate("Belum ada riwayat kehadiran")}
        rows={data.map((item) => ({ id: item.id, cells: [
          employeeView ? date(item.date) : people.data?.data.find((person) => person.id === item.employee_id)?.full_name ?? '—',
          time(item.check_in_at), time(item.check_out_at), <Badge value={item.status} />,
          <div className="actions">{item.flags?.length ? item.flags.map((flag) => <span key={flag} className={`badge ${item.reviewed ? 'blue' : 'amber'}`}>{FLAG_LABELS[flag] ?? flag}</span>) : '—'}
            {!employeeView && (me.role === 'admin_hr' || me.role === 'owner') && !!item.flags?.length && !item.reviewed &&
              <button disabled={review.isPending} onClick={() => review.mutate(item.id)}>{translate("Tandai sudah dicek")}</button>}</div>,
          <div className="actions">{!employeeView && <button onClick={() => setDetail(item.id)}>{translate("Detail")}</button>}{item.correction_status && <ApprovalTimeline tasks={[{id:item.id,step_order:1,status:item.correction_status}]}/>}
            {employeeView && item.correction_status !== 'diajukan' && <button onClick={() => setCorrection(item.id)}>{translate("Ajukan koreksi")}</button>}
            {!employeeView && (me.role === 'admin_hr' || me.role === 'manajer') && item.correction_status === 'diajukan' &&
              <><button disabled={edit.isPending} onClick={() => edit.mutate({ id: item.id, action: 'approve' })}>{translate("Setujui")}</button><button disabled={edit.isPending} onClick={() => edit.mutate({ id: item.id, action: 'reject' })}>{translate("Tolak")}</button></>}
          </div>,
        ] }))}
      />}</Data> : <p>{translate("Profil Anda belum terhubung dengan data karyawan.")}</p>}
    </section>
    {record && <section className="panel section"><div className="section-head"><h2>{translate("Detail absensi")}</h2><button onClick={() => setDetail('')}>{translate("Tutup")}</button></div>
      <dl className="summary"><div><dt>{translate("Tanggal")}</dt><dd>{date(record.date)}</dd></div>
      <div><dt>{translate("Geofence")}</dt><dd>{record.in_geofence === null ? 'Belum diperiksa' : record.in_geofence ? 'Di dalam radius' : 'Di luar radius'}</dd></div>
      <div><dt>{translate("Cek wajah hidup")}</dt><dd>{record.liveness === true ? 'Lulus (di HP)' : record.liveness === false ? 'Tidak lulus' : 'Tidak dicek'}</dd></div>
      <div><dt>{translate("Akurasi GPS")}</dt><dd>{record.gps_accuracy != null ? `±${Math.round(record.gps_accuracy)} m` : '—'}</dd></div>
      <div><dt>{translate("Diterima mesin")}</dt><dd>{time(record.received_at ?? null)}</dd></div></dl>
      {recordedPosition && <LocationMap key={record.id} location={recordedPosition} />}
      <SelfieCompare attendanceId={record.id} employeeId={record.employee_id} />
    </section>}
  </>
}

const FLAG_LABELS: Record<string, string> = {
  offline: 'Offline', tanpa_akurasi: 'Tanpa akurasi GPS', pulang_luar_radius: 'Pulang di luar radius',
  pulang_tanpa_lokasi: 'Pulang tanpa lokasi', otomatis: 'Alpa otomatis',
}

/** Selfie absen berdampingan dengan foto profil, untuk pemeriksaan acak oleh admin. */
function SelfieCompare({ attendanceId, employeeId }: { attendanceId: string; employeeId: string }) {
  const selfie = useQuery({ queryKey: ['selfie', attendanceId], queryFn: () => getSelfie(attendanceId), retry: false })
  const person = useQuery({ queryKey: ['employee', employeeId], queryFn: () => getEmployee(employeeId) })
  return <div className="selfie-compare">
    <figure><figcaption>{translate("Selfie absen")}</figcaption>{selfie.data?.url ? <img src={selfie.data.url} alt={translate("Selfie absen")} /> : <p>{translate(selfie.isPending ? 'Memuat…' : 'Foto tidak tersedia atau sudah dihapus sesuai masa simpan.')}</p>}</figure>
    <figure><figcaption>{translate("Foto profil")}</figcaption>{person.data?.photo_url ? <img src={person.data.photo_url} alt={translate("Foto profil")} /> : <p>{translate("Belum ada foto profil.")}</p>}</figure>
  </div>
}
