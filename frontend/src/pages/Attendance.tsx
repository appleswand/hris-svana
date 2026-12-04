import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, LogIn, LogOut } from 'lucide-react'
import { decideCorrection, getAttendance, requestCorrection } from '../api/attendance'
import { dispatchPunch, flushPunches, pendingPunches, queuePunch, deletePunch, type Punch } from '../api/attendance-queue'
import { getLocations } from '../api/schedule'
import { getEmployee, getEmployees } from '../api/employees'
import { useSession } from '../components/session'
import { Badge, Data, Failure, Field, Heading, Table } from '../components/ui'
import { date, localToday, time } from '../format'
import { LocationMap } from './Schedule'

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
  const form = useRef<HTMLFormElement>(null)
  const employee_id = employeeView ? me.employee_id ?? '' : undefined
  const query = useQuery({ queryKey: ['attendance', employee_id, from, to, status],
    queryFn: () => getAttendance({ from, to, status, employee_id }), enabled: !employeeView || !!employee_id })
  const people = useQuery({ queryKey: ['employees'], queryFn: () => getEmployees(), enabled: !employeeView })
  const profile = useQuery({ queryKey: ['employee', employee_id], queryFn: () => getEmployee(employee_id!), enabled: !!employee_id })
  const locations = useQuery({ queryKey: ['locations'], queryFn: getLocations, enabled: !!coords })
  const office = locations.data?.data.find((item) => item.id === profile.data?.work_location_id)
  const active = !!employee_id && typeof indexedDB !== 'undefined'
  const queue = useQuery({ queryKey: ['pending-punches', employee_id], queryFn: () => pendingPunches(employee_id!), enabled: active, networkMode: 'always' })
  const currentQuery = useQuery({
    queryKey: ['attendance', employee_id, today], queryFn: () => getAttendance({ employee_id, from: today, to: today }), enabled: !!employee_id,
  })
  useEffect(() => {
    if (!active || !employee_id) return
    const sync = () => {
      if (navigator.onLine) void flushPunches(employee_id).then(() => {
        void client.invalidateQueries({ queryKey: ['attendance'] })
        void client.invalidateQueries({ queryKey: ['pending-punches', employee_id] })
      }).catch(() => undefined)
    }
    sync()
    window.addEventListener('online', sync)
    return () => window.removeEventListener('online', sync)
  }, [active, client, employee_id])
  function locate() {
    setShowCheckIn(true)
    setGpsError(undefined)
    if (!navigator.geolocation) return setGpsError(new Error('Pencatatan lokasi tidak didukung perangkat ini.'))
    setLocating(true)
    navigator.geolocation.getCurrentPosition(({ coords }) => { setCoords(coords); setLocating(false) }, () => {
      setGpsError(new Error('Lokasi tidak tersedia. Izinkan akses lokasi lalu coba lagi.')); setLocating(false)
    }, { timeout: 12000, enableHighAccuracy: true })
  }
  const refresh = () => client.invalidateQueries({ queryKey: ['attendance'] })
  const punch = useMutation({
    networkMode: 'always',
    mutationFn: async (action: 'in' | 'out') => {
      if (!employee_id) throw new Error('Profil Anda belum terhubung dengan data karyawan.')
      let entry: Punch = { action: 'out' }
      if (action === 'in') {
        const selfie = form.current ? new FormData(form.current).get('selfie') : null
        if (!(selfie instanceof File) || !selfie.size || !coords) throw new Error('Foto wajah dan lokasi diperlukan.')
        entry = { action, selfie, lat: coords.latitude, lng: coords.longitude }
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
      setShowCheckIn(false); setCoords(undefined)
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
    <Heading title="Kehadiran" description={employeeView ? 'Catat jam masuk dan jam pulang Anda.' : 'Pantau absensi dan tinjau pengajuan koreksi.'} />
    {employeeView && employee_id && <section className="panel section">
      <h2>Absensi hari ini</h2>
      <dl className="summary mobile-times"><div><dt>Jam masuk</dt><dd>{time(current?.check_in_at)}</dd></div><div><dt>Jam pulang</dt><dd>{time(current?.check_out_at)}</dd></div></dl>
      {!pending && !current?.check_in_at && !showCheckIn && <button className="primary full" onClick={locate}><LogIn size={18} /> Catat jam masuk</button>}
      {pending && <div className="stack"><p className="badge amber" role="status">Menunggu sinyal</p>
        <div className="actions"><button onClick={() => retrySync.mutate()} disabled={retrySync.isPending}>Kirim ulang</button><button onClick={() => discard.mutate(pending.id)}>Hapus antrean</button></div>
      </div>}
      {retrySync.error && <Failure error={retrySync.error} />}
      {gpsError && <Failure error={gpsError} retry={locate} />}
      {locating && <p role="status">Mencari lokasi Anda…</p>}
      {coords && <><p>Lokasi Anda tercatat. Radius kerja dan hasil pemeriksaan ditetapkan oleh API.</p>
        <LocationMap location={{ id: 'current', name: 'Lokasi Anda', address: '', lat: coords.latitude, lng: coords.longitude, radius_m: 8 }} />
        {office && <p>{office.name} · Radius {office.radius_m} m</p>}
      </>}
      {showCheckIn && coords && <form ref={form} className="stack" onSubmit={(e) => { e.preventDefault(); punch.mutate('in') }}>
        <Field label="Foto wajah"><input type="file" name="selfie" accept="image/*" capture="user" required /></Field>
        <button className="primary" disabled={punch.isPending}><Camera size={18} /> {punch.isPending ? 'Mengirim…' : 'Kirim foto dan lokasi'}</button>
      </form>}
      {!pending && current?.check_in_at && !current.check_out_at && <button className="primary full" disabled={punch.isPending} onClick={() => punch.mutate('out')}><LogOut size={18} /> Catat jam pulang</button>}
      {punch.data && <p role="status">{punch.data.in_geofence === false ? 'Lokasi Anda berada di luar radius kerja.' : punch.data.face_match === 'gagal' ? 'Verifikasi wajah gagal.' : 'Kehadiran berhasil dicatat.'}</p>}
      {punch.error && <Failure error={punch.error} retry={() => punch.mutate(current?.check_in_at ? 'out' : 'in')} />}
    </section>}
    <section className="panel section">
      <h2>Riwayat kehadiran</h2>
      <div className="filters">
        <Field label="Bulan"><input type="month" value={month} onChange={(e) => {
          const value = e.target.value
          setMonth(value)
          setFrom(value ? `${value}-01` : '')
          if (!value) setTo('')
          else {
            const [year, selected] = value.split('-').map(Number)
            setTo(`${value}-${new Date(Date.UTC(year, selected, 0)).getUTCDate()}`)
          }
        }} /></Field>
        <Field label="Dari tanggal"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Sampai tanggal"><input type="date" min={from || undefined} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        {!employeeView && <Field label="Status"><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Semua status</option>{['hadir','terlambat','alpa','cuti','izin','sakit','libur'].map((value) => <option key={value}>{value}</option>)}</select></Field>}
      </div>
      {edit.error && <Failure error={edit.error} />}
      {correction && <form className="stack" onSubmit={submitCorrection}>
        <Field label="Alasan koreksi" field="reason" error={edit.error}><textarea name="reason" required /></Field>
        <div className="actions"><button className="primary" disabled={edit.isPending}>Kirim koreksi</button><button type="button" onClick={() => setCorrection('')}>Batal</button></div>
      </form>}
      {(!employeeView || employee_id) ? <Data query={query}>{({ data }) => <Table
        headings={[employeeView ? 'Tanggal' : 'Karyawan', 'Masuk', 'Pulang', 'Status', 'Koreksi']}
        empty="Belum ada riwayat kehadiran"
        rows={data.map((item) => ({ id: item.id, cells: [
          employeeView ? date(item.date) : people.data?.data.find((person) => person.id === item.employee_id)?.full_name ?? '—',
          time(item.check_in_at), time(item.check_out_at), <Badge value={item.status} />,
          <div className="actions">{!employeeView && <button onClick={() => setDetail(item.id)}>Detail</button>}{item.correction_status && <Badge value={item.correction_status} />}
            {employeeView && item.correction_status !== 'diajukan' && <button onClick={() => setCorrection(item.id)}>Ajukan koreksi</button>}
            {!employeeView && (me.role === 'admin_hr' || me.role === 'manajer') && item.correction_status === 'diajukan' &&
              <><button disabled={edit.isPending} onClick={() => edit.mutate({ id: item.id, action: 'approve' })}>Setujui</button><button disabled={edit.isPending} onClick={() => edit.mutate({ id: item.id, action: 'reject' })}>Tolak</button></>}
          </div>,
        ] }))}
      />}</Data> : <p>Profil Anda belum terhubung dengan data karyawan.</p>}
    </section>
    {record && <section className="panel section"><div className="section-head"><h2>Detail absensi</h2><button onClick={() => setDetail('')}>Tutup</button></div>
      <dl className="summary"><div><dt>Tanggal</dt><dd>{date(record.date)}</dd></div>
      <div><dt>Geofence</dt><dd>{record.in_geofence === null ? 'Belum diperiksa' : record.in_geofence ? 'Di dalam radius' : 'Di luar radius'}</dd></div>
      <div><dt>Verifikasi wajah</dt><dd>{record.face_match ?? 'Belum diperiksa'}</dd></div></dl>
      {recordedPosition && <LocationMap key={record.id} location={recordedPosition} />}
      <p>Foto selfie belum tersedia di kontrak API absensi.</p>
    </section>}
  </>
}
