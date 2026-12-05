import { translate } from '../../i18n'
import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getDailyReports, getReportForm, reviewDailyReport, submitDailyReport } from '../../api/daily'
import { getReportSummary } from '../../api/policy'
import { getPerformance } from '../../api/performance'
import { getEmployee } from '../../api/employees'
import { useSession } from '../../components/session'
import { Badge, Data, Empty, Failure, Field, Heading } from '../../components/ui'
import { date, localToday } from '../../format'
import { krSources, type DailyReport, type ReportableKr } from '../../types/draft/phase3'

/** Laporan harian: karyawan mengisi aktivitas + angka KPI; atasan/Admin HR memvalidasi. */
export function DailyReports({ admin = false }: { admin?: boolean }) {
  const me = useSession()
  const reviewer = admin || me.role === 'manajer'
  const [tab, setTab] = useState(admin ? 'Perlu validasi' : 'Laporan saya')
  const tabs = [...(admin ? [] : ['Laporan saya']), ...(reviewer ? ['Perlu validasi', 'Riwayat tim'] : [])]
  return <>
    <Heading title="Laporan harian" description="Aktivitas harian dan angka KPI. Angka baru dihitung ke KPI setelah divalidasi atasan." />
    {tabs.length > 1 && <nav className="actions" aria-label={translate('Bagian laporan harian')}>{tabs.map((t) =>
      <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{translate(t)}</button>)}</nav>}
    {tab === 'Laporan saya' && me.employee_id && <><ReportForm /><ReportList scope="me" /></>}
    {tab === 'Laporan saya' && !me.employee_id && <Empty title="Akun ini belum terhubung dengan data karyawan" />}
    {reviewer && tab !== 'Laporan saya' && <TeamSummary />}
    {tab === 'Perlu validasi' && <ReportList status="diajukan" review />}
    {tab === 'Riwayat tim' && <ReportList />}
  </>
}

function MetricInputs({ krs, values, onChange }: { krs: ReportableKr[]; values: Record<string, string>; onChange: (id: string, value: string) => void }) {
  return <>{krs.map((k) => <Field key={k.key_result_id} label={`${k.title} (${k.unit || 'angka'}) · ${k.objective_title}`}>
    <input type="number" min="0" step="any" inputMode="decimal" value={values[k.key_result_id] ?? ''} onChange={(e) => onChange(k.key_result_id, e.target.value)} />
  </Field>)}</>
}

const toNumbers = (values: Record<string, string>) =>
  Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)]))

function ReportForm() {
  const client = useQueryClient()
  const krs = useQuery({ queryKey: ['report-form'], queryFn: getReportForm })
  const [values, setValues] = useState<Record<string, string>>({})
  const save = useMutation({
    mutationFn: submitDailyReport,
    onSuccess: () => { setValues({}); void client.invalidateQueries({ queryKey: ['daily-reports'] }) },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const file = data.get('attachment')
    save.mutate({
      date: String(data.get('date')), activities: String(data.get('activities') ?? ''), obstacles: String(data.get('obstacles') ?? ''),
      metrics: toNumbers(values), attachment: file instanceof File && file.size ? file : null,
    }, { onSuccess: () => form.reset() })
  }
  return <section className="panel section"><h2>{translate('Isi laporan')}</h2>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Tanggal" field="date" error={save.error}><input type="date" name="date" defaultValue={localToday()} max={localToday()} required /></Field>
      <Field label="Aktivitas hari ini" field="activities" error={save.error}><textarea name="activities" required minLength={10} rows={4} placeholder={translate('Apa yang Anda kerjakan dan hasilnya')} /></Field>
      <Field label="Kendala (opsional)"><textarea name="obstacles" rows={2} /></Field>
      {krs.data?.data.length ? <MetricInputs krs={krs.data.data} values={values} onChange={(id, v) => setValues({ ...values, [id]: v })} />
        : <p className="wide">{translate('Belum ada KPI yang diisi dari laporan harian untuk Anda. Laporan tetap tercatat sebagai aktivitas.')}</p>}
      <Field label="Bukti (foto atau dokumen, opsional)" field="attachment" error={save.error}><input type="file" name="attachment" accept="image/*,application/pdf" /></Field>
      {save.error && <Failure error={save.error} />}
      {save.isSuccess && <p role="status" className="wide">{translate('Laporan terkirim dan menunggu validasi atasan.')}</p>}
      <div className="actions"><button className="primary" disabled={save.isPending}>{translate(save.isPending ? 'Mengirim…' : 'Kirim laporan')}</button></div>
    </form>
  </section>
}

function ReportList({ scope, status, review = false }: { scope?: 'me'; status?: string; review?: boolean }) {
  const query = useQuery({ queryKey: ['daily-reports', scope, status], queryFn: () => getDailyReports({ scope, status }) })
  return <section className="panel section"><h2>{translate(review ? 'Menunggu validasi' : 'Riwayat laporan')}</h2>
    <Data query={query} empty={review ? 'Tidak ada laporan yang menunggu' : 'Belum ada laporan'}>{({ data }) => <div className="stack">
      {data.map((r) => <ReportCard key={r.id} report={r} review={review} />)}
    </div>}</Data>
  </section>
}

function ReportCard({ report, review }: { report: DailyReport; review: boolean }) {
  const client = useQueryClient()
  const krs = useQuery({ queryKey: ['report-form'], queryFn: getReportForm, enabled: review })
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(report.metrics).map(([k, v]) => [k, String(v)])))
  const [note, setNote] = useState('')
  const decide = useMutation({
    mutationFn: (status: 'disetujui' | 'dikoreksi' | 'ditolak') => reviewDailyReport(report.id, { status, metrics: status === 'dikoreksi' ? toNumbers(values) : undefined, note: note || undefined }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['daily-reports'] }),
  })
  const shown = report.approved ?? report.metrics
  return <article className="panel section">
    <div className="section-head"><h3>{report.employee_name ? `${report.employee_name} · ` : ''}{date(report.date)}</h3><Badge value={report.status} /></div>
    <p style={{ whiteSpace: 'pre-wrap' }}>{report.activities}</p>
    {report.obstacles && <p><strong>{translate('Kendala')}:</strong> {report.obstacles}</p>}
    {!!Object.keys(shown).length && !review && <p>{translate('Angka KPI')}: {Object.values(shown).join(', ')}</p>}
    {report.attachment_url && <a className="arrow-link" href={report.attachment_url} target="_blank" rel="noreferrer">{translate('Lihat bukti')}</a>}
    {report.review_note && <p><strong>{translate('Catatan atasan')}:</strong> {report.review_note}</p>}
    {review && <div className="form-grid">
      {krs.data && <MetricInputs krs={krs.data.data.filter((k) => k.key_result_id in report.metrics)} values={values} onChange={(id, v) => setValues({ ...values, [id]: v })} />}
      <Field label="Catatan (wajib untuk koreksi/tolak)"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {decide.error && <Failure error={decide.error} />}
      <div className="actions">
        <button className="primary" disabled={decide.isPending} onClick={() => decide.mutate('disetujui')}>{translate('Setujui')}</button>
        <button disabled={decide.isPending} onClick={() => decide.mutate('dikoreksi')}>{translate('Simpan koreksi')}</button>
        <button disabled={decide.isPending} onClick={() => decide.mutate('ditolak')}>{translate('Tolak')}</button>
      </div>
    </div>}
  </article>
}

/** KPI saya: tujuan pribadi, unit, dan perusahaan beserta capaian dan sumber angkanya. */
export function MyKpi() {
  const me = useSession()
  const workspace = useQuery({ queryKey: ['performance', me.user_id, 'kpi'], queryFn: () => getPerformance() })
  const person = useQuery({ queryKey: ['employee', me.employee_id], queryFn: () => getEmployee(me.employee_id!), enabled: !!me.employee_id })
  return <>
    <Heading title="KPI saya" description="Target Anda, unit, dan organisasi. Angka dari laporan harian bertambah setelah divalidasi atasan." />
    <Data query={workspace}>{(data) => {
      const mine = data.objectives.filter((o) => (o.owner_kind === 'karyawan' && o.owner_id === me.employee_id) || o.owner_kind === 'perusahaan'
        || (o.owner_kind === 'unit' && o.owner_id === person.data?.org_unit_id))
      return mine.length ? <div className="stack">{mine.map((o) => <section key={o.id} className="panel section">
        <div className="section-head"><h2>{o.title}</h2><strong>{o.progress}%</strong></div>
        <progress max={100} value={o.progress} aria-label={`Progres ${o.title}`} />
        <dl className="summary">{o.key_results.map((k) => <div key={k.id}><dt>{k.title}<small>{krSources[k.source ?? 'manual']}{(k.weight ?? 1) !== 1 ? ` · bobot ${k.weight}` : ''}</small></dt>
          <dd>{k.current} / {k.target} {k.unit}</dd></div>)}</dl>
      </section>)}</div> : <Empty title="Belum ada KPI untuk Anda" description="Admin HR atau atasan Anda akan menetapkan target." />
    }}</Data>
  </>
}

/** Ringkasan 7 hari laporan tim: AI bila Pemilik menyalakan, selain itu rekap jumlah dan kendala. */
function TeamSummary() {
  const query = useQuery({ queryKey: ['report-summary'], queryFn: () => getReportSummary() })
  return <section className="panel section"><h2>{translate('Ringkasan 7 hari terakhir')}</h2>
    <Data query={query}>{(s) => <>
      <p>{s.report_count} {translate('laporan dari')} {s.people} {translate('orang')} · {s.waiting} {translate('menunggu validasi')}</p>
      {s.summary && <p style={{ whiteSpace: 'pre-wrap' }}>{s.summary}</p>}
      {!s.summary && !!s.obstacles.length && <><h3>{translate('Kendala yang dilaporkan')}</h3><ul>{s.obstacles.slice(0, 10).map((o) => <li key={o}>{o}</li>)}</ul></>}
    </>}</Data>
  </section>
}
