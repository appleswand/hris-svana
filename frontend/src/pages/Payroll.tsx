import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { createPayroll, getAnomalies, getBankFile, getComponents, getMyPayslips, getPayroll, getPayslip, getReport, getRunPayslips, processPayroll, resolveAnomaly, updatePayComponent } from '../api/payroll'
import { getEmployees } from '../api/employees'
import { useSession } from '../components/session'
import { Badge, ConfirmDialog, Data, Empty, Failure, Field, Heading, Table, exportCsv } from '../components/ui'
import { localToday, periodLabel, rupiah } from '../format'
import type { PayrollRun } from '../types'

export function Payroll() {
  const me = useSession()
  const client = useQueryClient()
  const [id, setId] = useState('')
  const [period, setPeriod] = useState(localToday().slice(0, 7))
  const query = useQuery({ queryKey: ['payroll'], queryFn: getPayroll })
  const create = useMutation({ mutationFn: createPayroll, onSuccess: async (run) => {
    setId(run.id); await client.invalidateQueries({ queryKey: ['payroll'] })
  } })
  const edit = me.role === 'admin_hr'
  return <>
    <Heading title="Penggajian" description="Kelola dan tinjau penggajian per periode." />
    <section className="panel section"><h2>{edit ? '1. Pilih periode' : 'Periode penggajian'}</h2>
      {edit && <form className="filters" onSubmit={(e) => { e.preventDefault(); create.mutate(period) }}>
        <Field label="Periode baru" field="period" error={create.error}><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} required /></Field>
        <button className="primary" disabled={create.isPending}>Buat periode</button>
      </form>}
      {create.error && <Failure error={create.error} />}
      <Data query={query}>{({ data }) => <>
        <Table headings={['Periode','Status','Karyawan','Gaji bersih','Tindakan']} numeric={[2,3]} rows={data.map((run) => ({
          id: run.id, cells: [periodLabel(run.period), <Badge value={run.status} />, run.employee_count, rupiah(run.total_net), <button onClick={() => setId(run.id)}>Lihat periode</button>],
        }))} />
        {data.find((item) => item.id === id) && <PayrollRunPanel key={id} run={data.find((item) => item.id === id)!} edit={edit} />}
      </>}</Data>
    </section>
  </>
}

function PayrollRunPanel({ run, edit }: { run: PayrollRun; edit: boolean }) {
  const client = useQueryClient()
  const [step, setStep] = useState(edit && run.status === 'draf' ? 2 : 3)
  const [confirm, setConfirm] = useState(false)
  const anomalies = useQuery({ queryKey: ['anomalies', run.id], queryFn: () => getAnomalies(run.id) })
  const slips = useQuery({ queryKey: ['run-slips', run.id], queryFn: () => getRunPayslips(run.id), enabled: step === 3 })
  const people = useQuery({ queryKey: ['employees'], queryFn: () => getEmployees(), enabled: step === 3 })
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ['payroll'] }), client.invalidateQueries({ queryKey: ['anomalies', run.id] }), client.invalidateQueries({ queryKey: ['run-slips', run.id] })])
  const mutation = useMutation({ mutationFn: async (action: 'calculate' | 'lock' | 'send-payslips' | 'bank') => {
    if (action === 'bank') return getBankFile(run.id)
    await processPayroll(run.id, action)
  }, onSuccess: async (_, action) => {
    await refresh()
    if (action === 'calculate') setStep(3)
    if (action === 'lock') setConfirm(false)
  } })
  const resolve = useMutation({ mutationFn: resolveAnomaly, onSuccess: refresh })
  const blocked = !anomalies.data || anomalies.data.data.some((item) => item.severity === 'kritis' && !item.resolved)
  const locked = run.status === 'dikunci' || run.status === 'dibayar'
  return <section className="section run"><div className="section-head"><h2>{periodLabel(run.period)}</h2><Badge value={run.status} /></div>
    <nav className="actions" aria-label="Langkah penggajian">{['Hitung','Tinjau','Anomali','Selesaikan'].map((label, i) => <button key={label} aria-current={step === i + 2 ? 'step' : undefined} onClick={() => { mutation.reset(); setStep(i + 2) }}>{i + 2}. {label}</button>)}</nav>
    {mutation.error && <Failure error={mutation.error} />}
    {resolve.error && <Failure error={resolve.error} />}
    {mutation.isSuccess && mutation.variables === 'send-payslips' && <p role="status">Permintaan pengiriman slip berhasil.</p>}
    {step === 2 && <><h3>Hitung penggajian</h3>{edit && <button className="primary" disabled={mutation.isPending || run.status !== 'draf'} onClick={() => mutation.mutate('calculate')}>{mutation.isPending ? 'Sedang menghitung…' : 'Hitung'}</button>}{mutation.isPending && <progress aria-label="Menghitung penggajian" />}</>}
    {step === 3 && <><dl className="summary">
      <div><dt>Bruto</dt><dd>{rupiah(run.total_gross)}</dd></div><div><dt>Gaji bersih</dt><dd>{rupiah(run.total_net)}</dd></div>
      <div><dt>PPh 21</dt><dd>{rupiah(run.total_pph21)}</dd></div><div><dt>BPJS perusahaan</dt><dd>{rupiah(run.total_bpjs_company)}</dd></div><div><dt>BPJS karyawan</dt><dd>{rupiah(run.total_bpjs_employee)}</dd></div>
    </dl><Data query={slips}>{({ data }) => <Table headings={['Karyawan','Bruto','Gaji bersih','PPh 21']} numeric={[1,2,3]} rows={data.map((slip) => ({
      id: slip.id, cells: [people.data?.data.find((person) => person.id === slip.employee_id)?.full_name ?? '—', rupiah(slip.gross), rupiah(slip.net), rupiah(slip.pph21)],
    }))} />}</Data></>}
    {step === 4 && <Data query={anomalies}>{({ data }) => <Table headings={['Tingkat','Temuan','Tindakan']} rows={data.map((item) => ({
      id: item.id, cells: [<Badge value={item.severity} />, item.message, item.resolved ? 'Selesai' : edit && <button disabled={locked || resolve.isPending} onClick={() => resolve.mutate(item.id)}>Tandai selesai</button>],
    }))} empty="Tidak ada anomali" />}</Data>}
    {step === 5 && <><div className="actions">
      {edit && <button className="primary" disabled={blocked || mutation.isPending || !['dihitung','ditinjau'].includes(run.status)} onClick={() => setConfirm(true)}>Kunci</button>}
      <button disabled={!locked || mutation.isPending} onClick={() => mutation.mutate('bank')}>Unduh file transfer bank</button>
      {edit && <button disabled={!locked || mutation.isPending} onClick={() => mutation.mutate('send-payslips')}>Kirim slip</button>}
    </div>{blocked && <p>Selesaikan peninjauan anomali kritis sebelum mengunci periode.</p>}
      <ConfirmDialog open={confirm} title="Kunci periode penggajian?" description={periodLabel(run.period)} onCancel={() => setConfirm(false)} onConfirm={() => mutation.mutate('lock')} busy={mutation.isPending} />
    </>}
  </section>
}

export function PayComponents() {
  const me = useSession()
  const query = useQuery({ queryKey: ['components'], queryFn: getComponents })
  const client = useQueryClient()
  const update = useMutation({
    mutationFn: ({ id, input }: { id: string; input: { taxable: boolean; recurring: boolean } }) => updatePayComponent(id, input),
    onSuccess: () => client.invalidateQueries({ queryKey: ['components'] }),
  })
  return <><Heading title="Komponen gaji" description="Atribut pendapatan dan potongan." />
    <section className="panel section">{update.error && <Failure error={update.error} />}<Data query={query}>{({ data }) => <Table headings={['Komponen','Jenis','Kena pajak','Berulang']} rows={data.map((item) => ({
      id: item.id, cells: [item.name, <Badge value={item.kind} />, ...(['taxable','recurring'] as const).map((key) => {
        const value = item[key]
        return me.role === 'admin_hr'
          ? <label className="check"><input type="checkbox" disabled={update.isPending} checked={value} onChange={(e) => update.mutate({
            id: item.id, input: { taxable: item.taxable, recurring: item.recurring, [key]: e.target.checked },
          })} />{value ? 'Ya' : 'Tidak'}</label> : value ? 'Ya' : 'Tidak'
      })],
    }))} />}</Data></section>
  </>
}

export function Reports() {
  const [kind, setKind] = useState<'pph21' | 'bpjs'>('pph21')
  const [period, setPeriod] = useState('2026-11')
  const query = useQuery({ queryKey: ['report', kind, period], queryFn: () => getReport(kind, period), enabled: !!period })
  return <><Heading title="Laporan" description="Laporan PPh 21 dan BPJS per periode." />
    <section className="panel section"><div className="filters">
      <Field label="Jenis laporan"><select value={kind} onChange={(e) => setKind(e.target.value === 'bpjs' ? 'bpjs' : 'pph21')}><option value="pph21">PPh 21</option><option value="bpjs">BPJS</option></select></Field>
      <Field label="Periode"><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field>
      <button disabled={!query.data?.data.length} onClick={() => exportCsv(['Komponen','Jumlah'], query.data?.data.map((item) => [item.name, String(item.amount)]) ?? [], `${kind}-${period}.csv`)}>Unduh CSV</button>
    </div>{period ? <Data query={query}>{({ data }) => <Table headings={['Komponen','Jumlah']} numeric={[1]} rows={data.map((item) => ({ id: item.name, cells: [item.name, rupiah(item.amount)] }))} />}</Data> : <Empty title="Pilih periode laporan" />}</section>
  </>
}

export function Payslips() {
  const me = useSession()
  const [period, setPeriod] = useState('')
  const query = useQuery({ queryKey: ['my-slips', me.employee_id, period],
    queryFn: () => getMyPayslips(me.employee_id ?? '', period), enabled: !!me.employee_id })
  return <><Heading title="Slip gaji" description="Rincian pendapatan dan potongan Anda." />
    <section className="panel section"><Field label="Periode"><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field>
      {!me.employee_id ? <Empty title="Profil karyawan belum tersedia" /> : <Data query={query}>{({ data }) => data.length ? data.map((slip) =>
        <PayslipCard key={slip.id} id={slip.id} />) : <Empty title="Belum ada slip untuk periode ini" action={period && <button onClick={() => setPeriod('')}>Lihat semua periode</button>} />}</Data>}
    </section>
  </>
}

function PayslipCard({ id }: { id: string }) {
  const query = useQuery({ queryKey: ['payslip', id], queryFn: () => getPayslip(id) })
  return <Data query={query}>{(slip) => <article className="stack slip">
    <h2>{periodLabel(slip.period)}</h2><dl className="summary">
      <div><dt>Pendapatan bruto</dt><dd>{rupiah(slip.gross)}</dd></div>
      <div><dt>PPh 21</dt><dd>{rupiah(slip.pph21)}</dd></div><div><dt>Gaji bersih</dt><dd>{rupiah(slip.net)}</dd></div>
    </dl>
    {slip.lines.map((line) => <details key={line.component_id}><summary><span>{line.name} <small>{line.kind}</small></span><strong>{rupiah(line.amount)}</strong></summary><p><strong>Asal angka ini</strong><br />{line.explanation}</p></details>)}
    {slip.pdf_url ? <a className="button" href={slip.pdf_url} download>Unduh PDF</a> : <p>PDF belum tersedia untuk periode ini.</p>}
    <Link className="arrow-link" to="/app">Kembali ke beranda</Link>
  </article>}</Data>
}
