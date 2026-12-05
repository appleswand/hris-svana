import { translate } from '../i18n'
import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createCredential, createProject, deleteCredential, deleteVariablePay, getCredentials, getOwnerAnalytics, getProjects, getVariablePay, saveVariablePay,
  type ProjectKind } from '../api/modules'
import { getEmployees } from '../api/employees'
import { getComponents } from '../api/payroll'
import { useSession } from '../components/session'
import { Badge, Data, Failure, Field, Heading, Table } from '../components/ui'
import { date, localToday, periodLabel, rupiah } from '../format'

const KINDS: Record<ProjectKind, string> = { proyek: 'Proyek', program: 'Program', outlet: 'Outlet/cabang', kelas: 'Kelas/rombel' }
const useActive = () => useQuery({ queryKey: ['employees', 'aktif-100'], queryFn: () => getEmployees({ status: 'aktif', per_page: 100 }) })

/** Proyek, program, outlet, atau kelas: penanggung biaya SDM untuk analitik dan anggaran. */
export function Projects() {
  const me = useSession()
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['projects'], queryFn: getProjects })
  const create = useMutation({ mutationFn: createProject, onSuccess: () => client.invalidateQueries({ queryKey: ['projects'] }) })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const budget = String(data.get('monthly_budget') ?? '')
    create.mutate({ name: String(data.get('name')), kind: data.get('kind') as ProjectKind, monthly_budget: budget ? Number(budget) : null }, { onSuccess: () => form.reset() })
  }
  return <><Heading title="Proyek dan program" description="Untuk mengelompokkan biaya SDM: proyek (kontraktor), program (yayasan), outlet (usaha dagang), atau kelas (sekolah)." />
    {me.role === 'admin_hr' && <section className="panel section"><h2>{translate('Tambah')}</h2><form className="form-grid" onSubmit={submit}>
      <Field label="Nama" field="name" error={create.error}><input name="name" required maxLength={120} /></Field>
      <Field label="Jenis" field="kind" error={create.error}><select name="kind">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{translate(v)}</option>)}</select></Field>
      <Field label="Anggaran SDM per bulan (Rp, opsional)" field="monthly_budget" error={create.error}><input name="monthly_budget" type="number" min="0" step="1" /></Field>
      {create.error && <Failure error={create.error} />}
      <div className="actions"><button className="primary" disabled={create.isPending}>{translate('Simpan')}</button></div>
    </form></section>}
    <section className="panel section"><Data query={query} empty="Belum ada proyek atau program">{({ data }) => <Table
      headings={[translate('Nama'), translate('Jenis'), translate('Anggaran/bulan')]} numeric={[2]}
      rows={data.map((p) => ({ id: p.id, cells: [p.name, translate(KINDS[p.kind]), p.monthly_budget === null ? '—' : rupiah(p.monthly_budget)] }))} />}</Data></section>
  </>
}

/** Komisi, honor per jam, upah borongan: jumlah × tarif per karyawan per periode, ikut dihitung saat payroll. */
export function VariablePay() {
  const client = useQueryClient()
  const [period, setPeriod] = useState(localToday().slice(0, 7))
  const rows = useQuery({ queryKey: ['variable-pay', period], queryFn: () => getVariablePay(period) })
  const people = useActive()
  const parts = useQuery({ queryKey: ['components'], queryFn: getComponents })
  const projects = useQuery({ queryKey: ['projects'], queryFn: getProjects })
  const refresh = () => client.invalidateQueries({ queryKey: ['variable-pay', period] })
  const save = useMutation({ mutationFn: saveVariablePay, onSuccess: refresh })
  const remove = useMutation({ mutationFn: deleteVariablePay, onSuccess: refresh })
  const earnings = parts.data?.data.filter((c) => c.kind === 'pendapatan' && !c.system) ?? []
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    save.mutate([{ period, employee_id: String(data.get('employee_id')), component_id: String(data.get('component_id')), quantity: Number(data.get('quantity')),
      rate: Number(data.get('rate')), description: String(data.get('description') ?? ''), project_id: String(data.get('project_id') ?? '') || null }], { onSuccess: () => form.reset() })
  }
  return <><Heading title="Upah variabel" description="Komisi, honor per jam (guru, tenaga medis), atau upah borongan. Dihitung sebagai jumlah × tarif dan masuk slip periode ini." />
    <section className="panel section"><div className="filters">
      <Field label="Periode"><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field></div>
      <form className="form-grid" onSubmit={submit}>
        <Field label="Karyawan"><select name="employee_id" required>{people.data?.data.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></Field>
        <Field label="Jenis"><select name="component_id" required>{earnings.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Jumlah (jam, unit, atau 1)"><input name="quantity" type="number" min="0.01" step="any" required /></Field>
        <Field label="Tarif (Rp)"><input name="rate" type="number" min="0" step="1" required /></Field>
        <Field label="Keterangan"><input name="description" maxLength={200} placeholder={translate('Contoh: 12 jam mengajar kelas 7')} /></Field>
        <Field label="Proyek/program (opsional)"><select name="project_id" defaultValue=""><option value="">—</option>{projects.data?.data.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        {save.error && <Failure error={save.error} />}
        <div className="actions"><button className="primary" disabled={save.isPending}>{translate('Tambah baris')}</button></div>
      </form>
    </section>
    {remove.error && <Failure error={remove.error} />}
    <section className="panel section"><h2>{periodLabel(period)}</h2><Data query={rows} empty="Belum ada upah variabel di periode ini">{({ data }) => <Table
      headings={[translate('Karyawan'), translate('Jenis'), translate('Jumlah × tarif'), translate('Total'), translate('Tindakan')]} numeric={[3]}
      rows={data.map((v) => ({ id: v.id, cells: [v.employee_name ?? '—', `${v.component_name ?? ''}${v.description ? ` · ${v.description}` : ''}`,
        `${v.quantity.toLocaleString('id-ID')} × ${rupiah(v.rate)}`, rupiah(v.amount), <button disabled={remove.isPending} onClick={() => remove.mutate(v.id)}>{translate('Hapus')}</button>] }))} />}</Data></section>
  </>
}

/** STR, SIP, sertifikat, SIM: masa berlaku dipantau radar kepatuhan. */
export function Credentials() {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['credentials'], queryFn: getCredentials })
  const people = useActive()
  const refresh = () => client.invalidateQueries({ queryKey: ['credentials'] })
  const create = useMutation({ mutationFn: createCredential, onSuccess: refresh })
  const remove = useMutation({ mutationFn: deleteCredential, onSuccess: refresh })
  const today = localToday()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    create.mutate({ employee_id: String(data.get('employee_id')), name: String(data.get('name')), number: String(data.get('number') ?? '') || undefined,
      expires_on: String(data.get('expires_on') ?? '') || undefined }, { onSuccess: () => form.reset() })
  }
  return <><Heading title="Lisensi profesi" description="STR, SIP, sertifikat kompetensi, SIM. Radar kepatuhan mengingatkan 60 hari sebelum habis." />
    <section className="panel section"><form className="form-grid" onSubmit={submit}>
      <Field label="Karyawan"><select name="employee_id" required>{people.data?.data.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></Field>
      <Field label="Nama lisensi" field="name" error={create.error}><input name="name" required maxLength={80} placeholder="STR, SIP, …" /></Field>
      <Field label="Nomor"><input name="number" maxLength={60} /></Field>
      <Field label="Berlaku sampai" field="expires_on" error={create.error}><input name="expires_on" type="date" /></Field>
      {create.error && <Failure error={create.error} />}
      <div className="actions"><button className="primary" disabled={create.isPending}>{translate('Simpan')}</button></div>
    </form></section>
    {remove.error && <Failure error={remove.error} />}
    <section className="panel section"><Data query={query} empty="Belum ada lisensi">{({ data }) => <Table
      headings={[translate('Karyawan'), translate('Lisensi'), translate('Berlaku sampai'), translate('Status'), translate('Tindakan')]}
      rows={data.map((k) => ({ id: k.id, cells: [k.employee_name ?? '—', `${k.name}${k.number ? ` · ${k.number}` : ''}`, date(k.expires_on),
        <Badge value={!k.expires_on ? 'aktif' : k.expires_on < today ? 'kritis' : k.expires_on <= addDaysIso(today, 60) ? 'peringatan' : 'aktif'} />,
        <button disabled={remove.isPending} onClick={() => remove.mutate(k.id)}>{translate('Hapus')}</button>] }))} />}</Data></section>
  </>
}
const addDaysIso = (iso: string, days: number) => new Date(Date.parse(iso + 'T00:00:00Z') + days * 86_400_000).toISOString().slice(0, 10)

/** Ringkasan untuk Pemilik: biaya SDM, anggaran, lembur, kehadiran, perputaran karyawan. */
export function OwnerAnalytics() {
  const [period, setPeriod] = useState(localToday().slice(0, 7))
  const query = useQuery({ queryKey: ['owner-analytics', period], queryFn: () => getOwnerAnalytics(period) })
  return <><Heading title="Analitik Pemilik" description="Biaya SDM dari payroll yang sudah dihitung, dibanding anggaran, dan tren yang perlu diperhatikan." />
    <div className="filters"><Field label="Periode"><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field></div>
    <Data query={query}>{(a) => <>
      <div className="stats-grid">
        <article className="panel stat"><p>{translate('Biaya SDM')}</p><strong>{rupiah(a.total_cost)}</strong><small>{a.payroll_status ? translate('Gaji bruto + BPJS perusahaan') : translate('Payroll periode ini belum dihitung')}</small></article>
        <article className="panel stat"><p>{translate('Karyawan aktif')}</p><strong>{a.headcount}</strong><small>{translate('Termasuk yang sedang cuti')}</small></article>
        <article className="panel stat"><p>{translate('Kehadiran')}</p><strong>{a.attendance_rate === null ? '—' : `${a.attendance_rate}%`}</strong><small>{a.late_rate === null ? '' : `${translate('Terlambat')} ${a.late_rate}%`}</small></article>
        <article className="panel stat"><p>{translate('Perputaran 12 bulan')}</p><strong>{a.turnover_12m}%</strong><small>{translate('Karyawan yang keluar')}</small></article>
      </div>
      <section className="panel section"><h2>{translate('Biaya per unit')}</h2><Table headings={[translate('Unit'), translate('Orang'), translate('Biaya')]} numeric={[1, 2]}
        empty={translate('Belum ada payroll yang dihitung')} rows={a.by_unit.map((u) => ({ id: u.name, cells: [u.name, u.people, rupiah(u.cost)] }))} /></section>
      <section className="panel section"><h2>{translate('Proyek dan program dibanding anggaran')}</h2><Table headings={[translate('Nama'), translate('Biaya'), translate('Anggaran'), translate('Pemakaian')]} numeric={[1, 2]}
        empty={translate('Belum ada proyek atau program')} rows={a.by_project.map((p) => ({ id: p.id, cells: [p.name, rupiah(p.cost), p.budget === null ? '—' : rupiah(p.budget),
          p.budget ? <span className={`badge ${p.cost > p.budget ? 'red' : p.cost > 0.9 * p.budget ? 'amber' : 'green'}`}>{Math.round(100 * p.cost / p.budget)}%</span> : '—'] }))} /></section>
      <section className="panel section"><h2>{translate('Jam lembur 6 bulan terakhir')}</h2><Table headings={[translate('Periode'), translate('Jam')]} numeric={[1]}
        rows={a.overtime_hours.map((o) => ({ id: o.period, cells: [periodLabel(o.period), o.hours.toLocaleString('id-ID')] }))} /></section>
    </>}</Data>
  </>
}
