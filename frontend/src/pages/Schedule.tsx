import { translate } from '../i18n'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createShift, getLocations, getSchedules, getShifts, saveLocation, saveSchedule } from '../api/schedule'
import { getEmployees, getUnits } from '../api/employees'
import { useSession } from '../components/session'
import { Data, Empty, Failure, Field, Heading, Table } from '../components/ui'
import { date, localToday } from '../format'
import { addDays, format, parseISO } from 'date-fns'
import { ScheduleGrid } from './ScheduleGrid'
import type { WorkLocation } from '../types'
import { createKey } from '../api/enterprise/developer'

export function Schedule({ employeeView = false }: { employeeView?: boolean }) {
  const me = useSession()
  const client = useQueryClient()
  const [from, setFrom] = useState(localToday)
  const [to, setTo] = useState('')
  const [unit, setUnit] = useState('')
  const [form, setForm] = useState<'shift' | 'entry' | null>(null)
  const [grid, setGrid] = useState(!employeeView)
  const last = grid && from ? format(addDays(parseISO(from), 6), 'yyyy-MM-dd') : to
  const query = useQuery({ queryKey: ['schedule', from, last, unit], queryFn: () => getSchedules({ from, to: last, org_unit_id: unit }) })
  const shifts = useQuery({ queryKey: ['shifts'], queryFn: getShifts })
  const employees = useQuery({ queryKey: ['employees'], queryFn: () => getEmployees(), enabled: !employeeView })
  const units = useQuery({ queryKey: ['units'], queryFn: getUnits, enabled: !employeeView })
  const mutation = useMutation({ mutationFn: async (values: FormData) => {
    if (form === 'shift') return createShift({
      name: String(values.get('name')), start_time: String(values.get('start_time')),
      end_time: String(values.get('end_time')), break_minutes: Number(values.get('break_minutes')),
    })
    const shift = String(values.get('shift_id') ?? '')
    return saveSchedule({ employee_id: String(values.get('employee_id')), date: String(values.get('date')), shift_id: shift || null, is_off: !shift })
  }, onSuccess: async () => {
    setForm(null)
    await Promise.all([client.invalidateQueries({ queryKey: ['schedule'] }), client.invalidateQueries({ queryKey: ['shifts'] })])
  } })
  const assign = useMutation({
    mutationFn: saveSchedule, onSuccess: () => client.invalidateQueries({ queryKey: ['schedule'] }),
  })
  const canEdit = !employeeView && me.role === 'admin_hr'
  return <>
    <Heading title={employeeView ? 'Jadwal Anda' : 'Jadwal dan sif'} description={employeeView ? 'Lihat hari kerja dan waktu sif Anda.' : 'Kelola jadwal kerja karyawan.'}
      action={canEdit && <div className="actions"><button onClick={() => { mutation.reset(); setForm('shift') }}>{translate("Tambah sif")}</button><button className="primary" onClick={() => { mutation.reset(); setForm('entry') }}>{translate("Atur jadwal")}</button></div>} />
    {form && <section className="panel section"><h2>{form === 'shift' ? 'Sif baru' : 'Atur jadwal'}</h2><form key={form} className="form-grid" onSubmit={(e) => { e.preventDefault(); mutation.mutate(new FormData(e.currentTarget)) }}>
      {form === 'shift' ? <>
        <Field label={translate("Nama sif")} field="name" error={mutation.error}><input name="name" required /></Field>
        <Field label={translate("Mulai")} field="start_time" error={mutation.error}><input name="start_time" type="time" required /></Field>
        <Field label={translate("Selesai")} field="end_time" error={mutation.error}><input name="end_time" type="time" required /></Field>
        <Field label={translate("Istirahat (menit)")} field="break_minutes" error={mutation.error}><input name="break_minutes" type="number" min="0" required /></Field>
      </> : <>
        <Field label={translate("Karyawan")} field="employee_id" error={mutation.error}><select name="employee_id" required><option value="">{translate("Pilih karyawan")}</option>{employees.data?.data.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></Field>
        <Field label={translate("Tanggal")} field="date" error={mutation.error}><input name="date" type="date" defaultValue={from} required /></Field>
        <Field label={translate("Sif")} field="shift_id" error={mutation.error}><select name="shift_id"><option value="">{translate("Libur")}</option>{shifts.data?.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      </>}
      {mutation.error && <Failure error={mutation.error} />}
      <div className="actions"><button className="primary" disabled={mutation.isPending}>{translate("Simpan")}</button><button type="button" onClick={() => setForm(null)}>{translate("Batal")}</button></div>
    </form></section>}
    <section className="panel section">
      {!employeeView && <div className="actions"><button aria-pressed={grid} onClick={() => setGrid(true)}>{translate("Grid mingguan")}</button><button aria-pressed={!grid} onClick={() => setGrid(false)}>{translate("Daftar jadwal")}</button></div>}
      <div className="filters"><Field label={translate("Dari tanggal")}><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>{!grid && <Field label={translate("Sampai tanggal")}><input type="date" min={from || undefined} value={to} onChange={(e) => setTo(e.target.value)} /></Field>}
        {!employeeView && <Field label={translate("Unit kerja")}><select value={unit} onChange={(e) => setUnit(e.target.value)}><option value="">{translate("Semua unit")}</option>{units.data?.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>}
      </div>
      {assign.error && <Failure error={assign.error} />}
      <Data query={query}>{({ data }) => <Data query={shifts}>{({ data: shiftRows }) => grid ? from ? <Data query={employees}>{({ data: people }) => {
        const filtered = people.filter((person) => !unit || person.org_unit_id === unit)
        return filtered.length ? <ScheduleGrid people={filtered} shifts={shiftRows} entries={data} from={from} editable={canEdit} busy={assign.isPending} onSave={(entry) => assign.mutate(entry)} />
          : <Empty title={translate("Tidak ada karyawan pada unit ini")} />
      }}</Data> : <Empty title={translate("Pilih tanggal mulai")} /> : <Table
        headings={employeeView ? ['Tanggal', 'Sif', 'Waktu'] : ['Tanggal', 'Karyawan', 'Sif', 'Waktu']}
        empty={translate("Belum ada jadwal")} rows={data.filter((item) => !employeeView || item.employee_id === me.employee_id).map((item) => {
          const shift = shiftRows.find((entry) => entry.id === item.shift_id)
          const person = employees.data?.data.find((entry) => entry.id === item.employee_id)?.full_name ?? '—'
          return { id: `${item.employee_id}-${item.date}`, cells: [date(item.date), ...employeeView ? [] : [person], item.is_off ? 'Libur' : shift?.name ?? '—', shift ? `${shift.start_time}–${shift.end_time} WIB` : '—'] }
        })}
      />}</Data>}</Data>
    </section>
  </>
}

export function LocationMap({ location }: { location: WorkLocation }) {
  const element = useRef<HTMLDivElement>(null)
  const [mapError, setMapError] = useState(false)
  useEffect(() => {
    let disposed = false
    let remove = () => {}
    void import('leaflet').then((L) => {
      if (disposed || !element.current) return
      const center: [number, number] = [location.lat, location.lng]
      const map = L.map(element.current, { scrollWheelZoom: false }).setView(center, 15)
      remove = () => map.remove()
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map)
      tiles.on('tileerror', () => setMapError(true))
      L.circle(center, { radius: location.radius_m }).addTo(map)
    }).catch(() => { if (!disposed) setMapError(true) })
    return () => { disposed = true; remove() }
  }, [location.lat, location.lng, location.radius_m])
  return <><div ref={element} className="map" aria-label={`Peta ${location.name}`} />{mapError && <p role="status">{translate("Peta dasar tidak tersedia. Koordinat")} {location.lat}, {location.lng}.</p>}</>
}

export function Locations() {
  const me = useSession()
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['locations'], queryFn: getLocations })
  const [editing, setEditing] = useState<WorkLocation | 'new' | null>(null)
  const [selected, setSelected] = useState('')
  const existing = editing === 'new' ? undefined : editing ?? undefined
  const mutation = useMutation({ mutationFn: (form: FormData) => saveLocation({
    name: String(form.get('name')), address: String(form.get('address')),
    lat: Number(form.get('lat')), lng: Number(form.get('lng')), radius_m: Number(form.get('radius_m')),
  }, existing?.id), onSuccess: async ({ id }) => { setEditing(null); setSelected(id); await client.invalidateQueries({ queryKey: ['locations'] }) } })
  const add = me.role === 'admin_hr' && <button className="primary" onClick={() => { mutation.reset(); setEditing('new') }}>{translate("Tambah lokasi")}</button>
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); mutation.mutate(new FormData(event.currentTarget)) }
  return <>
    <Heading title={translate("Lokasi kerja")} description={translate("Lihat lokasi dan radius absensi.")} action={add} />
    {editing && <section className="panel section"><h2>{existing ? 'Ubah lokasi' : 'Lokasi baru'}</h2>
      <form key={existing?.id ?? 'new'} className="form-grid" onSubmit={submit}>
        <Field label={translate("Nama")} field="name" error={mutation.error}><input name="name" defaultValue={existing?.name} required /></Field>
        <Field label={translate("Alamat")} field="address" error={mutation.error}><input name="address" defaultValue={existing?.address} required /></Field>
        <Field label={translate("Lintang")} field="lat" error={mutation.error}><input name="lat" type="number" step="any" min="-90" max="90" defaultValue={existing?.lat} required /></Field>
        <Field label={translate("Bujur")} field="lng" error={mutation.error}><input name="lng" type="number" step="any" min="-180" max="180" defaultValue={existing?.lng} required /></Field>
        <Field label={translate("Radius (meter)")} field="radius_m" error={mutation.error}><input name="radius_m" type="number" min="1" defaultValue={existing?.radius_m} required /></Field>
        {mutation.error && <Failure error={mutation.error} />}
        <div className="actions"><button className="primary" disabled={mutation.isPending}>{translate("Simpan")}</button><button type="button" onClick={() => setEditing(null)}>{translate("Batal")}</button></div>
      </form>
    </section>}
    <section className="panel section"><Data query={query}>{({ data }) => {
      const active = data.find((item) => item.id === selected) ?? data[0]
      return active ? <>
        <Field label={translate("Lokasi")}><select value={active.id} onChange={(e) => setSelected(e.target.value)}>{data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        <div className="section-head"><div><h2>{active.name}</h2><p>{active.address} {translate("· Radius")} {active.radius_m} m</p></div>
          {me.role === 'admin_hr' && <button onClick={() => { mutation.reset(); setEditing(active) }}>{translate("Ubah lokasi")}</button>}</div>
        <LocationMap key={`${active.id}-${active.lat}-${active.lng}-${active.radius_m}`} location={active} />
        {me.role === 'admin_hr' && <KioskSetup key={active.id} location={active} />}
      </> : <Empty title={translate("Belum ada lokasi kerja")} action={add} />
    }}</Data></section>
  </>
}

/** Tautan layar kiosk QR untuk satu lokasi: dibuka sekali di tablet/HP kantor. Kuncinya hanya bisa mengambil kode QR. */
function KioskSetup({ location }: { location: WorkLocation }) {
  const create = useMutation({ mutationFn: () => createKey(`Kiosk ${location.name}`, ['kiosk']) })
  const link = create.data ? `${window.location.origin}/kiosk?k=${encodeURIComponent(create.data.secret)}&l=${encodeURIComponent(location.id)}` : ''
  return <div className="stack">
    <h3>{translate("Absen QR (kiosk)")}</h3>
    <p>{translate("Pasang tablet atau HP bekas di kantor. Layarnya menampilkan QR yang berganti tiap 30 detik; karyawan memindainya dengan kamera HP. Absen dari luar kantor jadi jauh lebih sulit, termasuk dengan fake GPS: kode yang difoto lalu dikirim ke orang lain kedaluwarsa dalam 1 menit.")}</p>
    {!link && <button disabled={create.isPending} onClick={() => create.mutate()}>{translate("Buat tautan kiosk untuk lokasi ini")}</button>}
    {create.error && <Failure error={create.error} />}
    {link && <><p className="badge amber">{translate("Tautan ini hanya tampil sekali. Buka di perangkat kiosk, lalu tutup halaman ini.")}</p>
      <code className="temp-secret">{link}</code>
      <div className="actions"><button onClick={() => void navigator.clipboard?.writeText(link)}>{translate("Salin tautan")}</button></div>
      <p>{translate("Kunci kiosk bisa dicabut kapan saja di Enterprise → Pengembang.")}</p></>}
  </div>
}
