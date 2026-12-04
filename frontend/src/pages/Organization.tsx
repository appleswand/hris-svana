import { translate } from '../i18n'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createPosition, createUnit, getContracts, getEmployee, getEmployees, getPositions, getUnits, updateProfilePhoto } from '../api/employees'
import { getHolidays, saveCompany } from '../api/company'
import { getLeaveTypes } from '../api/leave'
import { useSession } from '../components/session'
import { Badge, Data, Empty, Failure, Field, Heading, MaskedText, Table, initials } from '../components/ui'
import { date } from '../format'
import { MyAccount } from './Accounts'

export function Organization() {
  const units = useQuery({ queryKey: ['units'], queryFn: getUnits })
  const positions = useQuery({ queryKey: ['positions'], queryFn: getPositions })
  const [unit, setUnit] = useState('')
  const members = useQuery({ queryKey: ['org-members', unit], queryFn: () => getEmployees({ org_unit_id: unit }), enabled: !!unit })
  return <><Heading title={translate("Struktur organisasi")} description={translate("Unit, jabatan, dan anggota tim.")} />
    <StructureForms />
    <section className="panel section"><Data query={units}>{({ data }) => <Data query={positions}>{({ data: roles }) => {
      function tree(parent: string | null, seen: string[] = []) {
        return <ul className="org-tree">{data.filter((item) => item.parent_id === parent && !seen.includes(item.id)).map((item) =>
          <li key={item.id}><button aria-pressed={unit === item.id} onClick={() => setUnit(item.id)}>{item.name}</button>
            <ul>{roles.filter((role) => role.org_unit_id === item.id).map((role) => <li key={role.id}>{role.name}</li>)}</ul>
            {data.some((child) => child.parent_id === item.id) && tree(item.id, [...seen, item.id])}
          </li>)}</ul>
      }
      return data.length ? tree(null) : <Empty title={translate("Belum ada unit kerja")} />
    }}</Data>}</Data></section>
    {unit && <section className="panel section"><h2>{translate("Anggota unit")}</h2><Data query={members}>{({ data }) => <Table headings={[translate("Nama"),translate("Nomor karyawan")]} rows={data.map((item) => ({ id: item.id, cells: [<Link to={`/admin/karyawan/${item.id}`}>{item.full_name}</Link>, item.employee_no] }))} />}</Data></section>}
  </>
}

export function CompanySettings() {
  const me = useSession()
  const types = useQuery({ queryKey: ['leave-types'], queryFn: getLeaveTypes })
  const [year, setYear] = useState('2026')
  const [editing, setEditing] = useState(false)
  const client = useQueryClient()
  const holidays = useQuery({ queryKey: ['holidays', year], queryFn: () => getHolidays(year) })
  const save = useMutation({ mutationFn: saveCompany, onSuccess: async () => {
    setEditing(false)
    await Promise.all([client.invalidateQueries({ queryKey: ['session'] }), client.invalidateQueries({ queryKey: ['dashboard'] })])
  } })
  return <><Heading title={translate("Pengaturan perusahaan")} /><section className="panel section"><div className="section-head"><h2>{translate("Profil perusahaan")}</h2>
    {me.role === 'admin_hr' && <button onClick={() => setEditing(!editing)}>{editing ? 'Batal' : 'Ubah profil'}</button>}</div>
    {editing && <form className="form-grid" onSubmit={(e) => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      save.mutate({ name: String(data.get('name')), payroll_cutoff_day: Number(data.get('payroll_cutoff_day')) })
    }}>
      <Field label={translate("Nama perusahaan")} field="name" error={save.error}><input name="name" defaultValue={me.company.name} required /></Field>
      <Field label={translate("Tanggal tutup payroll")} field="payroll_cutoff_day" error={save.error}><input name="payroll_cutoff_day" type="number" min="1" max="31" defaultValue={me.company.payroll_cutoff_day} required /></Field>
      {save.error && <Failure error={save.error} />}
      <div className="actions"><button className="primary" disabled={save.isPending}>{translate("Simpan")}</button></div>
    </form>}
    <dl className="summary"><div><dt>{translate("Nama")}</dt><dd>{me.company.name}</dd></div><div><dt>{translate("NPWP")}</dt><dd><MaskedText value={me.company.npwp_masked} /></dd></div>
      <div><dt>{translate("Zona waktu")}</dt><dd>{me.company.timezone}</dd></div><div><dt>{translate("Tanggal tutup payroll")}</dt><dd>{me.company.payroll_cutoff_day}</dd></div></dl>
  </section>
    <section className="panel section"><h2>{translate("Kalender libur")}</h2><Field label={translate("Tahun")}><select value={year} onChange={(e) => setYear(e.target.value)}><option>2026</option><option>2027</option></select></Field>
      {import.meta.env.VITE_USE_MOCK !== 'false' && <p>{translate("Contoh kalender untuk demo.")}</p>}
      <Data query={holidays}>{({ data }) => <Table headings={[translate("Tanggal"),translate("Nama"),translate("Jenis")]} empty={`Belum ada kalender libur ${year}`} rows={data.map((item) => ({ id: item.date, cells: [date(item.date), item.name, <Badge value={item.kind} />] }))} />}</Data>
    </section>
    <section className="panel section"><h2>{translate("Jenis cuti")}</h2><Data query={types}>{({ data }) => <Table headings={[translate("Jenis"),translate("Lampiran wajib")]} rows={data.map((item) => ({ id: item.id, cells: [item.name, item.requires_attachment ? 'Ya' : 'Tidak'] }))} />}</Data></section>
  </>
}

export function Profile({ logout }: { logout: () => void }) {
  const me = useSession()
  const id = me.employee_id ?? ''
  const client = useQueryClient()
  const photo = useMutation({
    mutationFn: (file: File) => updateProfilePhoto(id, file),
    onSuccess: (updated) => client.setQueryData(['employee', id], updated),
  })
  const employee = useQuery({ queryKey: ['employee', id], queryFn: () => getEmployee(id), enabled: !!id })
  const contracts = useQuery({ queryKey: ['contracts', id], queryFn: () => getContracts(id), enabled: !!id })
  return <><Heading title={translate("Profil Anda")} /><section className="panel section">
    <div className="person">{employee.data?.photo_url ? <img className="avatar" src={employee.data.photo_url} alt="" /> : <span className="avatar">{initials(me.full_name)}</span>}
      <div><strong>{me.full_name}</strong><small>{me.company.name}</small></div></div>
    {id && <Field label={translate("Ganti foto profil")} field="photo" error={photo.error}><input type="file" accept="image/*" disabled={photo.isPending} onChange={(e) => {
      const file = e.target.files?.[0]
      if (file) photo.mutate(file)
      e.target.value = ''
    }} /></Field>}
    {photo.error && <Failure error={photo.error} />}
    {photo.isSuccess && <p role="status">{translate("Foto profil diperbarui.")}</p>}
    {id ? <Data query={employee}>{(person) => <dl className="summary">
      <div><dt>{translate("Nomor karyawan")}</dt><dd>{person.employee_no}</dd></div><div><dt>{translate("Email")}</dt><dd>{person.email ?? '—'}</dd></div>
      <div><dt>{translate("NIK")}</dt><dd><MaskedText value={person.nik_masked} /></dd></div><div><dt>{translate("NPWP")}</dt><dd><MaskedText value={person.npwp_masked} /></dd></div>
      <div><dt>{translate("Rekening")}</dt><dd><MaskedText value={person.bank_account_masked} /></dd></div>
    </dl>}</Data> : <Empty title={translate("Profil karyawan belum tersedia")} />}
  </section>
  <MyAccount />
    {id && <section className="panel section"><h2>{translate("Kontrak")}</h2><Data query={contracts}>{({ data }) => <Table headings={[translate("Jenis"),translate("Mulai"),translate("Berakhir")]} rows={data.map((item) => ({ id: item.id, cells: [item.type, date(item.start_date), date(item.end_date)] }))} />}</Data></section>}
    <Link className="button full" to="/app/privasi">{translate("Pusat privasi")}</Link><button className="full" onClick={logout}>{translate("Keluar")}</button>
  </>
}

/** Tambah unit kerja dan jabatan. Wajib ada sebelum karyawan pertama bisa ditambahkan. */
function StructureForms() {
  const me = useSession()
  const client = useQueryClient()
  const units = useQuery({ queryKey: ['units'], queryFn: getUnits })
  const done = () => Promise.all([client.invalidateQueries({ queryKey: ['units'] }), client.invalidateQueries({ queryKey: ['positions'] })])
  const unit = useMutation({ mutationFn: createUnit, onSuccess: done })
  const position = useMutation({ mutationFn: createPosition, onSuccess: done })
  if (me.role !== 'admin_hr') return null
  const unitList = units.data?.data ?? []
  return <section className="panel section"><h2>{translate("Tambah unit dan jabatan")}</h2>
    {!unitList.length && <p>{translate("Mulai dari sini: buat minimal satu unit kerja dan satu jabatan, lalu tambahkan lokasi kerja. Setelah itu karyawan bisa ditambahkan.")}</p>}
    <form className="form-grid" onSubmit={(e) => {
      e.preventDefault()
      const form = e.currentTarget
      const data = new FormData(form)
      unit.mutate({ name: String(data.get('name')), parent_id: String(data.get('parent_id') ?? '') || null }, { onSuccess: () => form.reset() })
    }}>
      <Field label={translate("Nama unit kerja")} field="name" error={unit.error}><input name="name" required placeholder={translate("Contoh: Keuangan")} /></Field>
      <Field label={translate("Di bawah unit")}><select name="parent_id" defaultValue=""><option value="">{translate("— Unit teratas —")}</option>{unitList.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      {unit.error && <Failure error={unit.error} />}
      <div className="actions"><button className="primary" disabled={unit.isPending}>{translate("Tambah unit")}</button></div>
    </form>
    {!!unitList.length && <form className="form-grid" onSubmit={(e) => {
      e.preventDefault()
      const form = e.currentTarget
      const data = new FormData(form)
      position.mutate({ name: String(data.get('name')), org_unit_id: String(data.get('org_unit_id')), grade: String(data.get('grade') ?? '') || undefined }, { onSuccess: () => form.reset() })
    }}>
      <Field label={translate("Nama jabatan")} field="name" error={position.error}><input name="name" required placeholder={translate("Contoh: Staf Keuangan")} /></Field>
      <Field label={translate("Unit kerja")} field="org_unit_id" error={position.error}><select name="org_unit_id" required>{unitList.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label={translate("Golongan (opsional)")} field="grade" error={position.error}><input name="grade" /></Field>
      {position.error && <Failure error={position.error} />}
      <div className="actions"><button className="primary" disabled={position.isPending}>{translate("Tambah jabatan")}</button></div>
    </form>}
  </section>
}
