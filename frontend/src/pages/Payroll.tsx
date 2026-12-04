import {ResultPages} from '../components/Pagination'
import {useScopedPage} from '../components/use-scoped-page'
import { translate } from '../i18n'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { createPayroll, getAnomalies, getBankFile, getComponents, getJournal, getMyPayslips, getPayroll, getPayslip, getReport, getRunPayslips, processPayroll, resolveAnomaly, updatePayComponent } from '../api/payroll'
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
  const [thr, setThr] = useState(false)
  const query = useQuery({ queryKey: ['payroll'], queryFn: getPayroll })
  const create = useMutation({ mutationFn: createPayroll, onSuccess: async (run) => {
    setId(run.id); await client.invalidateQueries({ queryKey: ['payroll'] })
  } })
  const edit = me.role === 'admin_hr'
  // Pemilik bisa menyetujui (mengunci) payroll yang dihitung Admin HR: pemisahan tugas.
  const approver = me.role === 'admin_hr' || me.role === 'owner'
  return <>
    <Heading title={translate("Penggajian")} description={translate("Kelola dan tinjau penggajian per periode.")} />
    <section className="panel section"><h2>{edit ? '1. Pilih periode' : 'Periode penggajian'}</h2>
      {edit && <form className="filters" onSubmit={(e) => { e.preventDefault(); create.mutate({ period, include_thr: thr }) }}>
        <Field label={translate("Periode baru")} field="period" error={create.error}><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} required /></Field>
        <label className="check"><input type="checkbox" checked={thr} onChange={(e) => setThr(e.target.checked)} /> {translate("Bayarkan THR di periode ini")}</label>
        <button className="primary" disabled={create.isPending}>{translate("Buat periode")}</button>
      </form>}
      {create.error && <Failure error={create.error} />}
      <Data query={query}>{({ data }) => <>
        <Table headings={[translate("Periode"),translate("Status"),translate("Karyawan"),translate("Gaji bersih"),translate("Tindakan")]} numeric={[2,3]} rows={data.map((run) => ({
          id: run.id, cells: [periodLabel(run.period), <Badge value={run.status} />, run.employee_count, rupiah(run.total_net), <button onClick={() => setId(run.id)}>{translate("Lihat periode")}</button>],
        }))} />
        {data.find((item) => item.id === id) && <PayrollRunPanel key={id} run={data.find((item) => item.id === id)!} edit={edit} approver={approver} userId={me.user_id} />}
      </>}</Data>
    </section>
  </>
}

function PayrollRunPanel({ run, edit, approver, userId }: { run: PayrollRun; edit: boolean; approver: boolean; userId: string }) {
  const client = useQueryClient()
  const [step, setStep] = useState(edit && run.status === 'draf' ? 2 : 3)
  const [confirm, setConfirm] = useState(false)
  const anomalies = useQuery({ queryKey: ['anomalies', run.id], queryFn: () => getAnomalies(run.id) })
  const [listPage,setListPage]=useScopedPage(run.id)
  const slips = useQuery({ queryKey: ['run-slips', run.id,listPage], queryFn: () => getRunPayslips(run.id,listPage), enabled: step === 3 })
  const people = useQuery({ queryKey: ['employees'], queryFn: () => getEmployees(), enabled: step === 3 })
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ['payroll'] }), client.invalidateQueries({ queryKey: ['anomalies', run.id] }), client.invalidateQueries({ queryKey: ['run-slips', run.id] })])
  const mutation = useMutation({ mutationFn: async (action: 'calculate' | 'lock' | 'send-payslips' | 'bank' | 'journal') => {
    if (action === 'bank') return getBankFile(run.id)
    if (action === 'journal') return getJournal(run.id)
    await processPayroll(run.id, action)
  }, onSuccess: async (_, action) => {
    await refresh()
    if (action === 'calculate') setStep(3)
    if (action === 'lock') setConfirm(false)
  } })
  const resolve = useMutation({ mutationFn: resolveAnomaly, onSuccess: refresh })
  const blocked = !anomalies.data || anomalies.data.data.some((item) => item.severity === 'kritis' && !item.resolved)
  const locked = run.status === 'dikunci' || run.status === 'dibayar'
  const selfCalculated = !!run.calculated_by && run.calculated_by === userId
  return <section className="section run"><div className="section-head"><h2>{periodLabel(run.period)}</h2><Badge value={run.status} /></div>
    <nav className="actions" aria-label={translate("Langkah penggajian")}>{['Hitung','Tinjau','Anomali','Selesaikan'].map((label, i) => <button key={label} aria-current={step === i + 2 ? 'step' : undefined} onClick={() => { mutation.reset(); setStep(i + 2) }}>{i + 2}. {label}</button>)}</nav>
    {mutation.error && <Failure error={mutation.error} />}
    {resolve.error && <Failure error={resolve.error} />}
    {mutation.isSuccess && mutation.variables === 'send-payslips' && <p role="status">{translate("Permintaan pengiriman slip berhasil.")}</p>}
    {step === 2 && <><h3>{translate("Hitung penggajian")}</h3>{edit && <button className="primary" disabled={mutation.isPending || run.status !== 'draf'} onClick={() => mutation.mutate('calculate')}>{mutation.isPending ? 'Sedang menghitung…' : 'Hitung'}</button>}{mutation.isPending && <progress aria-label={translate("Menghitung penggajian")} />}</>}
    {step === 3 && <><dl className="summary">
      <div><dt>{translate("Bruto")}</dt><dd>{rupiah(run.total_gross)}</dd></div><div><dt>{translate("Gaji bersih")}</dt><dd>{rupiah(run.total_net)}</dd></div>
      <div><dt>{translate("PPh 21")}</dt><dd>{rupiah(run.total_pph21)}</dd></div><div><dt>{translate("BPJS perusahaan")}</dt><dd>{rupiah(run.total_bpjs_company)}</dd></div><div><dt>{translate("BPJS karyawan")}</dt><dd>{rupiah(run.total_bpjs_employee)}</dd></div>
    </dl><ResultPages meta={slips.data?.meta} onPage={setListPage}/><Data query={slips}>{({ data }) => <Table headings={[translate("Karyawan"),translate("Bruto"),translate("Gaji bersih"),translate("PPh 21")]} numeric={[1,2,3]} rows={data.map((slip) => ({
      id: slip.id, cells: [people.data?.data.find((person) => person.id === slip.employee_id)?.full_name ?? '—', rupiah(slip.gross), rupiah(slip.net), rupiah(slip.pph21)],
    }))} />}</Data></>}
    {step === 4 && <Data query={anomalies}>{({ data }) => <Table headings={[translate("Tingkat"),translate("Temuan"),translate("Tindakan")]} rows={data.map((item) => ({
      id: item.id, cells: [<Badge value={item.severity} />, item.message, item.resolved ? 'Selesai' : edit && <button disabled={locked || resolve.isPending} onClick={() => resolve.mutate(item.id)}>{translate("Tandai selesai")}</button>],
    }))} empty={translate("Tidak ada anomali")} />}</Data>}
    {step === 5 && <><div className="actions">
      {approver && <button className="primary" disabled={blocked || selfCalculated || mutation.isPending || !['dihitung','ditinjau'].includes(run.status)} onClick={() => setConfirm(true)}>{translate("Setujui dan kunci")}</button>}
      <button disabled={!locked || mutation.isPending} onClick={() => mutation.mutate('bank')}>{translate("Unduh file transfer bank")}</button>
      <button disabled={!locked || mutation.isPending} onClick={() => mutation.mutate('journal')}>{translate("Unduh jurnal akuntansi")}</button>
      {edit && <button disabled={!locked || mutation.isPending} onClick={() => mutation.mutate('send-payslips')}>{translate("Kirim slip")}</button>}
    </div>{blocked && <p>{translate("Selesaikan peninjauan anomali kritis sebelum mengunci periode.")}</p>}
      {run.calculated_by_name && <p>{translate("Dihitung oleh")} {run.calculated_by_name}{run.include_thr ? ' · termasuk THR' : ''}.</p>}
      {selfCalculated && !locked && <p className="badge amber">{translate("Anda yang menghitung periode ini. Minta Pemilik atau Admin HR lain memeriksa dan mengunci.")}</p>}
      <ConfirmDialog open={confirm} title={translate("Kunci periode penggajian?")} description={periodLabel(run.period)} onCancel={() => setConfirm(false)} onConfirm={() => mutation.mutate('lock')} busy={mutation.isPending} />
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
  return <><Heading title={translate("Komponen gaji")} description={translate("Atribut pendapatan dan potongan.")} />
    <section className="panel section">{update.error && <Failure error={update.error} />}<Data query={query}>{({ data }) => <Table headings={[translate("Komponen"),translate("Jenis"),translate("Kena pajak"),translate("Berulang")]} rows={data.map((item) => ({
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
  return <><Heading title={translate("Laporan")} description={translate("Laporan PPh 21 dan BPJS per periode.")} />
    <section className="panel section"><div className="filters">
      <Field label={translate("Jenis laporan")}><select value={kind} onChange={(e) => setKind(e.target.value === 'bpjs' ? 'bpjs' : 'pph21')}><option value="pph21">{translate("PPh 21")}</option><option value="bpjs">{translate("BPJS")}</option></select></Field>
      <Field label={translate("Periode")}><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field>
      <button disabled={!query.data?.data.length} onClick={() => exportCsv(['Komponen','Jumlah'], query.data?.data.map((item) => [item.name, String(item.amount)]) ?? [], `${kind}-${period}.csv`)}>{translate("Unduh CSV")}</button>
    </div>{period ? <Data query={query}>{({ data }) => <Table headings={[translate("Komponen"),translate("Jumlah")]} numeric={[1]} rows={data.map((item) => ({ id: item.name, cells: [item.name, rupiah(item.amount)] }))} />}</Data> : <Empty title={translate("Pilih periode laporan")} />}</section>
  </>
}

export function Payslips() {
  const me = useSession()
  const [period, setPeriod] = useState('')
  const query = useQuery({ queryKey: ['my-slips', me.employee_id, period],
    queryFn: () => getMyPayslips(me.employee_id ?? '', period), enabled: !!me.employee_id })
  return <><Heading title={translate("Slip gaji")} description={translate("Rincian pendapatan dan potongan Anda.")} />
    <section className="panel section"><Field label={translate("Periode")}><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field>
      {!me.employee_id ? <Empty title={translate("Profil karyawan belum tersedia")} /> : <Data query={query}>{({ data }) => data.length ? data.map((slip) =>
        <PayslipCard key={slip.id} id={slip.id} />) : <Empty title={translate("Belum ada slip untuk periode ini")} action={period && <button onClick={() => setPeriod('')}>{translate("Lihat semua periode")}</button>} />}</Data>}
    </section>
  </>
}

function PayslipCard({ id }: { id: string }) {
  const query = useQuery({ queryKey: ['payslip', id], queryFn: () => getPayslip(id) })
  return <Data query={query}>{(slip) => <article className="stack slip">
    <h2>{periodLabel(slip.period)}</h2><dl className="summary">
      <div><dt>{translate("Pendapatan bruto")}</dt><dd>{rupiah(slip.gross)}</dd></div>
      <div><dt>{translate("PPh 21")}</dt><dd>{rupiah(slip.pph21)}</dd></div><div><dt>{translate("Gaji bersih")}</dt><dd>{rupiah(slip.net)}</dd></div>
    </dl>
    {slip.lines.map((line) => <details key={line.component_id}><summary><span>{line.name} <small>{line.kind}</small></span><strong>{rupiah(line.amount)}</strong></summary><p><strong>{translate("Asal angka ini")}</strong><br />{line.explanation}</p></details>)}
    {slip.pdf_url ? <a className="button" href={slip.pdf_url} download>{translate("Unduh PDF")}</a> : <p>{translate("PDF belum tersedia untuk periode ini.")}</p>}
    <Link className="arrow-link" to="/app">{translate("Kembali ke beranda")}</Link>
  </article>}</Data>
}
