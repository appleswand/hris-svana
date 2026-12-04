import {useEnterprise} from '../components/enterprise-context'
import { translate } from '../i18n'
import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Plus, Search, Upload } from 'lucide-react'
import { getContracts, getEmployee, getEmployees, getPayItems, getPositions, getUnits, saveEmployee, savePayItems, type EmployeeInput } from '../api/employees'
import { getComponents } from '../api/payroll'
import { getProjects } from '../api/modules'
import { importEmployees, previewEmployeeImport } from '../api/employee-import'
import { getAttendance } from '../api/attendance'
import { getBalances, getLeaves } from '../api/leave'
import { getLocations } from '../api/schedule'
import { useSession } from '../components/session'
import { ArrowLink, Badge, ConfirmDialog, Data, Empty, Failure, Field, Heading, Loading, MaskedText, Table, initials } from '../components/ui'
import { date, time } from '../format'
import type { Employee } from '../types'
import { DataTable } from '../components/DataTable'

export function Employees() {
  const {scope}=useEnterprise()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [unit, setUnit] = useState('')
  const [employment, setEmployment] = useState('')
  const [page, setPage] = useState(1)
  const me = useSession()
  const queryClient = useQueryClient()
  const units = useQuery({ queryKey: ['units'], queryFn: getUnits })
  const query = useQuery({ queryKey: ['employees', search, unit, status, employment, scope,page], queryFn: () => getEmployees({ search, status, org_unit_id: unit, employment_type:employment,entity_id:scope,per_page:100, page }) })
  const [file, setFile] = useState<File>()
  const [confirm, setConfirm] = useState(false)
  const preview = useMutation({ mutationFn: previewEmployeeImport, onMutate: (file) => setFile(file) })
  const importer = useMutation({
    mutationFn: () => importEmployees(file!, preview.data?.flatMap((row) => row.input && !row.issues.length ? [row.input] : []) ?? []),
    onSuccess: async () => { setConfirm(false); preview.reset(); setFile(undefined); await queryClient.invalidateQueries({ queryKey: ['employees'] }) },
  })
  const add = me.role === 'admin_hr' && <Link className="button primary" to="/admin/karyawan/baru"><Plus size={18} /> {translate("Tambah karyawan")}</Link>
  return <>
    <Heading title={translate("Karyawan")} description={translate("Direktori karyawan organisasi Anda.")} action={add} />
    <section className="panel section">
      <div className="filters">
        <Field label={translate("Cari karyawan")}><div className="search"><Search size={17} /><input value={search} placeholder={translate("Nama atau nomor karyawan")} onChange={(e) => { setSearch(e.target.value); setPage(1) }} /></div></Field>
        <Field label={translate("Unit kerja")}><select value={unit} onChange={(e) => { setUnit(e.target.value); setPage(1) }}><option value="">{translate("Semua unit")}</option>{units.data?.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        <Field label={translate("Status")}><select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}><option value="">{translate("Semua status")}</option><option value="aktif">{translate("Aktif")}</option><option value="cuti">{translate("Cuti")}</option><option value="resign">{translate("Mengundurkan diri")}</option><option value="phk">{translate("PHK")}</option></select></Field>
        <Field label={translate("Jenis kerja")}><select value={employment} onChange={(e) => {setPage(1);setEmployment(e.target.value)}}><option value="">{translate("Semua jenis")}</option>{['PKWTT','PKWT','harian','magang','relawan'].map((value) => <option key={value}>{value}</option>)}</select></Field>
        {me.role === 'admin_hr' && <label className="button upload"><Upload size={17} /> {importer.isPending ? 'Mengimpor…' : 'Impor Excel'}<input aria-label={translate("Impor Excel")} type="file" accept=".xlsx" disabled={importer.isPending || preview.isPending} onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) { importer.reset(); preview.mutate(file) }
          e.target.value = ''
        }} /></label>}
      </div>
      {preview.error && <Failure error={preview.error} />}
      {preview.isPending && <p role="status">{translate("Memeriksa isi Excel…")}</p>}
      {preview.data && <section className="stack">
        <h2>{translate("Pratinjau impor Excel")}</h2>
        <Table headings={[translate("Baris"), translate("Nomor"), translate("Nama"), translate("Validasi")]} numeric={[0]} rows={preview.data.map((row) => ({ id: String(row.row), cells: [
          row.row, row.employee_no, row.name, row.issues.length ? <span className="badge red">{row.issues.join(' · ')}</span> : 'Siap diimpor',
        ] }))} />
        <div className="actions"><button className="primary" disabled={!preview.data.length || preview.data.some((row) => row.issues.length > 0)} onClick={() => setConfirm(true)}>{translate("Konfirmasi impor")}</button><button onClick={() => { preview.reset(); setFile(undefined) }}>{translate("Batal")}</button></div>
        <ConfirmDialog open={confirm} title={translate("Impor karyawan?")} description={`${preview.data.length} baris siap ditambahkan.`} busy={importer.isPending} onCancel={() => setConfirm(false)} onConfirm={() => importer.mutate()} />
      </section>}
      {importer.error && <Failure error={importer.error} />}
      {importer.isSuccess && <p role="status">{translate("Impor selesai.")}</p>}
      <Data query={units}>{({ data: unitRows }) => <Data query={query}>{({ data, meta }) => <>
        <DataTable serverPage rows={data} name="karyawan.csv" empty={translate("Karyawan tidak ditemukan")} action={add} columns={[
          { title: 'Karyawan', value: (item) => item.full_name, render: (item) => <div className="person"><span className="avatar">{initials(item.full_name)}</span><span><strong>{item.full_name}</strong><small>{item.employee_no}</small></span></div> },
          { title: 'Unit kerja', value: (item) => unitRows.find((entry) => entry.id === item.org_unit_id)?.name ?? '—' },
          { title: 'Hubungan kerja', value: (item) => item.employment_type },
          { title: 'Status', value: (item) => item.status, render: (item) => <Badge value={item.status} /> },
          { title: 'Tindakan', value: () => '', csv: false, render: (item) => <ArrowLink to={`/admin/karyawan/${item.id}`}>{translate("Detail")}</ArrowLink> },
        ]} />
        {meta.total > meta.per_page && <div className="pagination"><button disabled={page <= 1} onClick={() => setPage(page - 1)}>{translate("Sebelumnya")}</button><span>{translate("Halaman")} {page} {translate("dari")} {Math.ceil(meta.total / meta.per_page)}</span><button disabled={page * meta.per_page >= meta.total} onClick={() => setPage(page + 1)}>{translate("Selanjutnya")}</button></div>}
      </>}</Data>}</Data>
    </section>
  </>
}

export function EmployeeDetail() {
  const { id = '' } = useParams()
  const me = useSession()
  const query = useQuery({ queryKey: ['employee', id], queryFn: () => getEmployee(id), enabled: id !== 'baru' })
  const [edit, setEdit] = useState(false)
  if (id === 'baru' && me.role !== 'admin_hr') return <Heading title={translate("Akses terbatas")} />
  if (id === 'baru') return <EmployeeForm />
  return <Data query={query}>{(person) => edit ? <EmployeeForm person={person} onDone={() => setEdit(false)} /> : <>
    <Heading title={person.full_name} description={person.employee_no} action={me.role === 'admin_hr' && <button onClick={() => setEdit(true)}>{translate("Ubah data")}</button>} />
    <EmployeeTabs key={person.id} person={person} />
    <ArrowLink to="/admin/karyawan">{translate("Kembali ke direktori")}</ArrowLink>
  </>}</Data>
}

const detailTabs = ['Profil', 'Pekerjaan', 'Kontrak', 'Gaji & Bank', 'Kehadiran', 'Cuti', 'Dokumen']
function EmployeeTabs({ person }: { person: Employee }) {
  const me = useSession()
  const [tab, setTab] = useState('Profil')
  const permitted = detailTabs.filter((item) => item !== 'Gaji & Bank' || me.role !== 'manajer')
  const contracts = useQuery({ queryKey: ['contracts', person.id], queryFn: () => getContracts(person.id), enabled: tab === 'Kontrak' })
  const attendance = useQuery({ queryKey: ['attendance', person.id], queryFn: () => getAttendance({ employee_id: person.id }), enabled: tab === 'Kehadiran' })
  const leave = useQuery({ queryKey: ['leaves', person.id], queryFn: () => getLeaves({ employee_id: person.id }), enabled: tab === 'Cuti' })
  const balance = useQuery({ queryKey: ['balances', person.id], queryFn: () => getBalances(person.id), enabled: tab === 'Cuti' })
  const units = useQuery({ queryKey: ['units'], queryFn: getUnits, enabled: tab === 'Pekerjaan' })
  const positions = useQuery({ queryKey: ['positions'], queryFn: getPositions, enabled: tab === 'Pekerjaan' })
  return <section className="panel section"><nav className="actions" aria-label={translate("Bagian data karyawan")}>{permitted.map((item) =>
    <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</nav>
    <h2>{tab}</h2>
    {tab === 'Profil' && <dl className="summary">
      <div><dt>{translate("Tanggal lahir")}</dt><dd>{date(person.birth_date)}</dd></div><div><dt>{translate("Email")}</dt><dd>{person.email ?? '—'}</dd></div>
      <div><dt>{translate("NIK")}</dt><dd><MaskedText value={person.nik_masked} /></dd></div>
    </dl>}
    {tab === 'Pekerjaan' && <Data query={units}>{({ data: unitRows }) => <Data query={positions}>{({ data: positionRows }) => <dl className="summary">
      <div><dt>{translate("Status")}</dt><dd><Badge value={person.status} /></dd></div><div><dt>{translate("Hubungan kerja")}</dt><dd>{person.employment_type}</dd></div><div><dt>{translate("Tanggal mulai")}</dt><dd>{date(person.join_date)}</dd></div>
      <div><dt>{translate("Unit")}</dt><dd>{unitRows.find((item) => item.id === person.org_unit_id)?.name ?? '—'}</dd></div>
      <div><dt>{translate("Jabatan")}</dt><dd>{positionRows.find((item) => item.id === person.position_id)?.name ?? '—'}</dd></div>
    </dl>}</Data>}</Data>}
    {tab === 'Kontrak' && <Data query={contracts}>{({ data }) => <Table headings={[translate("Jenis"),translate("Mulai"),translate("Berakhir"),translate("Peringatan")]} rows={data.map((item) => ({ id: item.id, cells: [item.type, date(item.start_date), date(item.end_date), item.warning ?? '—'] }))} />}</Data>}
    {tab === 'Gaji & Bank' && <dl className="summary"><div><dt>{translate("NPWP")}</dt><dd><MaskedText value={person.npwp_masked} /></dd></div>
      <div><dt>{translate("Bank")}</dt><dd>{person.bank_name ?? '—'}</dd></div><div><dt>{translate("Rekening")}</dt><dd><MaskedText value={person.bank_account_masked} /></dd></div></dl>}
    {tab === 'Gaji & Bank' && <PayItems person={person} />}
    {tab === 'Kehadiran' && <Data query={attendance}>{({ data }) => <Table headings={[translate("Tanggal"),translate("Masuk"),translate("Pulang"),translate("Status")]} rows={data.map((item) => ({ id: item.id, cells: [date(item.date), time(item.check_in_at), time(item.check_out_at), <Badge value={item.status} />] }))} />}</Data>}
    {tab === 'Cuti' && <><Data query={balance}>{({ data }) => data.length ? <dl className="summary">{data.map((item) => <div key={item.leave_type_id}><dt>{translate("Saldo")} {item.year}</dt><dd>{item.remaining} {translate("hari")}</dd></div>)}</dl> : <Empty title={translate("Belum ada saldo cuti")} />}</Data>
      <Data query={leave}>{({ data }) => <Table headings={[translate("Mulai"),translate("Selesai"),translate("Status")]} rows={data.map((item) => ({ id: item.id, cells: [date(item.start_date), date(item.end_date), <Badge value={item.status} />] }))} />}</Data></>}
    {tab === 'Dokumen' && <Empty title={translate("Belum ada dokumen")} description={translate("Dokumen karyawan akan tampil setelah tersedia melalui API organisasi.")} />}
  </section>
}

function EmployeeForm({ person, onDone }: { person?: Employee; onDone?: () => void }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const units = useQuery({ queryKey: ['units'], queryFn: getUnits })
  const positions = useQuery({ queryKey: ['positions'], queryFn: getPositions })
  const locations = useQuery({ queryKey: ['locations'], queryFn: getLocations })
  const managers = useQuery({ queryKey: ['employees', 'atasan'], queryFn: () => getEmployees({ status: 'aktif', per_page: 100 }) })
  const projects = useQuery({ queryKey: ['projects'], queryFn: getProjects })
  const [unit, setUnit] = useState(person?.org_unit_id ?? '')
  const [step, setStep] = useState(0)
  const mutation = useMutation({
    mutationFn: (input: EmployeeInput) => saveEmployee(input, person?.id),
    onSuccess: async (result) => {
      await Promise.all([client.invalidateQueries({ queryKey: ['employees'] }), client.invalidateQueries({ queryKey: ['employee', result.id] })])
      if (onDone) onDone()
      else navigate(`/admin/karyawan/${result.id}`)
    },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const current = Array.from(form.elements).filter((element): element is HTMLInputElement | HTMLSelectElement =>
      (element instanceof HTMLInputElement || element instanceof HTMLSelectElement) && element.getClientRects().length > 0)
    if (current.some((element) => !element.reportValidity())) return
    if (step < 3) return setStep(step + 1)
    const values = Object.fromEntries(new FormData(form)) as unknown as EmployeeInput
    // NIK, NPWP, rekening, atasan: kosong berarti tidak diubah (nilai lama tersimpan terenkripsi di mesin).
    for (const key of ['nik', 'npwp', 'bank_name', 'bank_account', 'manager_id', 'project_id'] as const) if (!values[key]) delete values[key]
    mutation.mutate({ ...values, email: values.email || null })
  }
  const textFields = [
    ['employee_no', 'Nomor karyawan', 'text'], ['full_name', 'Nama lengkap', 'text'], ['email', 'Email', 'email'],
    ['phone_wa', 'Nomor WhatsApp', 'tel'], ['birth_date', 'Tanggal lahir', 'date'], ['join_date', 'Tanggal mulai', 'date'], ['ptkp_status', 'Status PTKP', 'text'],
  ] as const
  return <>
    <Heading title={person ? 'Ubah data karyawan' : 'Tambah karyawan'} />
    <section className="panel section"><Data query={units}>{(unitList) => <Data query={positions}>{(positionList) => <Data query={locations}>{(locationList) =>
      <form className="form-grid wizard" onSubmit={submit} noValidate>
        <p className="wizard-step">{translate("Langkah")} {step + 1} {translate("dari 4 ·")} {['Data pribadi','Hubungan kerja','Penempatan','Pajak dan konfirmasi'][step]}</p>
        <div hidden={step !== 0} className="form-grid wizard-step">
        {textFields.filter(([name]) => !['join_date','ptkp_status'].includes(name)).map(([name, label, type]) => <Field key={name} label={label} field={name} error={mutation.error}><input name={name} type={type} defaultValue={person?.[name] ?? ''} required={name !== 'email' && name !== 'phone_wa'} /></Field>)}
        <Field label={translate("Jenis kelamin")} field="gender" error={mutation.error}><select name="gender" defaultValue={person?.gender}><option value="L">{translate("Laki-laki")}</option><option value="P">{translate("Perempuan")}</option></select></Field>
        </div><div hidden={step !== 2} className="form-grid wizard-step">
        <Field label={translate("Unit kerja")} field="org_unit_id" error={mutation.error}><select name="org_unit_id" value={unit} onChange={(e) => setUnit(e.target.value)} required><option value="">{translate("Pilih unit")}</option>{unitList.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        <Field label={translate("Jabatan")} field="position_id" error={mutation.error}><select key={unit} name="position_id" defaultValue={person?.org_unit_id === unit ? person?.position_id : ''} required><option value="">{translate("Pilih jabatan")}</option>{positionList.data.filter((item) => item.org_unit_id === unit).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        {!!projects.data?.data.length && <Field label={translate("Proyek/program (penanggung biaya)")} field="project_id" error={mutation.error}><select name="project_id" defaultValue={(person as { project_id?: string } | undefined)?.project_id ?? ''}><option value="">—</option>{projects.data.data.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        <Field label={translate("Lokasi kerja")} field="work_location_id" error={mutation.error}><select name="work_location_id" defaultValue={person?.work_location_id} required>{locationList.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        </div><div hidden={step !== 1} className="form-grid wizard-step">
        <Field label={translate("Tanggal mulai")} field="join_date" error={mutation.error}><input name="join_date" type="date" defaultValue={person?.join_date} required /></Field>
        <Field label={translate("Hubungan kerja")} field="employment_type" error={mutation.error}><select name="employment_type" defaultValue={person?.employment_type}>{['PKWTT','PKWT','harian','magang','relawan'].map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label={translate("Status")} field="status" error={mutation.error}><select name="status" defaultValue={person?.status}>{['aktif','cuti','resign','phk'].map((value) => <option key={value}>{value}</option>)}</select></Field>
        </div><div hidden={step !== 3} className="form-grid wizard-step">
        <Field label={translate("Status PTKP")} field="ptkp_status" error={mutation.error}><input name="ptkp_status" defaultValue={person?.ptkp_status} placeholder={translate("TK/0")} required /></Field>
        <Field label={translate("NIK (16 digit)")} field="nik" error={mutation.error}><input name="nik" inputMode="numeric" pattern="[0-9]{16}" autoComplete="off" placeholder={person ? translate("Kosongkan bila tidak diubah") : ''} /></Field>
        <Field label={translate("NPWP")} field="npwp" error={mutation.error}><input name="npwp" inputMode="numeric" autoComplete="off" placeholder={person?.npwp_masked ? translate("Kosongkan bila tidak diubah") : ''} /></Field>
        <Field label={translate("Nama bank")} field="bank_name" error={mutation.error}><input name="bank_name" defaultValue={person?.bank_name ?? ''} placeholder="BSI, BCA, BRI…" /></Field>
        <Field label={translate("Nomor rekening")} field="bank_account" error={mutation.error}><input name="bank_account" inputMode="numeric" autoComplete="off" placeholder={person?.bank_account_masked ? translate("Kosongkan bila tidak diubah") : ''} /></Field>
        <Field label={translate("Atasan langsung")} field="manager_id" error={mutation.error}><select name="manager_id" defaultValue={person?.manager_id ?? ''}><option value="">{translate("— Belum ada —")}</option>
          {managers.data?.data.filter((item) => item.id !== person?.id).map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></Field>
        <p className="wide">{translate("Periksa data yang telah Anda isi sebelum menyimpan.")}</p>
        </div>
        {mutation.error && <Failure error={mutation.error} />}
        <div className="actions"><button className="primary" disabled={mutation.isPending}>{step === 3 ? 'Simpan' : 'Lanjut'}</button>{step > 0 && <button type="button" onClick={() => setStep(step - 1)}>{translate("Langkah sebelumnya")}</button>}{onDone ? <button type="button" onClick={onDone}>{translate("Batal")}</button> : <Link className="button" to="/admin/karyawan">{translate("Batal")}</Link>}</div>
      </form>
    }</Data>}</Data>}</Data></section>
  </>
}

export function Contracts() {
  const [expiring, setExpiring] = useState(false)
  const query = useQuery({ queryKey: ['contracts', expiring], queryFn: () => getContracts(undefined, expiring ? 60 : undefined) })
  const people = useQuery({ queryKey: ['employees'], queryFn: () => getEmployees() })
  return <><Heading title={translate("Kontrak kerja")} action={<label className="check"><input type="checkbox" checked={expiring} onChange={(e) => setExpiring(e.target.checked)} /> {translate("Berakhir dalam 60 hari")}</label>} />
    <section className="panel section"><Data query={people}>{(employees) => <Data query={query}>{({ data }) => <>
      {data.filter((item) => item.type === 'PKWT' && item.warning).map((item) => <p key={item.id} className={`contract-banner ${item.days_to_end !== null && item.days_to_end <= 7 ? 'red' : 'amber'}`}>{employees.data.find((entry) => entry.id === item.employee_id)?.full_name ?? 'Karyawan'} · {item.warning}</p>)}
      <Table headings={[translate("Karyawan"), translate("Jenis"), translate("Mulai"), translate("Berakhir"), translate("Sisa hari"), translate("Peringatan")]} numeric={[4]} rows={data.filter((item) => item.type === 'PKWT').map((item) => ({
      id: item.id, cells: [employees.data.find((entry) => entry.id === item.employee_id)?.full_name ?? '—', item.type, date(item.start_date), date(item.end_date), item.days_to_end ?? '—', item.warning ?? '—'],
    }))} /></>}</Data>}</Data></section>
  </>
}

/** Gaji pokok, tunjangan, dan potongan tetap. BPJS dan PPh 21 dihitung mesin, jadi tidak muncul di sini. */
function PayItems({ person }: { person: Employee }) {
  const me = useSession()
  const client = useQueryClient()
  const components = useQuery({ queryKey: ['components'], queryFn: getComponents })
  const items = useQuery({ queryKey: ['pay-items', person.id], queryFn: () => getPayItems(person.id) })
  const save = useMutation({
    mutationFn: (rows: { component_id: string; amount: number }[]) => savePayItems(person.id, rows),
    onSuccess: () => client.invalidateQueries({ queryKey: ['pay-items', person.id] }),
  })
  const editable = me.role === 'admin_hr'
  if (components.isPending || items.isPending) return <Loading />
  if (components.error || items.error) return <Failure error={(components.error ?? items.error)!} retry={() => { void components.refetch(); void items.refetch() }} />
  const manual = components.data.data.filter((item) => !item.system)
  const amount = (id: string) => items.data.data.find((item) => item.component_id === id)?.amount ?? 0
  return <div className="stack"><h3>{translate("Gaji dan potongan tetap")}</h3>
    <p>{translate("Angka ini dipakai setiap kali payroll dihitung. BPJS dan PPh 21 dihitung otomatis oleh mesin.")}</p>
    {!items.data.data.length && <p className="contract-banner amber">{translate("Belum ada gaji pokok. Payroll karyawan ini akan bernilai Rp0 sampai diisi.")}</p>}
    <form className="form-grid" key={items.dataUpdatedAt} onSubmit={(e) => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      save.mutate(manual.map((item) => ({ component_id: item.id, amount: Math.max(0, Math.round(Number(data.get(item.id) || 0))) })))
    }}>
      {manual.map((item) => <Field key={item.id} label={`${item.name} (${item.kind})`}>
        <input name={item.id} type="number" min="0" step="1" inputMode="numeric" defaultValue={amount(item.id) || ''} placeholder="0" disabled={!editable} /></Field>)}
      {save.error && <Failure error={save.error} />}
      {save.isSuccess && <p role="status" className="wide">{translate("Tersimpan.")}</p>}
      {editable && <div className="actions"><button className="primary" disabled={save.isPending}>{translate(save.isPending ? 'Menyimpan…' : 'Simpan gaji')}</button></div>}
    </form>
  </div>
}
